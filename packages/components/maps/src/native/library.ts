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
  const canvas = map.getCanvas();
  // The context hands a frame on by itself as soon as it is whole.
  const end = showFrames(canvas, (width, height, pixels) => {
    surface.presentPixels(width, height, pixels, 'bgra-bottom-up');
  });
  return { show: () => undefined, end };
}

const nativeImages = new Map<string, CanvasImageSource>();
const nativeInflight = new Map<string, Promise<CanvasImageSource | null>>();

function loadNativeImage(src: string): Promise<CanvasImageSource | null> {
  const hit = nativeImages.get(src);
  if (hit) return Promise.resolve(hit);
  const pending = nativeInflight.get(src);
  if (pending) return pending;
  const job = (async (): Promise<CanvasImageSource | null> => {
    try {
      let bytes: Buffer;
      if (src.startsWith('data:')) {
        const comma = src.indexOf(',');
        if (comma < 0) return null;
        const meta = src.slice(5, comma);
        const body = src.slice(comma + 1);
        bytes = meta.includes(';base64')
          ? Buffer.from(body, 'base64')
          : Buffer.from(decodeURIComponent(body), 'utf8');
      } else {
        const res = await fetch(src, { signal: AbortSignal.timeout(7000) });
        if (!res.ok) return null;
        bytes = Buffer.from(await res.arrayBuffer());
      }
      if (bytes.length === 0) return null;
      const decoded: unknown = await drawing().loadImage(bytes);
      const source = decoded as CanvasImageSource;
      if (nativeImages.size >= 96) {
        const oldest = nativeImages.keys().next().value;
        if (oldest !== undefined) nativeImages.delete(oldest);
      }
      nativeImages.set(src, source);
      return source;
    } catch {
      return null;
    }
  })().finally(() => nativeInflight.delete(src));
  nativeInflight.set(src, job);
  return job;
}

export function openLibrary({ drawing: given, worker }: NativeLibraryOptions): MapHost {
  useDrawing(given);
  library.setWorkerUrl(worker);
  return {
    library,
    board,
    loadImage: loadNativeImage,
    screen,
    box: (size) => {
      const box: unknown = new PageBox(size);
      if (!isBox(box)) throw new Error('This is no box.');
      return box;
    },
  };
}
