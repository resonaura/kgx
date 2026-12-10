/*
 * Built-in effects. These describe the implementations that already exist in the KazumiGX engine,
 * the legacy D3D9/CPU renderers, and the DOM/native adapters; they do not reimplement anything.
 * The per-backend table records the support levels verified in the pre-extraction audit
 * (docs/migration/verification-matrix.md). Wire ids stay `haus.*` because the native renderers
 * classify shaders by these labels; `kgx.*` aliases are registered by createBuiltinEffectRegistry.
 */

import { colorToken } from '@kazumigx/ir';
import {
  COMPILED_GLASS_RIM_GLSL,
  COMPILED_GLASS_RIM_WGSL,
  COMPILED_LIQUID_GLASS_GLSL,
  COMPILED_LIQUID_GLASS_WGSL,
  COMPILED_PROGRESSIVE_BLUR_WGSL,
  SHADER_IDS,
} from '@kazumigx/shaders';
import { defineEffect, type EffectImplementation } from './effect.js';
import { param } from './params.js';
import { EffectRegistry, type EffectRegistryOptions } from './registry.js';

const exact: EffectImplementation = { kind: 'builtin', fidelity: 'exact' };

const KAZUMIGX_EXACT = {
  'kazumigx-metal': exact,
  'kazumigx-wgpu': exact,
  'kazumigx-dx11': exact,
  'canvas-webgpu': exact,
  'canvas-webgl2': exact,
  'legacy-soft': exact,
} as const;

export const glassRimEffect = defineEffect({
  id: SHADER_IDS.glassRim,
  version: 1,
  description:
    'Analytical continuous-corner rim lighting: specular crest, inner diffuse bloom, side darkening, color/effect adaptation, 7 light motions.',
  params: {
    preset: param.enum(['panel', 'dock', 'pill', 'card', 'medium', 'control', 'circle'], 'panel'),
    radiusPx: param.number(0, { min: 0 }),
    opacity: param.number(1, { min: 0, max: 1 }),
    tintColor: param.color(),
    effectColors: param.colors(3),
    effectMotion: param.enum(
      ['none', 'flicker', 'pulse', 'rainbow', 'aurora', 'wave', 'sparkle', 'beat'],
      'none',
    ),
    variant: param.enum(['card', 'panel'], 'card'),
    continuous: param.boolean(true),
  },
  implementations: {
    ...KAZUMIGX_EXACT,
    'legacy-d3d9-sm3': {
      kind: 'builtin',
      fidelity: 'exact',
      note: 'motion keyframes hoisted to CPU',
    },
    'legacy-d3d9-sm2': {
      kind: 'builtin',
      fidelity: 'exact',
      note: 'motion keyframes hoisted to CPU (ps_2_0 64-ALU limit)',
    },
    'dom-chromium': {
      kind: 'approximation',
      description: 'analytical nine-slice alpha mask + CSS keyframes (dom-glass-rim)',
    },
    'dom-webkit': {
      kind: 'approximation',
      description: 'analytical nine-slice alpha mask + CSS keyframes (dom-glass-rim)',
    },
    'dom-gecko': {
      kind: 'approximation',
      description: 'analytical nine-slice alpha mask + CSS keyframes (dom-glass-rim)',
    },
    'native-core': { kind: 'approximation', description: 'flat border' },
  },
  portable: { kind: 'shader', wgsl: COMPILED_GLASS_RIM_WGSL, glsl: COMPILED_GLASS_RIM_GLSL },
  fallback: { kind: 'none', reason: 'rim lighting is decoration; the surface renders without it' },
  accessibility: { reducedTransparency: 'keep', reducedMotion: 'static' },
});

