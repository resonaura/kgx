/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { spawn } from 'node:child_process';
import { constants } from 'node:fs';
import { access } from 'node:fs/promises';

/** What `ffmpeg` is given before its inputs, and for the picture after them. */
export interface Encoder {
  readonly before: readonly string[];
  readonly picture: readonly string[];
}

const NODE = '/dev/dri/renderD128';
/** Receivers take no more than this, and a smaller picture costs less at every step. */
const MOST = { width: 1920, height: 1080 };

/** The size of a picture that fits a receiver, in even numbers, as the encoders want it. */
export function fitted(width: number, height: number, most = MOST): readonly [number, number] {
  const by = Math.min(1, most.width / width, most.height / height);
  const even = (length: number): number => Math.max(2, Math.round((length * by) / 2) * 2);
  return [even(width), even(height)];
}

const bySoftware = (width: number, height: number): Encoder => ({
  before: [],
  picture: [
    '-vf',
    `scale=${width}:${height}:flags=fast_bilinear,format=yuv420p`,
    '-c:v',
    'libx264',
    '-preset',
    'ultrafast',
    '-tune',
    'zerolatency',
  ],
});

const byGraphics = (width: number, height: number): Encoder => ({
  before: ['-vaapi_device', NODE],
  picture: [
    '-vf',
    `hwupload,scale_vaapi=w=${width}:h=${height}:format=nv12`,
    '-c:v',
    'h264_vaapi',
    '-bf',
    '0',
    '-b:v',
    '12M',
  ],
});

const ends = (args: readonly string[]): Promise<boolean> =>
  new Promise((resolve) => {
    const child = spawn('ffmpeg', args, { stdio: 'ignore', timeout: 5000 });
    child.once('error', () => resolve(false));
    child.once('close', (code) => resolve(code === 0));
  });

let graphics: Promise<boolean> | undefined;

/** Whether the graphics chip encodes here. Drivers promise more than they do, so it tries. */
const hasGraphics = (): Promise<boolean> =>
  (graphics ??= access(NODE, constants.R_OK | constants.W_OK).then(
    () => {
      const { before, picture } = byGraphics(320, 180);
      const source = ['-f', 'lavfi', '-i', 'color=black:size=640x360:rate=30,format=bgra'];
      return ends([
        '-nostdin',
        ...before,
        ...source,
        ...picture,
        '-frames:v',
        '3',
        '-f',
        'null',
        '-',
      ]);
    },
    () => false,
  ));

/** The encoder for pictures of this size: a tenth of the work where the graphics chip does it. */
export async function encoderFor(width: number, height: number): Promise<Encoder> {
  const [w, h] = fitted(width, height);
  return (await hasGraphics()) ? byGraphics(w, h) : bySoftware(w, h);
}

/** The same without an encoder: plain pictures of a size, for PipeWire. */
export async function rawFor(
  width: number,
  height: number,
  most?: { readonly width: number; readonly height: number },
): Promise<Encoder & { readonly width: number; readonly height: number }> {
  const [w, h] = fitted(width, height, most ?? { width, height });
  const size = { width: w, height: h };
  if (!(await hasGraphics()))
    return {
      ...size,
      before: [],
      picture: ['-vf', `scale=${w}:${h}:flags=fast_bilinear,format=nv12`],
    };
  const filter = `hwupload,scale_vaapi=w=${w}:h=${h}:format=nv12,hwdownload,format=nv12`;
  return { ...size, before: ['-vaapi_device', NODE], picture: ['-vf', filter] };
}
