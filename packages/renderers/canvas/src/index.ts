/*
 * KazumiGX
 * Licensed under the Apache License, Version 2.0; see LICENSE.
 * SPDX-License-Identifier: Apache-2.0.
 */

export {
  NativeCanvas2dSurface,
  resolveKgxCanvasModuleUrl,
  type Canvas2dPresentCallback,
} from './canvas-2d.js';
export {
  createNativeCanvas,
  KgxCanvasElement,
  installKgxCanvasGlobals,
  type KgxCanvasContextKind,
  type KgxCanvasRect,
} from './element.js';
export { KgxCanvas, type KgxCanvasProps } from './surface.js';
export { createNativeWebGL2Context, type NativeWebGL2Context } from './webgl/context.js';
export { transpileWebGlShader, type TranspiledShader } from './webgl/glsl.js';
export type { NativeWebGLContextAttributes, WebGlFramePresentCallback } from './webgl/types.js';
export { KGX_CANVAS_HOST } from './host.js';
