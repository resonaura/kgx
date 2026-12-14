/* SPDX-License-Identifier: Apache-2.0. */
export { installCanvasBackend, type CanvasBackend } from './backend.js';
export { NativeCanvas2dSurface, type Canvas2dPresentCallback } from './canvas-2d.js';
export {
  createNativeCanvas,
  KgxCanvasElement,
  installKgxCanvasGlobals,
  type KgxCanvasContextKind,
  type KgxCanvasRect,
} from './element.js';
export { KgxCanvas, type KgxCanvasProps } from './surface.js';
export { transpileWebGlShader, type TranspiledShader } from './webgl/glsl.js';
export type { NativeWebGL2Context } from './webgl/context.js';
export type { NativeWebGLContextAttributes, WebGlFramePresentCallback } from './webgl/types.js';
export { KGX_CANVAS_HOST } from './host.js';

import { canvasBackend } from './backend.js';
import type { NativeWebGL2Context } from './webgl/context.js';
import type { NativeWebGLContextAttributes, WebGlFramePresentCallback } from './webgl/types.js';

export function createNativeWebGL2Context(
  canvas: { width: number; height: number },
  attributes: NativeWebGLContextAttributes | undefined,
  present: WebGlFramePresentCallback,
): NativeWebGL2Context {
  return canvasBackend().createWebGL2Context(canvas, attributes, present);
}
