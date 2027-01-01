/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { cutPicture, type CameraFeed, type PixelArea, type ScreenPicture } from '@kgx/desktop';
import { lastLine, spawn, type Spawn } from '../voice/run.js';
import { Frames } from './frames.js';

/** A program that writes the pictures of a camera to its output. */
export interface Source {
  readonly command: string;
  readonly args: readonly string[];
  /** Left out where each picture tells its own. */
  readonly size?: { readonly width: number; readonly height: number };
}

export interface FeedListeners {
  readonly gone: () => void;
  readonly frame?: (picture: ScreenPicture) => void;
}

/** Opens a camera. It is open once its first picture has come. */
export function openFeed(
  { command, args, size }: Source,
  { gone, frame: onFrame }: FeedListeners,
  start: Spawn = spawn,
): Promise<CameraFeed> {
  return new Promise((done, failed) => {
    const child = start(command, args);
    let said = '';
    let state: 'opens' | 'on' | 'over' = 'opens';
    let newest: ScreenPicture | null = null;
    /** What was cut last. Who asks for the same before the next picture gets the same object. */
    let last: { readonly key: string; readonly picture: ScreenPicture } | null = null;
    const stop = (): void => {
      clearTimeout(opening);
      state = 'over';
      child.kill();
    };
    const fail = (error: Error): void => {
      const before = state;
      stop();
      if (before === 'opens') failed(error);
      if (before === 'on') gone();
    };
    // A device can stay listed even when its producer has stopped sending frames.
    const opening = setTimeout(() => fail(new Error('The camera did not deliver a frame.')), 5000);
    const look = (area: PixelArea, width: number, height: number): ScreenPicture | null => {
      if (!newest) return null;
      const key = [area.x, area.y, area.width, area.height, width, height].join();
      if (last?.key !== key) last = { key, picture: cutPicture(newest, area, width, height) };
      return last.picture;
    };
    const frames = new Frames((frame) => {
      newest = frame;
      last = null;
      onFrame?.(frame);
      if (state !== 'opens') return;
      clearTimeout(opening);
      state = 'on';
      done({ width: frame.width, height: frame.height, look, stop });
    }, size);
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
