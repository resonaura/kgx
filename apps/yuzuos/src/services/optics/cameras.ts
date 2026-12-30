/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { watch } from 'node:fs';
import { readdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { Cameras, OpticSource } from '@kgx/desktop';
import type { Env } from '@kgx/yuzu-registry/node';
import { commandOf, run } from '../voice/run.js';
import { openFeed, type Source } from './feed.js';
import { sharedCameras, sharedSource } from './shared.js';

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

/** Through ffmpeg, which knows all the ways in which cameras pack their pictures. Only one can. */
export function deviceSource(ffmpeg: string, id: string): Source {
  const args = ['-hide_banner', '-loglevel', 'error', '-nostdin', '-fflags', 'nobuffer'];
  // The camera takes the nearest size that it has.
  args.push('-f', 'v4l2', '-video_size', '1920x1080', '-i', `/dev/${id}`);
  args.push('-vf', `fps=${PER_SECOND}`, '-pix_fmt', 'rgba');
  args.push('-f', 'image2pipe', '-c:v', 'pam', '-');
  return { command: ffmpeg, args };
}

/** What PipeWire has of a device, when it and the programs that read from it are there. */
async function sharedOf(env: Env, id: string): Promise<Source | null> {
  const [dump, gstreamer] = await Promise.all([
    commandOf('pw-dump', env),
    commandOf('gst-launch-1.0', env),
  ]);
  if (dump === null || gstreamer === null) return null;
  const all = sharedCameras((await run(dump, ['-N'])).toString());
  const camera = all.find(({ device }) => device === `/dev/${id}`);
  return camera ? sharedSource(gstreamer, camera, 'yuzu_camera', PER_SECOND) : null;
}

export interface CameraHome {
  readonly env: Env;
  /** Null where there is no ffmpeg. */
  readonly ffmpeg: string | null;
  readonly allowed: () => Promise<boolean>;
  readonly report: (error: unknown) => void;
}

export const camerasHere = ({ env, ffmpeg, allowed, report }: CameraHome): Cameras => ({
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
    if (!(await allowed())) return null;
    const shared = await sharedOf(env, id).catch((error: unknown) => {
      report(error);
      return null;
    });
    if (shared) {
      try {
        return await openFeed(shared, { gone });
      } catch (error) {
        // It may still answer to one who asks it directly.
        if (ffmpeg === null) throw error;
        report(error);
      }
    }
    if (ffmpeg === null) throw new Error('ffmpeg is needed to look through a camera.');
    return openFeed(deviceSource(ffmpeg, id), { gone });
  },
});
