/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { LayerSpecification, SourceSpecification, StyleSpecification } from 'maplibre-gl';
import darkStyle from '../../styles/apple-dark.json' with { type: 'json' };
import lightStyle from '../../styles/apple-light.json' with { type: 'json' };
import { overlayLayers, overlaySources, type MapOverlay } from './overlay.js';
import {
  BATHYMETRY_SOURCE,
  HEIGHTS_SOURCE,
  bathymetryLayers,
  landBiomeRelief,
  landHillshade,
} from './relief.js';
import { skyOf } from './sky.js';

/** What the ground looks like: drawn, or as it is seen from above with roads and names on it. */
export type MapGround = 'standard' | 'satellite';
/** Flat; with houses that stand up; or with the mountains too. */
export type MapDepth = '2d' | '3d' | 'terrain';

export interface MapLook {
  readonly monochrome?: boolean;
  readonly ground: MapGround;
  readonly depth: MapDepth;
  readonly dark: boolean;
  /** Families of letters, the first that is there is taken. */
  readonly fonts: readonly string[];
  /** The language of names as the tiles tell it, such as `uk` or `zh-Hant`. */
  readonly language: string;
  /** Signs of places. Without them the map is quiet, as a ground for something else. */
  readonly places: boolean;
}

// Only transform literal paint colours. Leave numbers, labels and style expressions intact.
function grayscale<T>(value: T): T {
  if (typeof value === 'string' && /^#[0-9a-f]{6}([0-9a-f]{2})?$/i.test(value)) {
    const n = parseInt(value.slice(1, 7), 16);
    const gray = Math.round((n >> 16) * 0.2126 + ((n >> 8) & 255) * 0.7152 + (n & 255) * 0.0722);
    return ('#' + gray.toString(16).padStart(2, '0').repeat(3) + value.slice(7)) as T;
  }
  if (Array.isArray(value)) return value.map(grayscale) as T;
  if (value && typeof value === 'object')
    return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, grayscale(v)])) as T;
  return value;
}

const IMAGERY: SourceSpecification = {
  type: 'raster',
  tiles: [
    'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
  ],
  tileSize: 256,
  maxzoom: 19,
};

/** What is kept over the pictures from above. */
const OVER_IMAGERY = /^(road|bridge)_(?!.*(casing|path|rail))|^(highway|boundary|water_name|label)/;
const IMAGERY_INK = { text: '#ffffff', halo: 'rgba(12, 16, 24, 0.72)' } as const;

const isDrawn = (value: unknown): value is StyleSpecification =>
  typeof value === 'object' && value !== null && 'version' in value && 'layers' in value;

function drawn(dark: boolean): StyleSpecification {
  const style: unknown = dark ? darkStyle : lightStyle;
  if (!isDrawn(style)) throw new Error('A style of the map is broken.');
  return style;
}

/** The name in the language of the person, or else that of the place itself. */
const nameIn = (language: string): unknown => {
  const plain = language.split('-')[0] ?? language;
  const keys = [...new Set([language, plain])].map((tag) => ['get', `name:${tag}`]);
  return ['coalesce', ...keys, ['get', 'name']];
};

const isName = (field: unknown): boolean =>
  Array.isArray(field) && field[0] === 'get' && field[1] === 'name';

function worded(layer: LayerSpecification, look: MapLook): LayerSpecification {
  if (layer.id === 'shield' && layer.type === 'symbol') {
    const { layout = {}, paint = {} } = layer;
    return {
      ...layer,
      minzoom: 7,
      filter: [
        'all',
        ['any', ['has', 'route_1_ref'], ['has', 'ref']],
        ['<=', ['length', ['coalesce', ['get', 'route_1_ref'], ['get', 'ref'], '']], 8],
      ],
      layout: {
        ...layout,
        'icon-image': [
          'concat',
          'shield|',
          ['coalesce', ['get', 'route_1_network'], ['get', 'network'], ''],
          '|',
          ['coalesce', ['get', 'class'], ''],
          '|',
          ['coalesce', ['get', 'route_1_ref'], ['get', 'ref'], ''],
        ],
        'icon-text-fit': 'none',
        'text-field': '',
        'icon-padding': 10,
      },
      paint,
    } as LayerSpecification;
  }
  if (layer.id === 'landcover_wood' || layer.id === 'landcover_grass') {
    if (layer.type === 'fill') {
      return {
        ...layer,
        paint: {
          ...layer.paint,
          'fill-opacity': ['interpolate', ['linear'], ['zoom'], 2, 0.85, 8, 1],
        },
      };
    }
  }
  if (layer.type !== 'symbol') return layer;
  const { layout = {} } = layer;
  const font: unknown = layout['text-font'];
  return {
    ...layer,
    layout: {
      ...layout,
      ...(isName(layout['text-field'])
        ? { 'text-field': JSON.parse(JSON.stringify(nameIn(look.language))) }
        : {}),
      // The first name only tells the weight; the letters come of the families behind it.
      ...(Array.isArray(font) ? { 'text-font': [String(font[0]), ...look.fonts] } : {}),
    },
  };
}

