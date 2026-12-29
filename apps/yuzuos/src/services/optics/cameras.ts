/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { watch } from 'node:fs';
import { readdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import {
  cutPicture,
  type CameraFeed,
  type Cameras,
  type OpticSource,
  type ScreenPicture,
} from '@kgx/desktop';
import { cutPpm, type Ppm } from '../screen/ppm.js';
import { lastLine, spawn, type Spawn } from '../voice/run.js';
import { Frames } from './frames.js';

const DEVICES = '/sys/class/video4linux';
const LOOKS_DOWN = /desk ?view/i;
/** Enough for a hand that moves, and gentle to the processor. */
const PER_SECOND = 20;

/** The cameras that the kernel knows. Others of their devices send only what belongs to pictures. */
export async function camerasIn(folder = DEVICES): Promise<readonly OpticSource[]> {
  const names = await readdir(folder).catch((error: NodeJS.ErrnoException) => {
    // A computer without a camera has no such folder.
    if (error.code === 'ENOENT') return [];
    throw error;
  });
  const text = async (name: string, what: string): Promise<string> =>
    (await readFile(join(folder, name, what), 'utf8')).trim();
  const found = await Promise.all(
    names
      .filter((name) => /^video\d+$/.test(name))
      .toSorted((a, b) => Number(a.slice(5)) - Number(b.slice(5)))
      .map(async (id): Promise<OpticSource | null> => {
        if ((await text(id, 'index')) !== '0') return null;
        // Many cameras say their name twice: `Integrated Camera: Integrated C`.
        const [name = ''] = (await text(id, 'name')).split(': ');
        return LOOKS_DOWN.test(name)
          ? { id, kind: 'desk' }
          : { id, kind: 'camera', ...(name ? { name } : {}) };
      }),
  );
  return found.filter((one) => one !== null);
}

/** Opens a camera through ffmpeg, which knows all the ways in which cameras pack their pictures. */
export function openCamera(
  ffmpeg: string,
  id: string,
  gone: () => void,
  start: Spawn = spawn,
): Promise<CameraFeed> {
  const args = ['-hide_banner', '-loglevel', 'error', '-nostdin', '-fflags', 'nobuffer'];
  // The camera takes the nearest size that it has.
  args.push('-f', 'v4l2', '-video_size', '1920x1080', '-i', `/dev/${id}`);
  args.push('-vf', `fps=${PER_SECOND}`, '-f', 'image2pipe', '-c:v', 'ppm', '-');
  return new Promise((done, failed) => {
    const child = start(ffmpeg, args);
    let said = '';
    let state: 'opens' | 'on' | 'over' = 'opens';
    let newest: Ppm | null = null;
    let whole: ScreenPicture | null = null;
    const stop = (): void => {
      state = 'over';
      child.kill();
    };
    const fail = (error: Error): void => {
      const before = state;
      stop();
      if (before === 'opens') failed(error);
      if (before === 'on') gone();
    };
    const picture = (): ScreenPicture | null => {
      if (!newest) return null;
      const { width, height } = newest;
      return (whole ??= cutPpm(newest, 0, 0, { x: 0, y: 0, width, height }));
    };
    const frames = new Frames((frame) => {
      newest = frame;
      whole = null;
      if (state !== 'opens') return;
      state = 'on';
      const { width, height } = frame;
      done({
        width,
        height,
        look: (area, w, h) => {
          const seen = picture();
          return seen && cutPicture(seen, area, w, h);
        },
        stop,
      });
    });
    child.stderr.on('data', (part: Buffer) => (said = (said + part.toString()).slice(-4000)));
    child.stdout.on('data', (part: Buffer) => {
      if (state === 'over') return;
      try {
        frames.push(part);
      } catch (error) {
        fail(error instanceof Error ? error : new Error(String(error)));
      }
    });
    child.once('error', fail);
    child.once('close', () => {
      if (state !== 'over') fail(new Error(lastLine(said) || 'The camera does not answer.'));
    });
  });
}

export interface CameraHome {
  /** Null where there is no ffmpeg. */
  readonly ffmpeg: string | null;
  readonly allowed: () => Promise<boolean>;
  readonly report: (error: unknown) => void;
}

export const camerasHere = ({ ffmpeg, allowed, report }: CameraHome): Cameras => ({
  list: () => camerasIn(),
  watch: (changed) => {
    try {
      // The kernel makes and removes the devices there.
      const eyes = watch('/dev', (_, name) => {
        if (name?.startsWith('video')) changed();
      });
      eyes.on('error', report);
      eyes.unref();
    } catch (error) {
      report(error);
    }
  },
  start: async (id, gone) => {
    if (ffmpeg === null) throw new Error('ffmpeg is needed to look through a camera.');
    return (await allowed()) ? openCamera(ffmpeg, id, gone) : null;
  },
});
