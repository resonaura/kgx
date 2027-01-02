/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import type { HostVideoFrame, HostVideoFramePlayback, HostVideoProps } from '@kgx/host';

export interface ParsedSubtitleCue {
  readonly start: number;
  readonly end: number;
  readonly text: string;
}

function parseTimestampSec(raw: string): number {
  const parts = raw.trim().replace(',', '.').split(':');
  if (parts.length < 2 || parts.length > 3) return Number.NaN;
  const nums = parts.map((p) => Number.parseFloat(p));
  if (nums.some((n) => !Number.isFinite(n))) return Number.NaN;
  return nums.length === 3 ? nums[0]! * 3600 + nums[1]! * 60 + nums[2]! : nums[0]! * 60 + nums[1]!;
}

/** Parses WebVTT and SRT subtitle text into timed cues. */
export function parseSubtitleCues(raw: string): readonly ParsedSubtitleCue[] {
  const blocks = raw.replace(/\r\n?/g, '\n').split(/\n{2,}/);
  const cues: ParsedSubtitleCue[] = [];
  for (const block of blocks) {
    const lines = block
      .split('\n')
      .map((l) => l.trim())
      .filter(Boolean);
    const timeIdx = lines.findIndex((l) => l.includes('-->'));
    if (timeIdx < 0) continue;
    const [startRaw, endRest] = lines[timeIdx]!.split('-->');
    if (!startRaw || !endRest) continue;
    const start = parseTimestampSec(startRaw);
    const end = parseTimestampSec(endRest.trim().split(/\s+/)[0] ?? '');
    if (!Number.isFinite(start) || !Number.isFinite(end) || end <= start) continue;
    const text = lines
      .slice(timeIdx + 1)
      .join('\n')
      .replace(/<[^>]+>/g, '')
      .replace(/\{\\[^}]+\}/g, '')
      .trim();
    if (text) cues.push({ start, end, text });
  }
  return cues;
}

/** Loads an external VTT/SRT subtitle track once per URL and resolves the active cue for `timeSec`. */
export function useRemoteSubtitleCue(
  url: string | undefined,
  timeSec: number,
): string | undefined {
  const [cues, setCues] = React.useState<readonly ParsedSubtitleCue[]>([]);
  React.useEffect(() => {
    setCues([]);
    if (!url || !/^https?:\/\//i.test(url) || typeof fetch !== 'function') return undefined;
    const controller = new AbortController();
    void fetch(url, { signal: controller.signal })
      .then((res) => (res.ok ? res.text() : ''))
      .then((text) => {
        if (!controller.signal.aborted && text) setCues(parseSubtitleCues(text));
      })
      .catch(() => undefined);
    return () => controller.abort();
  }, [url]);

  if (cues.length === 0) return undefined;
  let lo = 0;
  let hi = cues.length - 1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    const cue = cues[mid]!;
    if (timeSec < cue.start) hi = mid - 1;
    else if (timeSec > cue.end) lo = mid + 1;
    else return cue.text;
  }
  return undefined;
}

const MAX_FRAME_WIDTH = 1280;
const FRAME_INTERVAL_MS = 33;

function isDirectVideoUrl(url?: string): url is string {
  if (!url || !url.startsWith('http')) return false;
  return !/(?:youtube\.com|youtu\.be|youtube-nocookie\.com)/i.test(url);
}

/**
 * Streams RGBA frames from a CORS-enabled `<video>` URL (such as Apple iTunes `.m4v` trailers)
 * into `@kgx/ui`'s `VideoSurface` `frameSource`, enabling live trailer playback inside the
 * native/WASM GPU renderer (`KgxVideo`) with synchronized mute/volume audio control.
 */
export function createBrowserVideoFrameSource(
  url?: string,
  options?: { readonly loop?: boolean; readonly muted?: boolean },
): HostVideoProps['frameSource'] {
  if (typeof document === 'undefined' || !isDirectVideoUrl(url)) return undefined;

  return async function* (
    signal: AbortSignal,
    playback?: HostVideoFramePlayback,
  ): AsyncIterable<HostVideoFrame> {
    const video = document.createElement('video');
    video.crossOrigin = 'anonymous';
    video.src = url;
    video.loop = options?.loop ?? false;
    video.playsInline = true;
    const initControls = playback?.audio?.controls();
    video.muted = initControls?.muted ?? options?.muted ?? true;
    video.volume = initControls?.volume ?? 0.85;

    const cleanup = () => {
      try {
        video.pause();
        video.removeAttribute('src');
        video.load();
      } catch {
        // Ignore teardown errors
      }
    };
    signal.addEventListener('abort', cleanup, { once: true });

    try {
      await new Promise<void>((resolve, reject) => {
        if (signal.aborted) {
          reject(new Error('aborted'));
          return;
        }
        const onReady = () => {
          video.removeEventListener('error', onErr);
          resolve();
        };
        const onErr = () => {
          video.removeEventListener('loadeddata', onReady);
          reject(new Error('video load failed'));
        };
        video.addEventListener('loadeddata', onReady, { once: true });
        video.addEventListener('error', onErr, { once: true });
      });

      if (signal.aborted) return;
      await video.play().catch(async () => {
        video.muted = true;
        await video.play();
      });

      const vw = Math.max(1, video.videoWidth || 640);
      const vh = Math.max(1, video.videoHeight || 360);
      const scale = vw > MAX_FRAME_WIDTH ? MAX_FRAME_WIDTH / vw : 1;
      const width = Math.max(2, Math.round(vw * scale));
      const height = Math.max(2, Math.round(vh * scale));

      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext('2d', { willReadFrequently: true });
      if (!ctx) return;
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';

      while (!signal.aborted && !video.ended) {
        const audio = playback?.audio?.controls();
        if (audio) {
          if (video.muted !== audio.muted) video.muted = audio.muted;
          if (Math.abs(video.volume - audio.volume) > 0.01) {
            video.volume = Math.max(0, Math.min(1, audio.volume));
          }
        }
        if (video.readyState >= 2) {
          ctx.drawImage(video, 0, 0, width, height);
          const imageData = ctx.getImageData(0, 0, width, height);
          yield {
            width,
            height,
            pixels: new Uint8Array(
              imageData.data.buffer,
              imageData.data.byteOffset,
              imageData.data.byteLength,
            ),
            format: 'rgba',
            time: video.currentTime,
          };
        }
        await new Promise<void>((resolve) => {
          const timer = setTimeout(resolve, FRAME_INTERVAL_MS);
          signal.addEventListener(
            'abort',
            () => {
              clearTimeout(timer);
              resolve();
            },
            { once: true },
          );
        });
      }
    } finally {
      cleanup();
    }
  };
}