export const liquidGlassEffect = defineEffect({
  id: SHADER_IDS.liquidGlass,
  version: 1,
  description:
    'Snell bevel refraction with 8-rooks supersampling, chromatic dispersion, magnification, saturation, tint, and rim lighting.',
  params: {
    blurRadius: param.number(18, { min: 0, max: 64 }),
    refractionStrength: param.number(16, { min: 0 }),
    chromaticDispersion: param.number(0.65, { min: 0 }),
    bevelWidth: param.number(13.28, { min: 4, max: 48 }),
    ior: param.number(1.5, { min: 1.05, max: 2.5 }),
    saturation: param.number(1.35, { min: 0 }),
    tintColor: param.color(colorToken('materialTop')),
    tintOpacity: param.number(0.24, { min: 0, max: 1 }),
    cornerExponent: param.number(1.4, { min: 1 }),
  },
  implementations: {
    ...KAZUMIGX_EXACT,
    'legacy-d3d9-sm3': exact,
    'legacy-d3d9-sm2': {
      kind: 'builtin',
      fidelity: 'reduced',
      note: 'simplified SM2.0 program (64-ALU limit)',
    },
    'dom-chromium': {
      kind: 'approximation',
      description: 'WebGL2 displacement map → SVG feDisplacementMap backdrop filter',
    },
    'dom-webkit': {
      kind: 'approximation',
      description: 'CSS backdrop-filter blur/saturate + tint (no bevel refraction)',
    },
    'dom-gecko': {
      kind: 'approximation',
      description: 'CSS backdrop-filter blur/saturate + tint (no bevel refraction)',
    },
  },
  portable: {
    kind: 'shader',
    wgsl: COMPILED_LIQUID_GLASS_WGSL,
    glsl: COMPILED_LIQUID_GLASS_GLSL,
    samplesBackdrop: true,
  },
  fallback: {
    kind: 'material',
    material: {
      kind: 'backdrop',
      backdrop: {
        blurRadius: 18,
        saturation: 1.35,
        vibrancy: 'regular',
        tintColor: colorToken('materialTop'),
        tintOpacity: 0.24,
      },
      fallbackColor: colorToken('card'),
    },
  },
  accessibility: { reducedTransparency: 'fallback' },
});

export const progressiveBlurEffect = defineEffect({
  id: SHADER_IDS.progressiveBlur,
  version: 1,
  description: 'Directional smoothstep ramp over the pre-blurred backdrop.',
  params: {
    edge: param.enum(['top', 'bottom'], 'top'),
    start: param.number(0, { min: 0, max: 1 }),
    plateau: param.number(1, { min: 0, max: 1 }),
    blurRadius: param.number(18, { min: 0 }),
  },
  implementations: {
    ...KAZUMIGX_EXACT,
    'legacy-d3d9-sm3': exact,
    'legacy-d3d9-sm2': exact,
    'dom-chromium': { kind: 'approximation', description: 'three masked backdrop-filter bands' },
    'dom-webkit': { kind: 'approximation', description: 'three masked backdrop-filter bands' },
    'dom-gecko': { kind: 'approximation', description: 'three masked backdrop-filter bands' },
    'native-core': { kind: 'approximation', description: 'gradient scrim' },
  },
  portable: { kind: 'shader', wgsl: COMPILED_PROGRESSIVE_BLUR_WGSL, samplesBackdrop: true },
  fallback: { kind: 'none', reason: 'edge blur is decoration' },
  accessibility: { reducedTransparency: 'fallback' },
});

export const BUILTIN_EFFECTS = [glassRimEffect, liquidGlassEffect, progressiveBlurEffect] as const;

/** `kgx.*` names for the built-in effects. The `haus.*` wire ids remain canonical. */
export const BUILTIN_EFFECT_ALIASES: Readonly<Record<string, string>> = {
  'kgx.glass-rim.v1': SHADER_IDS.glassRim,
  'kgx.liquid-glass.v1': SHADER_IDS.liquidGlass,
  'kgx.progressive-blur.v1': SHADER_IDS.progressiveBlur,
};

/** Creates an application-scoped registry pre-populated with the built-in effects. */
export function createBuiltinEffectRegistry(
  options: Omit<EffectRegistryOptions, 'effects' | 'aliases'> = {},
): EffectRegistry {
  return new EffectRegistry({
    ...options,
    effects: BUILTIN_EFFECTS,
    aliases: BUILTIN_EFFECT_ALIASES,
  });
}
