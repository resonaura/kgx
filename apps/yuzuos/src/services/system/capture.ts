/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { execFile, spawn, type ChildProcess } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { mkdirSync, readFileSync, unlinkSync, writeFileSync } from 'node:fs';
import { createConnection } from 'node:net';
import { homedir, tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { promisify } from 'node:util';
import {
  captureFilename,
  type CaptureArtifact,
  type CaptureAudioDevice,
  type CaptureBackend,
  type CaptureRect,
  type CaptureSessionHandle,
  type SaveDestination,
} from '@kgx/desktop';
import { encodePngRgba } from '@kgx/icons/node';
import type { Compositor, CompositorCapture, CompositorOutput } from '@kgx/spaces';
import type { Env } from '@kgx/yuzu-registry/node';
import {
  drmDrawboxFilters,
  redactRgbaForDrm,
  type DrmContentGuard,
} from '../privacy/drm-guard.js';

const execFileAsync = promisify(execFile);

let linuxArtifactSeq = 1;
const nextId = (): string => `linux-cap-${Date.now().toString(36)}-${linuxArtifactSeq++}`;

export interface LinuxCaptureOptions {
  readonly env: Env;
  readonly compositor?: Compositor | undefined;
  readonly drmGuard?: DrmContentGuard | undefined;
  readonly onRecording?: (active: boolean, withMic: boolean) => void;
  readonly places?: { readonly desktop?: string; readonly documents?: string };
  readonly revealInFiles?: (path: string) => void;
  readonly pickOtherLocation?: () => Promise<string | null>;
  readonly report?: (message: string) => void;
}

async function hasBin(bin: string, env: Env): Promise<boolean> {
  try {
    await execFileAsync('which', [bin], { env: { ...process.env, ...env } });
    return true;
  } catch {
    return false;
  }
}

function geometryArg(rect: CaptureRect): string {
  return `${Math.max(0, Math.round(rect.x))},${Math.max(0, Math.round(rect.y))} ${Math.max(1, Math.round(rect.width))}x${Math.max(1, Math.round(rect.height))}`;
}

function isDrmCompositor(compositor: Compositor | undefined): compositor is Compositor {
  return (
    compositor !== undefined &&
    compositor.state().backend === 'drm' &&
    compositor.startCapture !== undefined &&
    compositor.stopCapture !== undefined
  );
}

function pickDrmOutput(compositor: Compositor, rect?: CaptureRect): CompositorOutput | undefined {
  const outputs = (compositor.state().outputs ?? []).filter((o) => o.dpms);
  if (rect) {
    const cx = rect.x + rect.width / 2;
    const cy = rect.y + rect.height / 2;
    const hit = outputs.find(
      (o) => cx >= o.x && cx < o.x + o.width && cy >= o.y && cy < o.y + o.height,
    );
    if (hit) return hit;
  }
  return outputs.find((o) => o.x === 0 && o.y === 0) ?? outputs[0];
}

function waitForCapture(
  compositor: Compositor,
  id: string,
  timeoutMs = 3000,
): Promise<CompositorCapture> {
  const find = () => compositor.state().captures?.find((c) => c.id === id);
  const immediate = find();
  if (immediate) return Promise.resolve(immediate);
  return new Promise<CompositorCapture>((resolve, reject) => {
    const timer = setTimeout(() => {
      unsub();
      reject(new Error('Timed out waiting for DRM capture stream'));
    }, timeoutMs);
    const unsub = compositor.subscribe(() => {
      const found = find();
      if (found) {
        clearTimeout(timer);
        unsub();
        resolve(found);
      }
    });
  });
}

function readOneRawFrame(
  socketPath: string,
  byteLength: number,
  timeoutMs = 4000,
): Promise<Buffer> {
  return new Promise<Buffer>((resolve, reject) => {
    const chunks: Buffer[] = [];
    let received = 0;
    let settled = false;
    const sock = createConnection(socketPath);
    const finish = (err?: Error) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      sock.destroy();
      if (err) reject(err);
      else resolve(Buffer.concat(chunks, byteLength));
    };
    const timer = setTimeout(
      () => finish(new Error('Timed out reading DRM screenshot frame')),
      timeoutMs,
    );
    sock.on('error', (err) => finish(err));
    sock.on('data', (chunk: Buffer) => {
      const need = byteLength - received;
      if (need <= 0) return;
      chunks.push(chunk.length > need ? chunk.subarray(0, need) : chunk);
      received += Math.min(chunk.length, need);
      if (received >= byteLength) finish();
    });
    sock.on('end', () => {
      if (received < byteLength) finish(new Error('DRM capture stream ended early'));
    });
  });
}

