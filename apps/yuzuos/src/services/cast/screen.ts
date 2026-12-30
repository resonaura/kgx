/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { randomUUID } from 'node:crypto';
import { setTimeout as delay } from 'node:timers/promises';
import type { Compositor } from '@kgx/spaces';
import { fields } from '../bus.js';
import { run as runTool, type Run } from './avahi.js';
import { Resources, waitFor, type Report } from './capture.js';
import { rawFor } from './encoder.js';

/** A live picture of a screen in PipeWire, which programs take by its number. */
export interface ScreenNode {
  readonly id: number;
  readonly width: number;
  readonly height: number;
  readonly stop: () => void;
}

const PATIENCE = 8000;

/**
 * Programs that the shell itself started to send a screen somewhere, by their process, with the
 * screen. The person has chosen it already, so the portal does not ask once more.
 */
export type OwnShares = Map<number, string>;
export const ownShares: OwnShares = new Map();

const quoted = (word: string): string => `'${word.replaceAll("'", `'\\''`)}'`;

/** The number PipeWire gave to the node of this name. */
export function nodeNamed(dump: unknown, name: string): number | undefined {
  for (const entry of Array.isArray(dump) ? dump : []) {
    const { id, info } = fields(entry);
    if (fields(fields(info).props)['node.name'] === name && typeof id === 'number') return id;
  }
  return undefined;
}

/**
 * Each frame of the compositor goes to PipeWire as soon as it is there, and a late one is left out:
 * whoever watches sees the screen as it is now, not a film of what it was.
 */
export async function openScreenNode(
  compositor: Compositor,
  output: string,
  options: {
    readonly most?: { readonly width: number; readonly height: number };
    readonly ended?: () => void;
    readonly report: Report;
    readonly run?: Run;
  },
): Promise<ScreenNode> {
  const { most, report, run = runTool } = options;
  const resources = new Resources(report);
  const over = (): void => {
    if (resources.closed) return;
    resources.close();
    options.ended?.();
  };
  try {
    const id = `node-${randomUUID().replaceAll('-', '').slice(0, 12)}`;
    compositor.startCapture?.({ id, output, fps: 30, pointer: true });
    resources.add(() => compositor.stopCapture?.(id));
    const film = await waitFor(compositor, () =>
      compositor.state().captures?.find((one) => one.id === id),
    );
    const { before, picture, width, height } = await rawFor(film.width, film.height, most);
    const name = `yuzu-screen-${id}`;
    const reader =
      `ffmpeg -nostdin -loglevel error ${before.join(' ')} -fflags nobuffer` +
      ` -use_wallclock_as_timestamps 1 -f rawvideo -pixel_format ${film.pixelFormat}` +
      ` -video_size ${film.width}x${film.height} -framerate ${film.fps}` +
      ` -i ${quoted(`unix://${film.socket}`)} ${picture.join(' ')}` +
      ' -fps_mode passthrough -f rawvideo -flush_packets 1 pipe:1';
    const source =
      `gst-launch-1.0 -q fdsrc fd=0 blocksize=${(width * height * 3) / 2} do-timestamp=true` +
      ` ! rawvideoparse format=nv12 width=${width} height=${height} framerate=${film.fps}/1` +
      ' ! queue max-size-buffers=1 leaky=downstream ! pipewiresink mode=provide sync=false' +
      ` stream-properties=p,media.class=Video/Source,node.name=${name}`;
    // The pictures go from one to the other by themselves and never through this process.
    resources.process('sh', ['-c', `${reader} | ${source}`], over);
    const until = Date.now() + PATIENCE;
    while (!resources.closed && Date.now() < until) {
      const node = nodeNamed(JSON.parse(await run('pw-dump')), name);
      if (node !== undefined) return { id: node, width, height, stop: resources.close };
      await delay(100);
    }
    throw new Error('the picture of the screen did not come to PipeWire');
  } catch (error) {
    resources.close();
    throw error;
  }
}
