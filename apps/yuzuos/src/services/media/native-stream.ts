/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { spawn, type ChildProcessByStdio } from 'node:child_process';
import type { Readable, Writable } from 'node:stream';
import type { HostVideoFrame, HostVideoProps } from '@kgx/host';

export interface NativeStreamMetrics {
  readonly ok: boolean;
  readonly ttffMs?: number;
  readonly fps?: number;
  readonly stalled: boolean;
}

export interface NativeStreamRequest {
  readonly url: string;
  readonly startSec: number;
  readonly getStartSec?: () => number;
  readonly rate: number;
  readonly volume: number;
  readonly muted: boolean;
  readonly playing?: boolean;
  readonly onMetrics?: (metrics: NativeStreamMetrics) => void;
}

interface ParsedHls {
  readonly mapUrl: string | null;
  readonly segments: readonly { readonly url: string; readonly durationSec: number }[];
}

interface QueuedFrame {
  readonly pixels: Uint8Array;
  readonly time: number;
}

const OUTPUT_WIDTH = 1280;
const OUTPUT_HEIGHT = 720;
const TARGET_FPS = 24;
const HLS_PREFETCH = 6;
const FRAME_POOL_SLOTS = 10;
const STREAM_UA = 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 Chrome/130.0.0.0 Safari/537.36';

function normalizeInputSource(raw: string): {
  readonly input: string;
  readonly remote: boolean;
  readonly isHls: boolean;
} | null {
  const trimmed = raw.trim();
  if (!trimmed || trimmed.startsWith('-')) return null;
  if (trimmed.startsWith('/')) return { input: trimmed, remote: false, isHls: false };
  if (!URL.canParse(trimmed)) return null;
  const parsed = new URL(trimmed);
  if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
    if (parsed.username || parsed.password) return null;
    const isHls = /\.m3u8(?:$|\?)/i.test(parsed.pathname + parsed.search);
    return { input: parsed.href, remote: true, isHls };
  }
  if (parsed.protocol === 'file:') {
    const path = decodeURIComponent(parsed.pathname);
    return path.startsWith('/') ? { input: path, remote: false, isHls: false } : null;
  }
  return null;
}

/**
 * Resolves standard VOD HLS (MPEG-TS and fMP4 `#EXT-X-MAP`) into a segment list so 6 segments
 * prefetch concurrently (~24s cushion) into `ffmpeg -i pipe:0`. Falls back to `null` for
 * AES-encrypted or separate-audio HLS so `ffmpeg` handles those natively.
 */