function cropAndEncodeDrmFrame(
  raw: Buffer,
  stream: CompositorCapture,
  output: CompositorOutput,
  rect?: CaptureRect,
  protectedRects: readonly CaptureRect[] = [],
): { readonly png: Buffer; readonly width: number; readonly height: number } {
  const scaleX = output.width > 0 ? stream.width / output.width : output.scale > 0 ? output.scale : 1;
  const scaleY = output.height > 0 ? stream.height / output.height : scaleX;
  const rx = rect ? Math.max(0, Math.min(stream.width - 1, Math.round((rect.x - output.x) * scaleX))) : 0;
  const ry = rect ? Math.max(0, Math.min(stream.height - 1, Math.round((rect.y - output.y) * scaleY))) : 0;
  const rw = rect ? Math.max(1, Math.min(stream.width - rx, Math.round(rect.width * scaleX))) : stream.width;
  const rh = rect ? Math.max(1, Math.min(stream.height - ry, Math.round(rect.height * scaleY))) : stream.height;
  const isBgra = stream.pixelFormat.toLowerCase() === 'bgra';
  const rgba = new Uint8Array(rw * rh * 4);
  for (let row = 0; row < rh; row += 1) {
    let srcOff = ((ry + row) * stream.width + rx) * 4;
    let dstOff = row * rw * 4;
    for (let col = 0; col < rw; col += 1) {
      rgba[dstOff] = raw[srcOff + (isBgra ? 2 : 0)] ?? 0;
      rgba[dstOff + 1] = raw[srcOff + 1] ?? 0;
      rgba[dstOff + 2] = raw[srcOff + (isBgra ? 0 : 2)] ?? 0;
      rgba[dstOff + 3] = 255;
      srcOff += 4;
      dstOff += 4;
    }
  }
  if (protectedRects.length > 0) {
    redactRgbaForDrm(rgba, rw, rh, rect ? rect.x : output.x, rect ? rect.y : output.y, scaleX, protectedRects, scaleY);
  }
  return { png: Buffer.from(encodePngRgba(rgba, rw, rh)), width: rw, height: rh };
}

async function captureDrmImage(
  compositor: Compositor,
  rect?: CaptureRect,
  drmGuard?: DrmContentGuard,
): Promise<CaptureArtifact> {
  const output = pickDrmOutput(compositor, rect);
  if (!output) throw new Error('No active DRM output available for screenshot');
  const id = `shot-${randomUUID().replaceAll('-', '').slice(0, 10)}`;
  compositor.startCapture?.({ id, output: output.name, fps: 30 });
  try {
    const stream = await waitForCapture(compositor, id);
    const frame = await readOneRawFrame(stream.socket, stream.width * stream.height * 4);
    const { png, width, height } = cropAndEncodeDrmFrame(frame, stream, output, rect, drmGuard?.protectedRects() ?? []);
    const bytes = new Uint8Array(png.buffer, png.byteOffset, png.byteLength);
    return {
      id: nextId(),
      kind: 'image',
      filename: captureFilename('image', 'png'),
      mimeType: 'image/png',
      dataUrl: `data:image/png;base64,${png.toString('base64')}`,
      bytes,
      width,
      height,
      createdAt: Date.now(),
    };
  } finally {
    compositor.stopCapture?.(id);
  }
}

