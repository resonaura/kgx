/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { WallpaperRgb, WallpaperSolarKeyframe, WallpaperVariant } from './types.js';

const rgb = (r: number, g: number, b: number): WallpaperRgb => [r, g, b];

const kf = (
  phase: number,
  angle: number,
  s0: WallpaperRgb,
  s1: WallpaperRgb,
  s2: WallpaperRgb,
  tint: WallpaperRgb,
): WallpaperSolarKeyframe => ({
  phase,
  gradient: { angle, stops: [s0, s1, s2] },
  tint,
});

const DAWN_SOLAR: readonly WallpaperSolarKeyframe[] = [
  kf(0.0, 165, rgb(10, 16, 46), rgb(28, 24, 68), rgb(58, 36, 86), rgb(64, 52, 132)),
  kf(0.2, 155, rgb(38, 44, 96), rgb(134, 86, 148), rgb(234, 146, 128), rgb(136, 92, 168)),
  kf(0.28, 150, rgb(94, 146, 218), rgb(218, 178, 214), rgb(255, 196, 146), rgb(162, 122, 218)),
  kf(0.5, 160, rgb(114, 182, 240), rgb(186, 212, 244), rgb(244, 224, 214), rgb(130, 158, 232)),
  kf(0.72, 148, rgb(74, 108, 184), rgb(202, 134, 172), rgb(252, 162, 114), rgb(186, 112, 162)),
  kf(0.82, 155, rgb(18, 30, 78), rgb(96, 60, 136), rgb(214, 122, 100), rgb(112, 66, 178)),
];

const YUZU_SOLAR: readonly WallpaperSolarKeyframe[] = [
  kf(0.0, 165, rgb(18, 26, 20), rgb(34, 34, 16), rgb(14, 32, 24), rgb(86, 74, 28)),
  kf(0.24, 158, rgb(236, 186, 96), rgb(244, 166, 82), rgb(116, 164, 112), rgb(226, 166, 62)),
  kf(0.5, 160, rgb(250, 226, 120), rgb(246, 190, 90), rgb(150, 200, 130), rgb(240, 186, 60)),
  kf(0.74, 152, rgb(192, 126, 46), rgb(204, 114, 48), rgb(58, 92, 54), rgb(198, 124, 38)),
  kf(0.84, 160, rgb(92, 74, 14), rgb(120, 70, 20), rgb(22, 58, 36), rgb(156, 104, 20)),
];

const SOLSTICE_SOLAR: readonly WallpaperSolarKeyframe[] = [
  kf(0.0, 172, rgb(6, 12, 34), rgb(16, 42, 74), rgb(22, 84, 96), rgb(34, 114, 146)),
  kf(0.25, 156, rgb(48, 88, 164), rgb(156, 154, 210), rgb(246, 184, 170), rgb(116, 138, 214)),
  kf(0.5, 162, rgb(64, 142, 228), rgb(146, 206, 244), rgb(226, 242, 252), rgb(76, 158, 232)),
  kf(0.75, 145, rgb(46, 66, 138), rgb(176, 98, 144), rgb(248, 138, 108), rgb(178, 96, 142)),
  kf(0.86, 168, rgb(14, 22, 56), rgb(42, 48, 98), rgb(74, 62, 118), rgb(78, 86, 164)),
];

const DUNE_SOLAR: readonly WallpaperSolarKeyframe[] = [
  kf(0.0, 170, rgb(16, 18, 38), rgb(38, 30, 56), rgb(64, 42, 50), rgb(96, 72, 112)),
  kf(0.26, 154, rgb(132, 162, 204), rgb(226, 182, 152), rgb(238, 176, 118), rgb(214, 158, 112)),
  kf(0.5, 160, rgb(156, 202, 236), rgb(236, 216, 184), rgb(232, 186, 132), rgb(218, 172, 112)),
  kf(0.74, 146, rgb(78, 72, 128), rgb(198, 112, 86), rgb(234, 142, 82), rgb(204, 114, 76)),
  kf(0.84, 164, rgb(26, 24, 52), rgb(78, 46, 66), rgb(116, 62, 58), rgb(126, 72, 84)),
];

const SEA_SOLAR: readonly WallpaperSolarKeyframe[] = [
  kf(0.0, 180, rgb(6, 16, 36), rgb(10, 44, 72), rgb(14, 78, 96), rgb(16, 82, 126)),
  kf(0.25, 174, rgb(118, 188, 224), rgb(84, 166, 198), rgb(36, 106, 152), rgb(66, 154, 204)),
  kf(0.5, 180, rgb(168, 220, 240), rgb(96, 180, 210), rgb(40, 120, 170), rgb(52, 156, 214)),
  kf(0.75, 172, rgb(42, 86, 138), rgb(34, 114, 148), rgb(22, 82, 114), rgb(32, 116, 164)),
  kf(0.85, 180, rgb(8, 22, 46), rgb(14, 62, 96), rgb(20, 110, 130), rgb(14, 92, 148)),
];