async function parseVodHls(initialUrl: string, signal: AbortSignal): Promise<ParsedHls | null> {
  try {
    let curUrl = initialUrl;
    let text = '';
    for (let depth = 0; depth < 4; depth += 1) {
      const res = await fetch(curUrl, {
        headers: { 'User-Agent': STREAM_UA },
        signal: AbortSignal.any([signal, AbortSignal.timeout(8000)]),
      });
      if (!res.ok) return null;
      curUrl = res.url || curUrl;
      text = await res.text();
      if (/#EXT-X-MEDIA:[^\n]*TYPE=AUDIO/i.test(text)) return null;
      if (text.includes('#EXTINF:')) break;
      const next = text
        .split('\n')
        .map((l) => l.trim())
        .find((l) => l && !l.startsWith('#'));
      if (!next) return null;
      curUrl = new URL(next, curUrl).href;
    }
    const lines = text
      .split('\n')
      .map((l) => l.trim())
      .filter(Boolean);
    if (lines.some((l) => /^#EXT-X-KEY:/i.test(l) && !/METHOD=NONE/i.test(l))) return null;
    if (lines.some((l) => /^#EXT-X-BYTERANGE:/i.test(l))) return null;

    const mapLine = lines.find((l) => /^#EXT-X-MAP:/i.test(l));
    const mapMatch = mapLine?.match(/URI="([^"]+)"/i);
    const mapUrl = mapMatch?.[1] ? new URL(mapMatch[1], curUrl).href : null;

    const segments: { url: string; durationSec: number }[] = [];
    let pendingDur = 4;
    for (const line of lines) {
      if (line.startsWith('#EXTINF:')) {
        const parsed = Number.parseFloat(line.slice(8).split(',')[0] ?? '');
        pendingDur = Number.isFinite(parsed) && parsed > 0 ? parsed : 4;
      } else if (!line.startsWith('#')) {
        segments.push({ url: new URL(line, curUrl).href, durationSec: pendingDur });
        pendingDur = 4;
      }
    }
    return segments.length >= 2 ? { mapUrl, segments } : null;
  } catch {
    return null;
  }
}

async function fetchSegmentBytes(url: string, signal: AbortSignal): Promise<Uint8Array | null> {
  for (let attempt = 0; attempt < 2; attempt += 1) {
    if (signal.aborted) return null;
    try {
      const res = await fetch(url, {
        headers: { 'User-Agent': STREAM_UA },
        signal: AbortSignal.any([signal, AbortSignal.timeout(12_000)]),
      });
      if (res.ok) return new Uint8Array(await res.arrayBuffer());
    } catch {
      if (signal.aborted) return null;
    }
  }
  return null;
}

function writePipe(stdin: Writable, data: Uint8Array, signal: AbortSignal): Promise<boolean> {
  if (signal.aborted || stdin.destroyed || stdin.writableEnded) return Promise.resolve(false);
  if (stdin.write(data)) return Promise.resolve(true);
  return new Promise<boolean>((resolve) => {
    const done = (ok: boolean): void => {
      stdin.off('drain', onDrain);
      stdin.off('close', onEnd);
      stdin.off('error', onEnd);
      signal.removeEventListener('abort', onEnd);
      resolve(ok);
    };
    const onDrain = (): void => done(true);
    const onEnd = (): void => done(false);
    stdin.once('drain', onDrain);
    stdin.once('close', onEnd);
    stdin.once('error', onEnd);
    signal.addEventListener('abort', onEnd, { once: true });
  });
}

function startHlsFeeder(
  hls: ParsedHls,
  startIdx: number,
  stdin: Writable,
  signal: AbortSignal,
): Promise<void> {
  stdin.on('error', () => undefined);
  return (async () => {
    const inflight = new Map<number, Promise<Uint8Array | null>>();
    const prefetch = (idx: number): void => {
      if (idx < hls.segments.length && !inflight.has(idx)) {
        inflight.set(idx, fetchSegmentBytes(hls.segments[idx]!.url, signal));
      }
    };
    const mapPromise = hls.mapUrl ? fetchSegmentBytes(hls.mapUrl, signal) : null;
    for (let i = startIdx; i < startIdx + HLS_PREFETCH; i += 1) prefetch(i);

    if (mapPromise) {
      const initBytes = await mapPromise;
      if (!initBytes || !(await writePipe(stdin, initBytes, signal))) {
        try { stdin.end(); } catch { /* ignore */ }
        return;
      }
    }
    for (let i = startIdx; i < hls.segments.length && !signal.aborted; i += 1) {
      prefetch(i + HLS_PREFETCH);
      const data = await inflight.get(i);
      inflight.delete(i);
      if (!data || !(await writePipe(stdin, data, signal))) break;
    }
    try { stdin.end(); } catch { /* ignore */ }
  })();
}

function buildFfmpegArgs(
  inputArg: string,
  opts: {
    readonly remoteDirect: boolean;
    readonly isHlsDirect: boolean;
    readonly seekSec: number;
    readonly rate: number;
    readonly volume: number;
    readonly muted: boolean;
    readonly playing: boolean;
    readonly fps: number;
    readonly withAudio: boolean;
  },
): string[] {
  const args: string[] = [
    '-nostdin',
    '-v',
    'error',
    '-probesize',
    '512000',
    '-analyzeduration',
    '900000',
    '-filter_threads',
    '2',
    '-threads',
    '4',
  ];
  if (opts.remoteDirect) {
    args.push('-user_agent', STREAM_UA, '-rw_timeout', '10000000');
    if (!opts.isHlsDirect) {
      args.push('-reconnect', '1', '-reconnect_streamed', '1', '-reconnect_delay_max', '3');
    } else {
      args.push('-http_persistent', '1', '-http_multiple', '1');
    }
  }
  if (opts.seekSec > 0.5 && inputArg !== 'pipe:0') {
    args.push('-ss', opts.seekSec.toFixed(2));
  }
  args.push('-i', inputArg);
  if (opts.seekSec > 0.5 && inputArg === 'pipe:0') {
    args.push('-ss', opts.seekSec.toFixed(2));
  }
  args.push(
    '-map',
    '0:v:0',
    '-an',
    '-max_muxing_queue_size',
    '1024',
    '-vf',
    `${opts.playing ? `fps=${opts.fps},` : ''}scale=${OUTPUT_WIDTH}:${OUTPUT_HEIGHT}:force_original_aspect_ratio=decrease:flags=fast_bilinear,pad=${OUTPUT_WIDTH}:${OUTPUT_HEIGHT}:(ow-iw)/2:(oh-ih)/2,format=rgba`,
    ...(!opts.playing ? ['-frames:v', '1'] : []),
    '-f',
    'rawvideo',
    'pipe:1',
  );
  if (opts.withAudio && opts.playing && !opts.muted && opts.volume > 0) {
    args.push(
      '-map',
      '0:a:0?',
      '-vn',
      '-max_muxing_queue_size',
      '1024',
      '-af',
      `atempo=${opts.rate},volume=${opts.volume}`,
      '-ac',
      '2',
      '-f',
      'pulse',
      '-buffer_duration',
      '80',
      'YuzuOS Cinema',
    );
  }
  return args;
}

function waitAbortable(ms: number, signal: AbortSignal): Promise<void> {
  if (ms <= 0 || signal.aborted) return Promise.resolve();
  return new Promise((resolve) => {
    const done = (): void => {
      clearTimeout(timer);
      signal.removeEventListener('abort', done);
      resolve();
    };
    const timer = setTimeout(done, ms);
    signal.addEventListener('abort', done, { once: true });
  });
}

/**
 * Decodes local files, Jellyfin streams, and remote HLS/MP4 streams into RGBA GPU frames for
 * `KgxVideo` using a pooled producer/consumer ring buffer + smooth 24fps presentation pacer
 * (eliminating PulseAudio/demuxer frame bursts) and 6-way parallel HLS segment prefetch.
 */
export function createNativeStreamFrameSource(
  req: NativeStreamRequest,
): HostVideoProps['frameSource'] {
  const source = normalizeInputSource(req.url);
  if (!source) return undefined;

  return async function* (signal: AbortSignal): AsyncIterable<HostVideoFrame> {
    if (signal.aborted) return;
    const rate = Math.max(0.5, Math.min(2, Number.isFinite(req.rate) ? req.rate : 1));
    const rawStart = req.getStartSec ? req.getStartSec() : req.startSec;
    const startSec = Math.max(0, Number.isFinite(rawStart) ? rawStart : 0);
    const volume = Math.max(0, Math.min(1, Number.isFinite(req.volume) ? req.volume : 0.85));
    const fps = Math.max(10, Math.min(30, Math.round(TARGET_FPS / rate)));
    const playing = req.playing !== false;

    const startedAt = performance.now();
    const hls = source.remote && source.isHls ? await parseVodHls(source.input, signal) : null;
    if (signal.aborted) return;

    let hlsStartIdx = 0;
    let seekSec = startSec;
    if (hls && startSec > 0.5) {
      let skipped = 0;
      while (
        hlsStartIdx + 1 < hls.segments.length &&
        skipped + hls.segments[hlsStartIdx]!.durationSec <= startSec
      ) {
        skipped += hls.segments[hlsStartIdx]!.durationSec;
        hlsStartIdx += 1;
      }
      seekSec = Math.max(0, startSec - skipped);
    }

    const frameSize = OUTPUT_WIDTH * OUTPUT_HEIGHT * 4;
    const interval = 1000 / (fps * rate);
    const attempts = playing && !req.muted && volume > 0 ? [true, false] : [false];
    let reported = false;
    let totalYielded = 0;
    let ttffMs: number | undefined;
    let stallCount = 0;

    for (const withAudio of attempts) {
      if (signal.aborted) return;
      const attemptAc = new AbortController();
      const onParentAbort = (): void => attemptAc.abort();
      signal.addEventListener('abort', onParentAbort, { once: true });

      const usePipe = hls !== null;
      const args = buildFfmpegArgs(usePipe ? 'pipe:0' : source.input, {
        remoteDirect: source.remote && !usePipe,
        isHlsDirect: source.isHls && !usePipe,
        seekSec,
        rate,
        volume,
        muted: req.muted,
        playing,
        fps,
        withAudio,
      });
      const child = spawn('ffmpeg', args, {
        stdio: [usePipe ? 'pipe' : 'ignore', 'pipe', 'ignore'],
      }) as ChildProcessByStdio<Writable | null, Readable, null>;
      const stop = (): void => {
        attemptAc.abort();
        try { child.kill('SIGKILL'); } catch { /* already exited */ }
      };
      signal.addEventListener('abort', stop, { once: true });

      const feeder = usePipe && child.stdin
        ? startHlsFeeder(hls, hlsStartIdx, child.stdin, attemptAc.signal)
        : null;

      // Pre-allocated ring pool decouples ffmpeg pipe draining from steady 24fps GPU delivery.
      const freePool: Uint8Array[] = Array.from(
        { length: FRAME_POOL_SLOTS },
        () => new Uint8Array(frameSize),
      );
      const queue: QueuedFrame[] = [];
      let producerDone = false;
      let wakeConsumer: (() => void) | null = null;
      let wakeProducer: (() => void) | null = null;
      const notifyConsumer = (): void => {
        const fn = wakeConsumer;
        wakeConsumer = null;
        fn?.();
      };
      const notifyProducer = (): void => {
        const fn = wakeProducer;
        wakeProducer = null;
        fn?.();
      };
      const onAbortWake = (): void => { notifyConsumer(); notifyProducer(); };
      attemptAc.signal.addEventListener('abort', onAbortWake, { once: true });

      const producer = (async () => {
        let target = freePool.pop()!;
        let offset = 0;
        let produced = 0;
        try {
          for await (const chunk of child.stdout) {
            if (attemptAc.signal.aborted) break;
            if (!(chunk instanceof Uint8Array)) break;
            for (let pos = 0; pos < chunk.byteLength;) {
              const count = Math.min(frameSize - offset, chunk.byteLength - pos);
              target.set(chunk.subarray(pos, pos + count), offset);
              pos += count;
              offset += count;
              if (offset === frameSize) {
                queue.push({ pixels: target, time: startSec + produced / fps });
                produced += 1;
                offset = 0;
                notifyConsumer();
                while (freePool.length === 0 && !attemptAc.signal.aborted) {
                  await new Promise<void>((r) => { wakeProducer = r; });
                }
                if (attemptAc.signal.aborted) break;
                target = freePool.pop()!;
              }
            }
          }
        } finally {
          producerDone = true;
          notifyConsumer();
        }
      })();

      let yieldedThisAttempt = 0;
      let nextDue: number | undefined;
      try {
        while (!signal.aborted) {
          if (queue.length === 0) {
            if (producerDone) break;
            await new Promise<void>((r) => { wakeConsumer = r; });
            continue;
          }
          const frame = queue.shift()!;
          const now = performance.now();
          if (nextDue === undefined) {
            nextDue = now;
            ttffMs = now - startedAt;
          } else if (playing) {
            // A full ring pool is the healthy steady state (back-pressure keeps producer ahead).
            // Never speed past 1.0x; only gently stretch when nearly dry to avoid hard stalls.
            const step = queue.length < 2 ? interval * 1.04 : interval;
            nextDue += step;
            const waitMs = nextDue - now;
            if (waitMs > 1) {
              await waitAbortable(Math.min(waitMs, interval * 1.5), signal);
              if (signal.aborted) { freePool.push(frame.pixels); break; }
            } else {
              // Never dump queued frames in a burst after a GPU/OS stall; re-anchor cadence.
              nextDue = now;
              if (waitMs < -interval * 3 && yieldedThisAttempt > fps) stallCount += 1;
            }
          }
          yieldedThisAttempt += 1;
          totalYielded += 1;
          yield { width: OUTPUT_WIDTH, height: OUTPUT_HEIGHT, pixels: frame.pixels, format: 'rgba', time: frame.time };
          freePool.push(frame.pixels);
          notifyProducer();
          if (!reported && yieldedThisAttempt >= fps * 4) {
            reported = true;
            const sustainedSec = Math.max(0.5, (performance.now() - (startedAt + (ttffMs ?? 0))) / 1000);
            req.onMetrics?.({
              ok: true,
              ttffMs,
              fps: yieldedThisAttempt / sustainedSec,
              stalled: stallCount >= 3,
            });
          }
        }
      } finally {
        signal.removeEventListener('abort', onParentAbort);
        signal.removeEventListener('abort', stop);
        attemptAc.signal.removeEventListener('abort', onAbortWake);
        attemptAc.abort();
        notifyProducer();
        if (child.exitCode === null && child.signalCode === null) stop();
        await producer.catch(() => undefined);
        if (feeder) await feeder.catch(() => undefined);
      }

      if (yieldedThisAttempt > 0 || signal.aborted) break;
    }

    if (!reported && !signal.aborted) {
      reported = true;
      req.onMetrics?.({
        ok: totalYielded > 0,
        ttffMs,
        fps: totalYielded > 0 ? totalYielded / Math.max(0.5, (performance.now() - startedAt) / 1000) : 0,
        stalled: stallCount > 0 || totalYielded === 0,
      });
    }
  };
}