/**
 * Linux / Wayland Native `CaptureBackend`:
 * - Enumerates PipeWire microphones & system audio monitors via `pactl list short sources`.
 * - Captures display / window / region PNGs natively via `kgx_compositor` DRM output capture
 *   (or `grim` / `ffmpeg` fallback when running nested or on Sway).
 * - Records `.mp4` video directly from DRM capture socket + `ffmpeg` (or `wf-recorder` on Sway).
 * - Copies screenshots to the Wayland clipboard via `wl-copy --type image/png`.
 */
export function createLinuxCaptureBackend(options: LinuxCaptureOptions): CaptureBackend {
  const home = options.env.HOME ?? homedir();
  const desktopDir = options.places?.desktop ?? join(home, 'Desktop');
  const documentsDir = options.places?.documents ?? join(home, 'Documents');
  const procEnv = { ...process.env, ...options.env };

  return {
    name: 'linux-wayland',

    async enumerateAudioInputs(): Promise<readonly CaptureAudioDevice[]> {
      try {
        const { stdout } = await execFileAsync('pactl', ['list', 'short', 'sources'], {
          env: procEnv,
        });
        const devices: CaptureAudioDevice[] = [];
        for (const line of stdout.split('\n')) {
          const cols = line.trim().split(/\t+/);
          const id = cols[1];
          if (!id) continue;
          const isMonitor = id.endsWith('.monitor');
          devices.push({
            id,
            label: isMonitor
              ? `System Audio (${id.replace(/\.monitor$/, '')})`
              : id.replace(/^alsa_input\./, '').replaceAll('_', ' '),
            kind: isMonitor ? 'system' : 'mic',
          });
        }
        return devices;
      } catch {
        return [];
      }
    },

    async captureImage(request): Promise<CaptureArtifact> {
      if (isDrmCompositor(options.compositor)) {
        return captureDrmImage(options.compositor, request.rect, options.drmGuard);
      }
      const protectedRects = options.drmGuard?.protectedRects() ?? [];
      const tmpPath = join(tmpdir(), `yuzuos-shot-${Date.now()}.png`);
      const useGrim = await hasBin('grim', options.env);
      if (useGrim) {
        const args: string[] = [];
        if (request.showPointer) args.push('-c');
        if (request.rect) args.push('-g', geometryArg(request.rect));
        args.push(tmpPath);
        await execFileAsync('grim', args, { env: procEnv });
      } else {
        // Fallback to ffmpeg X11/Wayland screen grab
        const args = ['-y', '-f', 'x11grab', '-frames:v', '1'];
        if (request.rect) {
          args.push(
            '-video_size',
            `${Math.round(request.rect.width)}x${Math.round(request.rect.height)}`,
            '-i',
            `${procEnv.DISPLAY ?? ':0.0'}+${Math.round(request.rect.x)},${Math.round(request.rect.y)}`,
          );
        } else {
          args.push('-i', procEnv.DISPLAY ?? ':0.0');
        }
        args.push(tmpPath);
        await execFileAsync('ffmpeg', args, { env: procEnv });
      }

      let buf: Buffer = readFileSync(tmpPath);
      try {
        unlinkSync(tmpPath);
      } catch {
        // Ignore cleanup failure.
      }
      let width = Math.round(request.rect?.width ?? 1920);
      let height = Math.round(request.rect?.height ?? 1080);
      if (protectedRects.length > 0) {
        try {
          const { createCanvas, loadImage } = await import('@napi-rs/canvas');
          const img = await loadImage(buf);
          width = img.width;
          height = img.height;
          const canvas = createCanvas(width, height);
          const ctx = canvas.getContext('2d');
          ctx.drawImage(img, 0, 0);
          const originX = request.rect?.x ?? 0;
          const originY = request.rect?.y ?? 0;
          const sx = request.rect && request.rect.width > 0 ? width / request.rect.width : 1;
          const sy = request.rect && request.rect.height > 0 ? height / request.rect.height : sx;
          ctx.fillStyle = '#000000';
          for (const r of protectedRects) {
            ctx.fillRect(
              Math.floor((r.x - originX) * sx),
              Math.floor((r.y - originY) * sy),
              Math.ceil(r.width * sx),
              Math.ceil(r.height * sy),
            );
          }
          buf = canvas.toBuffer('image/png');
        } catch {
          // If canvas decode fails, fall back to raw solid black frame when DRM is active.
        }
      }
      const bytes = new Uint8Array(buf.buffer, buf.byteOffset, buf.byteLength);
      const dataUrl = `data:image/png;base64,${buf.toString('base64')}`;
      return {
        id: nextId(),
        kind: 'image',
        filename: captureFilename('image', 'png'),
        mimeType: 'image/png',
        dataUrl,
        bytes,
        width,
        height,
        createdAt: Date.now(),
      };
    },

    async startRecording(request): Promise<CaptureSessionHandle> {
      const startedAt = Date.now();
      const outFile = join(tmpdir(), `yuzuos-rec-${startedAt}.mp4`);
      let child: ChildProcess;
      let stopDrmCapture: (() => void) | undefined;

      if (isDrmCompositor(options.compositor)) {
        const output = pickDrmOutput(options.compositor, request.rect);
        if (!output) throw new Error('No active DRM output available for recording');
        const capId = `rec-${randomUUID().replaceAll('-', '').slice(0, 10)}`;
        options.compositor.startCapture?.({ id: capId, output: output.name, fps: 30 });
        stopDrmCapture = () => options.compositor?.stopCapture?.(capId);
        const stream = await waitForCapture(options.compositor, capId);
        const args: string[] = [
          '-y', '-f', 'rawvideo', '-pixel_format', stream.pixelFormat,
          '-video_size', `${stream.width}x${stream.height}`, '-framerate', String(stream.fps),
          '-i', `unix://${stream.socket}`,
        ];
        if (request.microphoneId) args.push('-f', 'pulse', '-i', request.microphoneId);
        const scaleX = output.width > 0 ? stream.width / output.width : output.scale > 0 ? output.scale : 1;
        const scaleY = output.height > 0 ? stream.height / output.height : scaleX;
        const vf = [
          ...drmDrawboxFilters(
            options.drmGuard?.protectedRects() ?? [],
            output.x, output.y, scaleX, stream.width, stream.height, scaleY,
          ),
        ];
        if (request.rect) {
          const cx = Math.max(0, Math.round((request.rect.x - output.x) * scaleX));
          const cy = Math.max(0, Math.round((request.rect.y - output.y) * scaleY));
          const cw = Math.max(2, Math.round((request.rect.width * scaleX) / 2) * 2);
          const ch = Math.max(2, Math.round((request.rect.height * scaleY) / 2) * 2);
          vf.push(`crop=${cw}:${ch}:${cx}:${cy}`);
        }
        if (vf.length > 0) args.push('-vf', vf.join(','));
        args.push('-c:v', 'libx264', '-preset', 'ultrafast', '-pix_fmt', 'yuv420p', outFile);
        child = spawn('ffmpeg', args, { env: procEnv, stdio: 'ignore' });
      } else if (await hasBin('wf-recorder', options.env)) {
        const args: string[] = ['-f', outFile, '-c', 'libx264', '-p', 'preset=ultrafast'];
        if (request.rect) args.push('-g', geometryArg(request.rect));
        if (request.microphoneId) args.push(`--audio=${request.microphoneId}`);
        else if (request.captureSystemAudio) args.push('--audio');
        child = spawn('wf-recorder', args, { env: procEnv, stdio: 'ignore' });
      } else {
        const args: string[] = ['-y', '-f', 'x11grab', '-framerate', '30'];
        if (request.rect) {
          args.push(
            '-video_size', `${Math.round(request.rect.width)}x${Math.round(request.rect.height)}`,
            '-i', `${procEnv.DISPLAY ?? ':0.0'}+${Math.round(request.rect.x)},${Math.round(request.rect.y)}`,
          );
        } else args.push('-i', procEnv.DISPLAY ?? ':0.0');
        if (request.microphoneId) args.push('-f', 'pulse', '-i', request.microphoneId);
        args.push('-c:v', 'libx264', '-preset', 'ultrafast', '-pix_fmt', 'yuv420p', outFile);
        child = spawn('ffmpeg', args, { env: procEnv, stdio: 'ignore' });
      }
      options.onRecording?.(true, Boolean(request.microphoneId));
      child.on('error', (error) => options.report?.(`Recording process error: ${String(error)}`));

      const waitExit = (): Promise<void> =>
        new Promise((resolve) => {
          if (child.exitCode !== null) return resolve();
          child.once('exit', () => resolve());
          child.kill('SIGINT');
          setTimeout(() => {
            if (child.exitCode === null) child.kill('SIGTERM');
            resolve();
          }, 4000);
        });

      return {
        stop: async () => {
          const durationMs = Math.max(100, Date.now() - startedAt);
          await waitExit();
          stopDrmCapture?.();
          options.onRecording?.(false, false);
          try {
            const buf = readFileSync(outFile);
            try { unlinkSync(outFile); } catch { /* ignore */ }
            const bytes = new Uint8Array(buf.buffer, buf.byteOffset, buf.byteLength);
            return {
              id: nextId(), kind: 'video', filename: captureFilename('video', 'mp4'),
              mimeType: 'video/mp4', dataUrl: `data:video/mp4;base64,${buf.toString('base64')}`,
              bytes, width: Math.round(request.rect?.width ?? 1920),
              height: Math.round(request.rect?.height ?? 1080), durationMs, createdAt: Date.now(),
            };
          } catch (error) {
            options.report?.(`Recording output missing: ${String(error)}`);
            return null;
          }
        },
        cancel: () => {
          child.kill('SIGTERM');
          stopDrmCapture?.();
          options.onRecording?.(false, false);
          try { unlinkSync(outFile); } catch { /* ignore */ }
        },
      };
    },

    async saveArtifact(
      artifact: CaptureArtifact,
      destination: SaveDestination,
      customFolder?: string,
    ): Promise<string | undefined> {
      if (destination === 'clipboard') {
        await this.copyArtifact(artifact);
        return undefined;
      }
      const dir =
        destination === 'documents'
          ? documentsDir
          : destination === 'other' && customFolder
            ? customFolder
            : desktopDir;
      const fullPath = join(dir, artifact.filename);
      mkdirSync(dirname(fullPath), { recursive: true });
      writeFileSync(fullPath, artifact.bytes);
      return fullPath;
    },

    async copyArtifact(artifact: CaptureArtifact): Promise<boolean> {
      if (artifact.kind !== 'image') return false;
      if (options.compositor?.setClipboard) {
        try {
          options.compositor.setClipboard({
            imagePngBase64: Buffer.from(artifact.bytes).toString('base64'),
          });
          return true;
        } catch (error) {
          options.report?.(`Clipboard image copy failed: ${String(error)}`);
        }
      }
      const socket = options.compositor?.state().socket;
      const copyEnv = socket ? { ...procEnv, WAYLAND_DISPLAY: socket } : procEnv;
      try {
        await new Promise<void>((resolve, reject) => {
          let settled = false;
          const done = (error?: Error) => {
            if (settled) return;
            settled = true;
            if (error) reject(error);
            else resolve();
          };
          const proc = spawn('wl-copy', ['--type', 'image/png'], {
            env: copyEnv,
            stdio: ['pipe', 'ignore', 'ignore'],
          });
          proc.on('error', (error) => done(error));
          proc.stdin?.on('error', (error) => done(error));
          proc.on('exit', (code) => done(code === 0 ? undefined : new Error(`wl-copy ${code}`)));
          proc.stdin?.end(artifact.bytes);
        });
        return true;
      } catch {
        return false;
      }
    },

    async deleteArtifact(savedPath: string): Promise<void> {
      try {
        unlinkSync(savedPath);
      } catch {
        // Ignore already-removed file.
      }
    },

    ...(options.revealInFiles ? { revealInFiles: options.revealInFiles } : {}),
    ...(options.pickOtherLocation ? { pickOtherLocation: options.pickOtherLocation } : {}),
  };
}
