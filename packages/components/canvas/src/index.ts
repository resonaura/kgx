/*
 * KazumiGX — originally developed as part of Haus.
 * Copyright © 2026 Andrii Vynohradov. All rights reserved.
 * Licensed under the Apache License, Version 2.0; see LICENSE.
 * SPDX-License-Identifier: Apache-2.0.
 */

export { Canvas, computeCanvasSize, presentCanvas, resolveCanvasDpr } from './canvas.js';
export {
  OrbitRig,
  type OrbitPointerReleaseResult,
  type OrbitPreset,
  type OrbitRigOptions,
} from './orbit.js';
export { disposeThreeObject, ThreeCanvas } from './three.js';
export type {
  CanvasContextAttributes,
  CanvasContextKind,
  CanvasFrameloop,
  CanvasFrameState,
  CanvasHandle,
  CanvasPointerInfo,
  CanvasProps,
  CanvasReadyEvent,
  CanvasRectLike,
  CanvasSize,
  ThreeCanvasProps,
  ThreeFrameContext,
  ThreeSceneContext,
  ThreeTapEvent,
  UniversalCanvasElement,
} from './types.js';
