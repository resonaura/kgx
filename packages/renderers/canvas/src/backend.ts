/* SPDX-License-Identifier: Apache-2.0. */
// Native objects stay in the host; the same canvas implementation consumes this port in a VM.
import type { Canvas, ImageData } from '@napi-rs/canvas';
import type { createNativeWebGL2Context } from './webgl/context.js';

export interface CanvasBackend {
  readonly createCanvas: (width: number, height: number) => Canvas;
  readonly ImageData: typeof ImageData;
  readonly createWebGL2Context: typeof createNativeWebGL2Context;
}

let installed: CanvasBackend | undefined;

/** Install once per JavaScript realm, before creating canvas globals or surfaces. */
export function installCanvasBackend(backend: CanvasBackend): void {
  if (installed && installed !== backend)
    throw new Error('A canvas backend is already installed in this realm');
  installed = backend;
}

export function canvasBackend(): CanvasBackend {
  if (!installed) throw new Error('Install a canvas backend before creating a native canvas');
  return installed;
}
