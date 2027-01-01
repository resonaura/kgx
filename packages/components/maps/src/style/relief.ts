/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type {
  ColorReliefLayerSpecification,
  ExpressionSpecification,
  HillshadeLayerSpecification,
  LayerSpecification,
  SourceSpecification,
} from 'maplibre-gl';

/** Free Mapterhorn global land elevation tiles (Terrarium RGB, 512px, z0..12). */
export const HEIGHTS_SOURCE: SourceSpecification = {
  type: 'raster-dem',
  tiles: ['https://tiles.mapterhorn.com/{z}/{x}/{y}.webp'],
  encoding: 'terrarium',
  tileSize: 512,
  maxzoom: 12,
};

/** Free Open Waters Seascape global ocean bathymetry tiles (Terrarium RGB, 512px, z0..18). */
export const BATHYMETRY_SOURCE: SourceSpecification = {
  type: 'raster-dem',
  tiles: ['https://tiles.openwaters.io/seascape/{z}/{x}/{y}.webp'],
  encoding: 'terrarium',
  tileSize: 512,
  maxzoom: 14,
};

const LAND_EXAGGERATION_FLAT: ExpressionSpecification = [
  'interpolate',
  ['linear'],
  ['zoom'],
  3,
  0.28,
  9,
  0.44,
  13.5,
  0.38,
  16,
  0.16,
];

const LAND_EXAGGERATION_TERRAIN: ExpressionSpecification = [
  'interpolate',
  ['linear'],
  ['zoom'],
  3,
  0.38,
  9,
  0.58,
  13.5,
  0.5,
  16,
  0.24,
];

/**
 * Depth color ramps over Seascape DEM (`+2m` = land, `(0, +2m)` = intertidal, `< 0m` = ocean depth).
 * Everything `>= -0.8m` stays fully transparent so inland lakes and land edges never bleed; deeper
 * waters transition seamlessly out of each theme's vector `water` fill (`#15294a` / `#a6d8ff`).
 */
const BATHYMETRY_COLOR_DARK: ExpressionSpecification = [
  'interpolate',
  ['linear'],
  ['elevation'],
  -10000,
  'rgba(3, 8, 22, 1)',
  -4500,
  'rgba(5, 12, 32, 1)',
  -1800,
  'rgba(8, 17, 42, 0.99)',
  -500,
  'rgba(10, 22, 52, 0.98)',
  -150,
  'rgba(12, 27, 60, 0.96)',
  -60,
  'rgba(16, 35, 72, 0.9)',
  -22,
  'rgba(21, 44, 84, 0.72)',
  -7,
  'rgba(25, 51, 94, 0.38)',
  -0.8,
  'rgba(21, 41, 74, 0)',
  0,
  'rgba(21, 41, 74, 0)',
];

const BATHYMETRY_COLOR_LIGHT: ExpressionSpecification = [
  'interpolate',
  ['linear'],
  ['elevation'],
  -10000,
  'rgba(43, 108, 184, 1)',
  -4500,
  'rgba(58, 128, 202, 1)',
  -1800,
  'rgba(76, 147, 216, 0.99)',
  -500,
  'rgba(98, 166, 228, 0.97)',
  -150,
  'rgba(118, 182, 237, 0.94)',
  -60,
  'rgba(136, 196, 245, 0.88)',
  -22,
  'rgba(154, 209, 252, 0.72)',
  -7,
  'rgba(174, 222, 255, 0.36)',
  -0.8,
  'rgba(166, 216, 255, 0)',
  0,
  'rgba(166, 216, 255, 0)',
];

const BATHYMETRY_OPACITY_DARK: ExpressionSpecification = [
  'interpolate',
  ['linear'],
  ['zoom'],
  2,
  0.96,
  13,
  0.9,
  15.5,
  0.68,
];

const BATHYMETRY_OPACITY_LIGHT: ExpressionSpecification = [
  'interpolate',
  ['linear'],
  ['zoom'],
  2,
  0.92,
  13,
  0.84,
  15.5,
  0.58,
];

const BATHYMETRY_HILLS_EXAGGERATION_DARK: ExpressionSpecification = [
  'interpolate',
  ['linear'],
  ['zoom'],
  2,
  0.45,
  6,
  0.36,
  9.5,
  0.2,
  11.5,
  0,
];

const BATHYMETRY_HILLS_EXAGGERATION_LIGHT: ExpressionSpecification = [
  'interpolate',
  ['linear'],
  ['zoom'],
  2,
  0.42,
  6,
  0.32,
  9.5,
  0.18,
  11.5,
  0,
];

