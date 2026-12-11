/*
 * KazumiGX — originally developed as part of Haus.
 * Copyright © 2026 Andrii Vynohradov. All rights reserved.
 * Licensed under the Apache License, Version 2.0; see LICENSE.
 * SPDX-License-Identifier: Apache-2.0.
 */

export { WebGlShaderBackdropCompiler, resolveShadeBodyGlsl } from './compiler.js';
export { DomShaderBox, DomShaderPressable } from './dom-elements.js';
export { KGX_SHADER_GLSL_PRELUDE } from '@kgx/shaders/transpile';
export {
  DomShaderBackdropManager,
  getDomShaderBackdropManager,
  notifyDomShaderBackdrop,
  supportsSvgBackdropFilter,
  useDomShaderBackdrop,
} from './manager.js';
export { PROBE_VERTEX_SHADER_GLSL, buildProbeFragmentShaderGlsl } from './probe-glsl.js';
export {
  buildSvgFilterPrimitives,
  populateSvgFilterElement,
  type CompiledSvgBackdropFilter,
  type SvgPrimitiveDescriptor,
  type UniformOverlaySpec,
} from './svg-filter.js';
export {
  resolveShaderBackdrop,
  type ResolvedLiquidGlassParams,
  type ResolvedShaderBackdrop,
  type RgbaFloatTuple,
} from './uniforms.js';
export { transpileKgxWgslToGlsl } from '@kgx/shaders/transpile';
