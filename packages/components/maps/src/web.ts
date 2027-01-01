/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

/** Maps in a browser: both where the page draws the elements and where the engine does. */
import type { Map as LibraryMap } from 'maplibre-gl';
import { frameReader } from './stage/reader.js';
import { provideMapHost, type DrawingBoard, type MapHost, type MapScreen } from './library.js';

const WORKER = new URL('maplibre-gl/dist/maplibre-gl-worker.mjs', import.meta.url).href;

interface PixelSurface {
  presentPixels(
    width: number,
    height: number,
    pixels: Uint8Array,
    format?: 'rgba' | 'rgba-bottom-up',
  ): void;
}
const takesPixels = (surface: object): surface is PixelSurface =>
  'presentPixels' in surface && typeof surface.presentPixels === 'function';

function board(width: number, height: number): DrawingBoard {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext('2d', { willReadFrequently: true });
  if (!context) throw new Error('This browser draws no pictures.');
  return { context, width, height };
}

function screen(map: LibraryMap, surface: unknown): MapScreen {
  const from = map.getCanvas();
  if (typeof surface === 'object' && surface !== null && takesPixels(surface)) {
    const gl = from.getContext('webgl2');
    if (!gl) throw new Error('This browser has no WebGL 2.');
    return frameReader(gl, (width, height, pixels) =>
      surface.presentPixels(width, height, pixels, 'rgba-bottom-up'),
    );
  }
  if (!(surface instanceof HTMLCanvasElement)) throw new Error('A map needs a canvas.');
  // On a page both canvases are with the graphics card, and the picture stays there.
  const context = surface.getContext('2d');
  return {
    show: () => {
      if (surface.width !== from.width) surface.width = from.width;
      if (surface.height !== from.height) surface.height = from.height;
      context?.clearRect(0, 0, from.width, from.height);
      context?.drawImage(from, 0, 0);
    },
    end: () => undefined,
  };
}

const webImages = new Map<string, CanvasImageSource>();
const webInflight = new Map<string, Promise<CanvasImageSource | null>>();

function loadWebImage(src: string): Promise<CanvasImageSource | null> {
  const hit = webImages.get(src);
  if (hit) return Promise.resolve(hit);
  const pending = webInflight.get(src);
  if (pending) return pending;
  const job = new Promise<CanvasImageSource | null>((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      if (webImages.size >= 96) {
        const oldest = webImages.keys().next().value;
        if (oldest !== undefined) webImages.delete(oldest);
      }
      webImages.set(src, img);
      resolve(img);
    };
    img.onerror = () => resolve(null);
    img.src = src;
  }).finally(() => webInflight.delete(src));
  webInflight.set(src, job);
  return job;
}

async function open(): Promise<MapHost> {
  const library = await import('maplibre-gl');
  library.setWorkerUrl(WORKER);
  return {
    library,
    board,
    loadImage: loadWebImage,
    screen,
    box: (size) => {
      const box = document.createElement('div');
      Object.defineProperties(box, {
        clientWidth: { get: () => size().width },
        clientHeight: { get: () => size().height },
      });
      return box;
    },
  };
}

/** Lets maps run in this page. */
export const provideWebMaps = (): void => provideMapHost(open);
