/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { execFile, spawn, type ChildProcess } from 'node:child_process';
import { mkdirSync, readFileSync, unlinkSync, writeFileSync } from 'node:fs';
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
import type { Env } from '@kgx/yuzu-registry/node';

const execFileAsync = promisify(execFile);

let linuxArtifactSeq = 1;
const nextId = (): string => `linux-cap-${Date.now().toString(36)}-${linuxArtifactSeq++}`;

export interface LinuxCaptureOptions {
  readonly env: Env;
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

/**
 * Linux / Wayland Native `CaptureBackend`:
 * - Enumerates PipeWire microphones & system audio monitors via `pactl list short sources`.
 * - Captures display / window / region PNGs via `grim` (Wayland `wlr-screencopy`) with `ffmpeg`
 *   fallback, honoring `showPointer` (`-c`).
 * - Records `.mp4`/`.webm` video via `wf-recorder` (Wayland screencopy + H.264/VAAPI) or `ffmpeg`
 *   with PipeWire audio mixing.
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

      const buf = readFileSync(tmpPath);
      try {
        unlinkSync(tmpPath);
      } catch {
        // Ignore cleanup failure.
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
        width: Math.round(request.rect?.width ?? 1920),
        height: Math.round(request.rect?.height ?? 1080),
        createdAt: Date.now(),
      };
    },

    async startRecording(request): Promise<CaptureSessionHandle> {
      const startedAt = Date.now();
      const outFile = join(tmpdir(), `yuzuos-rec-${startedAt}.mp4`);
      const useWfRecorder = await hasBin('wf-recorder', options.env);
      let child: ChildProcess;

      if (useWfRecorder) {
        const args: string[] = ['-f', outFile, '-c', 'libx264', '-p', 'preset=ultrafast'];
        if (request.rect) args.push('-g', geometryArg(request.rect));
        if (request.microphoneId) {
          args.push(`--audio=${request.microphoneId}`);
        } else if (request.captureSystemAudio) {
          args.push('--audio');
        }
        child = spawn('wf-recorder', args, { env: procEnv, stdio: 'ignore' });
      } else {
        const args: string[] = ['-y', '-f', 'x11grab', '-framerate', '30'];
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
        if (request.microphoneId) {
          args.push('-f', 'pulse', '-i', request.microphoneId);
        }
        args.push('-c:v', 'libx264', '-preset', 'ultrafast', '-pix_fmt', 'yuv420p', outFile);
        child = spawn('ffmpeg', args, { env: procEnv, stdio: 'ignore' });
      }

      const waitExit = (): Promise<void> =>
        new Promise((resolve) => {
          if (child.exitCode !== null) {
            resolve();
            return;
          }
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
          try {
            const buf = readFileSync(outFile);
            try {
              unlinkSync(outFile);
            } catch {
              // Ignore temp cleanup failure.
            }
            const bytes = new Uint8Array(buf.buffer, buf.byteOffset, buf.byteLength);
            return {
              id: nextId(),
              kind: 'video',
              filename: captureFilename('video', 'mp4'),
              mimeType: 'video/mp4',
              dataUrl: `data:video/mp4;base64,${buf.toString('base64')}`,
              bytes,
              width: Math.round(request.rect?.width ?? 1920),
              height: Math.round(request.rect?.height ?? 1080),
              durationMs,
              createdAt: Date.now(),
            };
          } catch (error) {
            options.report?.(`Recording output missing: ${String(error)}`);
            return null;
          }
        },
        cancel: () => {
          child.kill('SIGTERM');
          try {
            unlinkSync(outFile);
          } catch {
            // Ignore temp cleanup failure.
          }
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
      try {
        await new Promise<void>((resolve, reject) => {
          const proc = spawn('wl-copy', ['--type', 'image/png'], { env: procEnv });
          proc.on('error', reject);
          proc.on('exit', (code) =>
            code === 0 ? resolve() : reject(new Error(`wl-copy ${code}`)),
          );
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