function overImagery(layer: LayerSpecification): LayerSpecification | undefined {
  if (!OVER_IMAGERY.test(layer.id) && !/^(poi|shield|airport)/.test(layer.id)) return undefined;
  if (layer.type === 'line') return { ...layer, paint: { ...layer.paint, 'line-opacity': 0.42 } };
  if (layer.type !== 'symbol') return undefined;
  const named = /^(label|highway|water_name)/.test(layer.id);
  return {
    ...layer,
    paint: {
      ...layer.paint,
      ...(named ? { 'text-color': IMAGERY_INK.text } : {}),
      'text-halo-color': IMAGERY_INK.halo,
      'text-halo-width': 1.3,
    },
  };
}

/** Everything that is asked for as one style: the map only draws the difference to the last one. */
export function composeStyle(look: MapLook, overlay: MapOverlay): StyleSpecification {
  const satellite = look.ground === 'satellite';
  const base = drawn(look.dark || satellite);
  const isHigh = look.depth !== '2d';
  const relief = look.depth === 'terrain';
  let layers = base.layers
    .filter(({ id }) => look.places || !/^(poi|shield)/.test(id))
    .filter(({ id }) => isHigh || id !== 'building-3d')
    .map((layer) =>
      // Flat houses go on where those that stand would have taken over.
      layer.id === 'building' && isHigh ? { ...layer, maxzoom: 15.8 } : layer,
    )
    .map((layer) => worded(layer, look));
  if (satellite)
    layers = [
      { id: 'imagery', type: 'raster', source: 'imagery', paint: { 'raster-fade-duration': 180 } },
      ...layers.flatMap((layer) => overImagery(layer) ?? []),
    ];
  if (!satellite && !look.monochrome) {
    // Macro elevation biome tint sits directly above the base background for vivid globe colors.
    const bgIndex = layers.findIndex(({ id }) => id === 'background');
    if (bgIndex >= 0) layers.splice(bgIndex + 1, 0, landBiomeRelief(look.dark));
    // Land hillshade sits below waterways and water so rivers and lakes stay clean on top.
    const waterStart = layers.findIndex(({ id }) => id === 'waterway_tunnel' || id === 'water');
    if (waterStart >= 0) layers.splice(waterStart, 0, landHillshade(look.dark, relief));
    // Ocean depth & seafloor relief sit right over the water fill, beneath beaches, roads, and names.
    const waterIndex = layers.findIndex(({ id }) => id === 'water');
    if (waterIndex >= 0) layers.splice(waterIndex + 1, 0, ...bathymetryLayers(look.dark));
  }
  // What a person asked to see lies on the ground, below the names; its marks are above all.
  const { ground, marks } = overlayLayers(overlay, look);
  if (look.monochrome)
    layers = layers.map((layer) =>
      'paint' in layer && layer.paint
        ? ({ ...layer, paint: grayscale(layer.paint) } as LayerSpecification)
        : layer,
    );
  const names = layers.findIndex(({ type }) => type === 'symbol');
  return {
    version: 8,
    name: `${base.name ?? 'map'}${satellite ? '-hybrid' : ''}`,
    projection: { type: 'globe' },
    sky: look.monochrome ? grayscale(skyOf(look)) : skyOf(look),
    light: {
      anchor: 'viewport',
      color: '#ffffff',
      intensity: look.dark ? 0.3 : 0.24,
      // Behind the one who looks at the globe, so that the air shines all around it; to houses the
      // light comes from the side.
      position: [
        'interpolate',
        ['linear'],
        ['zoom'],
        6,
        ['literal', [1.2, 210, 4]],
        9,
        ['literal', [1.2, 210, 32]],
      ],
    },
    ...(relief ? { terrain: { source: 'heights', exaggeration: 1.25 } } : {}),
    sources: {
      ...base.sources,
      ...(satellite ? { imagery: IMAGERY } : {}),
      ...((!satellite && !look.monochrome) || relief ? { heights: HEIGHTS_SOURCE } : {}),
      ...(!satellite && !look.monochrome ? { bathymetry: BATHYMETRY_SOURCE } : {}),
      ...overlaySources(overlay),
    },
    layers: [...layers.slice(0, names), ...ground, ...layers.slice(names), ...marks],
  };
}
