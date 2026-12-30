/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

/** MapLibre on a system without a page: this is built into a file of its own, with its page. */
import * as library from 'maplibre-gl';
import type { Map as LibraryMap } from 'maplibre-gl';
import type { DrawingBoard, MapHost, MapScreen } from '../library.js';
import { drawing, PageBox, showFrames, useDrawing, type Drawing } from './page.js';

export interface NativeLibraryOptions {
  readonly drawing: Drawing;
  /** The address of the built `worker.ts`. */
  readonly worker: string;
}

interface PixelSurface {
  presentPixels(width: number, height: number, pixels: Uint8Array, format: 'bgra-bottom-up'): void;
}
const takesPixels = (surface: unknown): surface is PixelSurface =>
  typeof surface === 'object' &&
  surface !== null &&
  'presentPixels' in surface &&
  typeof surface.presentPixels === 'function';

const isBox = (box: unknown): box is HTMLElement => box instanceof PageBox;
const isContext = (context: unknown): context is CanvasRenderingContext2D =>
  typeof context === 'object' && context !== null;

function board(width: number, height: number): DrawingBoard {
  const context: unknown = drawing().createCanvas(width, height).getContext('2d');
  if (!isContext(context)) throw new Error('This system draws no pictures.');
  return { context, width, height };
}

function screen(map: LibraryMap, surface: unknown): MapScreen {
  if (!takesPixels(surface)) throw new Error('A map needs a surface that takes pixels.');
  let over = false;
  // The context hands a frame on by itself as soon as it is whole.
  showFrames(map.getCanvas(), (width, height, pixels) => {
    if (!over) surface.presentPixels(width, height, pixels, 'bgra-bottom-up');
  });
  return { show: () => undefined, end: () => void (over = true) };
}

export function openLibrary({ drawing: given, worker }: NativeLibraryOptions): MapHost {
  useDrawing(given);
  library.setWorkerUrl(worker);
  return {
    library,
    board,
    screen,
    box: (size) => {
      const box: unknown = new PageBox(size);
      if (!isBox(box)) throw new Error('This is no box.');
      return box;
    },
  };
}