/** Hypsometric land elevation color ramp for rich, natural globe colors (transparent at <= 0m so oceans stay clean). */
const LAND_BIOME_DARK: ExpressionSpecification = [
  'interpolate',
  ['linear'],
  ['elevation'],
  0,
  'rgba(24, 52, 48, 0)',
  1,
  'rgba(28, 60, 52, 0.9)',
  180,
  'rgba(26, 58, 48, 0.92)',
  650,
  'rgba(38, 62, 52, 0.9)',
  1400,
  'rgba(52, 64, 62, 0.88)',
  2600,
  'rgba(66, 74, 80, 0.86)',
  4200,
  'rgba(92, 104, 118, 0.88)',
];

const LAND_BIOME_LIGHT: ExpressionSpecification = [
  'interpolate',
  ['linear'],
  ['elevation'],
  0,
  'rgba(214, 232, 200, 0)',
  1,
  'rgba(212, 230, 198, 0.9)',
  180,
  'rgba(198, 222, 184, 0.9)',
  650,
  'rgba(218, 222, 192, 0.88)',
  1400,
  'rgba(224, 214, 192, 0.86)',
  2600,
  'rgba(216, 212, 204, 0.86)',
  4200,
  'rgba(242, 246, 250, 0.92)',
];

const LAND_BIOME_OPACITY: ExpressionSpecification = [
  'interpolate',
  ['linear'],
  ['zoom'],
  0,
  0.86,
  5.5,
  0.76,
  8.5,
  0.22,
  10.5,
  0,
];

/** Macro terrestrial biome & elevation coloring so the globe retains vibrant colors matching zoomed views. */
export function landBiomeRelief(dark: boolean): ColorReliefLayerSpecification {
  return {
    id: 'land-biome',
    type: 'color-relief',
    source: 'heights',
    maxzoom: 11,
    paint: {
      'color-relief-color': dark ? LAND_BIOME_DARK : LAND_BIOME_LIGHT,
      'color-relief-opacity': LAND_BIOME_OPACITY,
      resampling: 'linear',
    },
  };
}

/** Subtle Igor-method shaded relief for land slopes (zero tint on flat plains). */
export function landHillshade(dark: boolean, relief: boolean): HillshadeLayerSpecification {
  return {
    id: 'hills',
    type: 'hillshade',
    source: 'heights',
    maxzoom: 16,
    paint: {
      'hillshade-method': 'igor',
      'hillshade-illumination-direction': 315,
      'hillshade-illumination-anchor': 'map',
      resampling: 'linear',
      'hillshade-exaggeration': relief ? LAND_EXAGGERATION_TERRAIN : LAND_EXAGGERATION_FLAT,
      'hillshade-shadow-color': dark
        ? relief
          ? 'rgba(3, 6, 14, 0.68)'
          : 'rgba(3, 6, 14, 0.52)'
        : relief
          ? 'rgba(60, 70, 58, 0.4)'
          : 'rgba(68, 78, 66, 0.28)',
      'hillshade-highlight-color': dark
        ? relief
          ? 'rgba(124, 156, 190, 0.34)'
          : 'rgba(116, 146, 178, 0.26)'
        : relief
          ? 'rgba(255, 255, 255, 0.62)'
          : 'rgba(255, 255, 255, 0.48)',
    },
  };
}

/** Ocean depth tinting plus macro-scale seafloor relief (fades out before coastline zoom). */
export function bathymetryLayers(dark: boolean): readonly LayerSpecification[] {
  const depth: ColorReliefLayerSpecification = {
    id: 'bathymetry-depth',
    type: 'color-relief',
    source: 'bathymetry',
    maxzoom: 16,
    paint: {
      'color-relief-color': dark ? BATHYMETRY_COLOR_DARK : BATHYMETRY_COLOR_LIGHT,
      'color-relief-opacity': dark ? BATHYMETRY_OPACITY_DARK : BATHYMETRY_OPACITY_LIGHT,
      resampling: 'linear',
    },
  };
  const seafloor: HillshadeLayerSpecification = {
    id: 'bathymetry-hills',
    type: 'hillshade',
    source: 'bathymetry',
    maxzoom: 12,
    paint: {
      'hillshade-method': 'igor',
      'hillshade-illumination-direction': 315,
      'hillshade-illumination-anchor': 'map',
      resampling: 'linear',
      'hillshade-exaggeration': dark
        ? BATHYMETRY_HILLS_EXAGGERATION_DARK
        : BATHYMETRY_HILLS_EXAGGERATION_LIGHT,
      'hillshade-shadow-color': dark ? 'rgba(2, 6, 20, 0.55)' : 'rgba(34, 86, 152, 0.28)',
      'hillshade-highlight-color': dark ? 'rgba(72, 124, 210, 0.24)' : 'rgba(235, 248, 255, 0.38)',
    },
  };
  return [depth, seafloor];
}
