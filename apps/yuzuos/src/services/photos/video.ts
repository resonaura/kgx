/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { execFile, spawn } from 'node:child_process';
import { mkdtemp, rm, stat, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { isAbsolute, join } from 'node:path';
import { promisify } from 'node:util';
import type { MediaBridge } from '@kgx/desktop/programs';

type Movie = Awaited<ReturnType<NonNullable<MediaBridge['openMovie']>>>;

interface StreamInfo {
  readonly codec_type: string;
  readonly width?: number;
  readonly height?: number;
  readonly side_data_list?: readonly { readonly rotation?: number }[];
  readonly disposition?: { readonly attached_pic?: number };
}

const input = [
  '-v',
  'error',
  '-protocol_whitelist',
  'file',
  '-format_whitelist',
  'mov,mp4,m4a,3gp,3g2,mj2,matroska,webm,ogg,avi',
];

/** One bounded RGBA frame in flight. Backpressure on stdout also bounds the decoder. */
async function render(
  path: string,
  audio: boolean,
  width: number,
  height: number,
  options: Parameters<Movie['render']>[0],
): Promise<void> {
  const { time, rate, volume, playing, signal, frame } = options;
  signal.throwIfAborted();
  const fps = Math.min(30, 30 / rate);
  const args = [
    ...input,
    '-nostdin',
    '-filter_threads',
    '2',
    '-threads',
    '2',
    '-ss',
    String(time),
    '-i',
    path,
    '-map',
    '0:V:0',
    '-an',
    '-vf',
    `${playing ? `fps=${fps},` : ''}scale=${width}:${height}:flags=fast_bilinear,format=rgba`,
    ...(!playing ? ['-frames:v', '1'] : []),
    '-threads',
    '1',
    '-f',
    'rawvideo',
    'pipe:1',
  ];
  if (audio && playing && volume > 0) {
    args.push(
      '-map',
      '0:a:0',
      '-vn',
      '-af',
      `atempo=${rate},volume=${volume}`,
      '-ac',
      '2',
      '-f',
      'pulse',
      '-buffer_duration',
      '60',
      'YuzuOS Video',
    );
  }
  const child = spawn('ffmpeg', args, { stdio: ['ignore', 'pipe', 'ignore'] });
  const stop = (): void => {
    child.kill('SIGKILL');
  };
  signal.addEventListener('abort', stop, { once: true });
  const result = new Promise<number | null>((resolve) => {
    child.once('error', () => resolve(null));
    child.once('close', (code) => resolve(code));
  });
  const pixels = new Uint8Array(width * height * 4);
  let offset = 0;
  let index = 0;
  let epoch: number | undefined;
  const interval = 1000 / (fps * rate);
  try {
    for await (const chunk of child.stdout) {
      if (signal.aborted) break;
      if (!(chunk instanceof Uint8Array)) throw new Error('Invalid video frame');
      for (let start = 0; start < chunk.byteLength;) {
        const count = Math.min(pixels.length - offset, chunk.byteLength - start);
        pixels.set(chunk.subarray(start, start + count), offset);
        start += count;
        offset += count;
        if (offset === pixels.length) {
          // Some demuxers burst the first half second. Schedule presentation from the first
          // complete frame, with pipe backpressure keeping the decoder close to the audio.
          epoch ??= performance.now();
          const delay = epoch + index * interval - performance.now();
          if (delay > 0) await new Promise((resolve) => setTimeout(resolve, delay));
          if (signal.aborted) break;
          const at = time + index++ / fps;
          if (!playing || delay > -interval) frame(pixels, at);
          offset = 0;
        }
      }
    }
    const code = await result;
    if (!signal.aborted && (code !== 0 || index === 0 || offset !== 0))
      throw new Error('FFmpeg could not play this video.');
  } finally {
    signal.removeEventListener('abort', stop);
    if (child.exitCode === null && child.signalCode === null) stop();
  }
}

/** Files remain seekable. Only in-memory imports need a private, temporary file. */
export const openMovie: NonNullable<MediaBridge['openMovie']> = async (source, signal) => {
  let dir: string | undefined;
  const close = async (): Promise<void> => {
    if (dir) await rm(dir, { recursive: true, force: true });
  };
  try {
    let path: string;
    if (typeof source === 'string') {
      path = source;
      if (!isAbsolute(path) || !(await stat(path)).isFile()) throw new Error('Invalid movie file');
    } else {
      dir = await mkdtemp(join(tmpdir(), 'yuzu-movie-'));
      path = join(dir, 'movie');
      await writeFile(path, source, { mode: 0o600, signal });
    }
    const { stdout } = await promisify(execFile)(
      'ffprobe',
      [...input, '-show_streams', '-show_format', '-of', 'json', path],
      { signal, timeout: 15000, maxBuffer: 512 * 1024 },
    ).catch(() => {
      throw new Error('FFprobe could not read this video.');
    });
    const info = JSON.parse(stdout) as { streams: StreamInfo[]; format: { duration?: string } };
    const video = info.streams.find(
      (s) => s.codec_type === 'video' && !s.disposition?.attached_pic,
    );
    const duration = Number(info.format.duration);
    if (!video?.width || !video.height || !Number.isFinite(duration) || duration <= 0)
      throw new Error('No playable video track.');
    const rotated = video.side_data_list?.some((item) => Math.abs(item.rotation ?? 0) % 180 === 90);
    const scale = Math.min(1, 1600 / Math.max(video.width, video.height));
    const width = Math.max(1, Math.round((rotated ? video.height : video.width) * scale));
    const height = Math.max(1, Math.round((rotated ? video.width : video.height) * scale));
    const audio = info.streams.some((s) => s.codec_type === 'audio');
    return {
      width,
      height,
      duration,
      close,
      render: (options) => render(path, audio, width, height, options),
    };
  } catch (error) {
    await close();
    throw error;
  }
};

/** Decode a single small frame in the worker process. Never read a whole video for its thumbnail. */
export async function moviePoster(path: string, edge: number): Promise<string | null> {
  if (!isAbsolute(path)) return null;
  const info = await stat(path);
  if (!info.isFile() || info.size <= 4096) return null;
  const { stdout } = await promisify(execFile)(
    'ffmpeg',
    [
      ...input,
      '-nostdin',
      '-filter_threads',
      '1',
      '-threads',
      '1',
      '-i',
      path,
      '-map',
      '0:V:0',
      '-an',
      '-vf',
      `scale=${edge}:${edge}:force_original_aspect_ratio=decrease`,
      '-frames:v',
      '1',
      '-threads',
      '1',
      '-c:v',
      'mjpeg',
      '-f',
      'image2pipe',
      'pipe:1',
    ],
    { encoding: 'buffer', timeout: 10000, maxBuffer: 1024 * 1024 },
  );
  if (!stdout.length) throw new Error('No movie poster');
  return `data:image/jpeg;base64,${stdout.toString('base64')}`;
}
