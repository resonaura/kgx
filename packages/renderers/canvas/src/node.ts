/* SPDX-License-Identifier: Apache-2.0. */
// The desktop host provides actual Skia/OpenGL objects to local or VM canvas consumers.
import { createCanvas, DOMMatrix, ImageData, loadImage, Path2D } from '@napi-rs/canvas';
import { installCanvasBackend, type CanvasBackend } from './backend.js';
import { createNativeWebGL2Context } from './webgl/context.js';

export const NODE_CANVAS_BACKEND: CanvasBackend = Object.freeze({
  createCanvas,
  ImageData,
  readImage: (bytes: Uint8Array) => loadImage(bytes),
  shapes: { DOMMatrix, Path2D },
  createWebGL2Context: createNativeWebGL2Context,
});

installCanvasBackend(NODE_CANVAS_BACKEND);

/** Resolves Skia for off-thread font-catalog prewarming by desktop hosts. */
export function resolveKgxCanvasModuleUrl(): string | undefined {
  try {
    return import.meta.resolve('@napi-rs/canvas');
  } catch {
    return undefined;
  }
}
