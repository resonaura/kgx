/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { cutPicture, type CameraFeed, type CameraFxPort, type ScreenPicture } from '@kgx/desktop';
import type { Env } from '@kgx/yuzu-registry/node';
import { openFeed, type Source } from '../optics/feed.js';
import { sharedCameras, sharedSource } from '../optics/shared.js';
import { commandOf, run } from '../voice/run.js';

/** The monitor of the devices does not count streams with this beginning as those of a program. */
const NAME = 'yuzu_managed_preview';
const WIDE = 640;
const PER_SECOND = 20;

interface PixelCanvas extends HTMLCanvasElement {
  readonly presentPixels?: (width: number, height: number, pixels: Uint8Array) => void;
}

/** What fits into the box without bars, as a mirror shows it. */
export function mirrored(picture: ScreenPicture, width: number, height: number): ScreenPicture {
  const scale = Math.min(picture.width / width, picture.height / height);
  const [w, h] = [Math.round(width * scale), Math.round(height * scale)];
  const [x, y] = [Math.floor((picture.width - w) / 2), Math.floor((picture.height - h) / 2)];
  const cut = cutPicture(picture, { x, y, width: w, height: h }, width, height);
  // Four parts of a pixel at once.
  const pixels = new Uint32Array(cut.pixels.slice().buffer);
  for (let row = 0; row < height; row += 1)
    pixels.subarray(row * width, (row + 1) * width).reverse();
  return { width, height, pixels: new Uint8ClampedArray(pixels.buffer) };
}

/** The camera that is looked through now, or the first there is, in a small size. */
async function sourceNow(env: Env): Promise<Source | null> {
  const [dump, gstreamer] = await Promise.all([
    commandOf('pw-dump', env),
    commandOf('gst-launch-1.0', env),
  ]);
  if (dump === null || gstreamer === null) return null;
  const all = sharedCameras((await run(dump, ['-N'])).toString());
  const camera = all.find(({ runs }) => runs) ?? all[0];
  if (!camera) return null;
  const height = Math.round((WIDE * camera.height) / camera.width / 2) * 2;
  return sharedSource(gstreamer, { ...camera, width: WIDE, height }, NAME, PER_SECOND);
}

/**
 * What the camera sees, for the panel in the menu bar. PipeWire gives the same pictures to the
 * program and to this. One that holds the device alone leaves nothing to show.
 */
export function cameraPreview(
  env: Env,
  report: (message: string) => void,
): NonNullable<CameraFxPort['attachPreview']> {
  return (canvas: PixelCanvas) => {
    let feed: CameraFeed | null = null;
    let over = false;
    const show = (picture: ScreenPicture): void => {
      if (over || !canvas.presentPixels) return;
      const { width, height, pixels } = mirrored(picture, canvas.width, canvas.height);
      canvas.presentPixels(width, height, new Uint8Array(pixels.buffer));
    };
    const open = async (): Promise<void> => {
      const source = await sourceNow(env);
      if (!source || over) return;
      const opened = await openFeed(source, { gone: () => undefined, frame: show });
      if (over) opened.stop();
      else feed = opened;
    };
    open().catch((error: unknown) => report(`The preview of the camera: ${String(error)}`));
    return () => {
      over = true;
      feed?.stop();
    };
  };
}