export const DYNAMIC_VARIANTS: readonly WallpaperVariant[] = [
  {
    id: 'dawn',
    familyId: 'solar-desktop',
    name: 'Dawn',
    category: 'dynamic',
    kind: 'gradient',
    supportsDynamic: true,
    light: { angle: 155, stops: [rgb(122, 178, 232), rgb(214, 190, 226), rgb(255, 196, 160)] },
    dark: { angle: 155, stops: [rgb(18, 30, 78), rgb(96, 60, 136), rgb(214, 122, 100)] },
    solar: DAWN_SOLAR,
    tint: { light: rgb(150, 112, 226), dark: rgb(112, 66, 178) },
    origin: 'builtin',
  },
  {
    id: 'solstice',
    familyId: 'solar-desktop',
    name: 'Solstice',
    category: 'dynamic',
    kind: 'gradient',
    supportsDynamic: true,
    light: { angle: 162, stops: [rgb(64, 142, 228), rgb(146, 206, 244), rgb(226, 242, 252)] },
    dark: { angle: 168, stops: [rgb(14, 22, 56), rgb(42, 48, 98), rgb(74, 62, 118)] },
    solar: SOLSTICE_SOLAR,
    tint: { light: rgb(76, 158, 232), dark: rgb(68, 96, 168) },
    origin: 'builtin',
  },
  {
    id: 'dune',
    familyId: 'solar-desktop',
    name: 'Dune',
    category: 'dynamic',
    kind: 'gradient',
    supportsDynamic: true,
    light: { angle: 160, stops: [rgb(156, 202, 236), rgb(236, 216, 184), rgb(232, 186, 132)] },
    dark: { angle: 164, stops: [rgb(26, 24, 52), rgb(78, 46, 66), rgb(116, 62, 58)] },
    solar: DUNE_SOLAR,
    tint: { light: rgb(218, 172, 112), dark: rgb(142, 82, 78) },
    origin: 'builtin',
  },
  {
    id: 'yuzu',
    familyId: 'solar-desktop',
    name: 'Yuzu',
    category: 'dynamic',
    kind: 'gradient',
    supportsDynamic: true,
    light: { angle: 160, stops: [rgb(250, 226, 120), rgb(246, 190, 90), rgb(150, 200, 130)] },
    dark: { angle: 160, stops: [rgb(92, 74, 14), rgb(120, 70, 20), rgb(22, 58, 36)] },
    solar: YUZU_SOLAR,
    tint: { light: rgb(240, 186, 60), dark: rgb(156, 104, 20) },
    origin: 'builtin',
  },
  {
    id: 'sea',
    familyId: 'solar-desktop',
    name: 'Sea',
    category: 'dynamic',
    kind: 'gradient',
    supportsDynamic: true,
    light: { angle: 180, stops: [rgb(168, 220, 240), rgb(96, 180, 210), rgb(40, 120, 170)] },
    dark: { angle: 180, stops: [rgb(8, 22, 46), rgb(14, 62, 96), rgb(20, 110, 130)] },
    solar: SEA_SOLAR,
    tint: { light: rgb(52, 156, 214), dark: rgb(14, 92, 148) },
    origin: 'builtin',
  },
];

export const GRADIENT_VARIANTS: readonly WallpaperVariant[] = [
  {
    id: 'stone',
    familyId: 'studio-gradients',
    name: 'Stone',
    category: 'gradients',
    kind: 'gradient',
    supportsDynamic: true,
    light: { angle: 170, stops: [rgb(226, 228, 232), rgb(200, 204, 212), rgb(170, 176, 188)] },
    dark: { angle: 170, stops: [rgb(44, 46, 54), rgb(30, 32, 38), rgb(18, 19, 24)] },
    tint: { light: rgb(118, 128, 150), dark: rgb(60, 68, 88) },
    origin: 'builtin',
  },
  {
    id: 'aurora',
    familyId: 'studio-gradients',
    name: 'Aurora',
    category: 'gradients',
    kind: 'gradient',
    supportsDynamic: true,
    light: { angle: 142, stops: [rgb(138, 226, 212), rgb(134, 186, 244), rgb(198, 166, 242)] },
    dark: { angle: 142, stops: [rgb(14, 58, 68), rgb(26, 48, 96), rgb(62, 32, 98)] },
    tint: { light: rgb(98, 188, 212), dark: rgb(44, 108, 136) },
    origin: 'builtin',
  },
  {
    id: 'blush',
    familyId: 'studio-gradients',
    name: 'Blush',
    category: 'gradients',
    kind: 'gradient',
    supportsDynamic: true,
    light: { angle: 148, stops: [rgb(248, 206, 216), rgb(234, 178, 210), rgb(196, 172, 232)] },
    dark: { angle: 148, stops: [rgb(68, 28, 48), rgb(52, 24, 56), rgb(28, 20, 44)] },
    tint: { light: rgb(224, 148, 184), dark: rgb(132, 58, 98) },
    origin: 'builtin',
  },
];

const solid = (
  id: string,
  name: string,
  light: WallpaperRgb,
  dark: WallpaperRgb,
): WallpaperVariant => ({
  id: `solid-${id}`,
  familyId: 'colors',
  name,
  category: 'colors',
  kind: 'solid',
  swatch: light,
  supportsDynamic: false,
  light: { angle: 180, stops: [light] },
  dark: { angle: 180, stops: [dark] },
  tint: { light, dark },
  origin: 'builtin',
});

export const COLOR_VARIANTS: readonly WallpaperVariant[] = [
  solid('cobalt', 'Cobalt', rgb(74, 134, 214), rgb(24, 48, 88)),
  solid('indigo', 'Indigo', rgb(104, 106, 206), rgb(36, 36, 84)),
  solid('pine', 'Pine', rgb(86, 152, 118), rgb(22, 52, 38)),
  solid('sand', 'Sand', rgb(218, 204, 182), rgb(68, 58, 46)),
  solid('terracotta', 'Terracotta', rgb(206, 126, 98), rgb(84, 40, 28)),
  solid('plum', 'Plum', rgb(156, 104, 168), rgb(58, 32, 68)),
  solid('graphite', 'Graphite', rgb(146, 150, 160), rgb(34, 36, 42)),
  solid('midnight', 'Midnight', rgb(68, 82, 106), rgb(14, 16, 24)),
];
