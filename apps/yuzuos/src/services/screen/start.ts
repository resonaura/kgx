/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { execFile } from 'node:child_process';
import { createValue, cutPicture, type ScreenPort, type ScreenState } from '@kgx/desktop';
import { pickPortalColor } from '@kgx/platform-desktop';
import { cutPpm, readPpm, type Ppm } from './ppm.js';

/** A whole screen of 8K is a hundred megabytes. */
const MOST = 256 * 1024 * 1024;
const WAIT_MS = 5000;
/** Enough to see how many pixels a point has, also where that is not a whole number. */
const PROBE = 100;

/** A picture of the screen, or of a part of it in its points. */
export type Shot = (area?: string) => Promise<Uint8Array>;
/** `grim` reads the screen of every compositor that lets programs copy it. */
const grim: Shot = (area) =>
  new Promise((resolve, reject) => {
    const args = ['-t', 'ppm', ...(area === undefined ? [] : ['-g', area]), '-'];
    const options = { encoding: 'buffer', timeout: WAIT_MS, maxBuffer: MOST } as const;
    execFile('grim', args, options, (error, stdout) => {
      if (error) reject(error);
      else resolve(new Uint8Array(stdout));
    });
  });

export interface ScreenHome {
  readonly shot: Shot;
  readonly pick: NonNullable<ScreenPort['pick']>;
  readonly report: (error: unknown) => void;
}

/**
 * The screen of a Wayland desktop. No program knows there where the pointer is, so that the place
 * is moved by keys, or the person chooses a colour by the means of the desktop.
 */
export function openScreen({ shot, pick, report }: ScreenHome): ScreenPort {
  const value = createValue<ScreenState>({
    access: 'closed',
    width: 0,
    height: 0,
    scale: 1,
    space: 'srgb',
  });
  let looking = false;
  const look = async (): Promise<void> => {
    if (looking) return;
    looking = true;
    try {
      const [whole, part] = [readPpm(await shot()), readPpm(await shot(`0,0 ${PROBE}x${PROBE}`))];
      const { width, height } = whole;
      value.set((was) => ({ ...was, access: 'open', width, height, scale: part.width / PROBE }));
    } catch (error) {
      // A compositor may keep the screen for itself: a colour can be chosen all the same.
      report(error);
    }
  };
  const read: ScreenPort['read'] = async (area, size) => {
    const { width, height, scale } = value.state();
    const floor = (one: number, most: number): number =>
      Math.floor(Math.min(most, Math.max(0, one)) / scale);
    const ceil = (one: number, most: number): number =>
      Math.ceil(Math.min(most, Math.max(0, one)) / scale);
    const [left, top] = [floor(area.x, width), floor(area.y, height)];
    const right = ceil(area.x + area.width, width);
    const bottom = ceil(area.y + area.height, height);
    const none: Ppm = { width: 0, height: 0, bytes: new Uint8Array() };
    const seen =
      right > left && bottom > top
        ? readPpm(await shot(`${left},${top} ${right - left}x${bottom - top}`))
        : none;
    const picture = cutPpm(seen, Math.round(left * scale), Math.round(top * scale), area);
    return size ? cutPicture(picture, { ...area, x: 0, y: 0 }, size.width, size.height) : picture;
  };
  void look();
  return { state: value.state, subscribe: value.subscribe, read, release: () => undefined, pick };
}

export const startScreen = (report: (error: unknown) => void): ScreenPort =>
  openScreen({ shot: grim, pick: () => pickPortalColor(), report });
