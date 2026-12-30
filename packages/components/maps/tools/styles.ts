/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

/**
 * Makes `styles/apple-light.json` and `styles/apple-dark.json` of the Liberty style of OpenFreeMap:
 * its sources and what is drawn when stay, and all that is seen is painted anew.
 * Run it with `pnpm styles` after a change of the palettes.
 */
import { readFile, writeFile } from 'node:fs/promises';
import type { LayerSpecification, StyleSpecification } from 'maplibre-gl';
import { KIND_INK, KIND_WORDS } from '../src/places/kinds.ts';
import { DARK, LIGHT, type MapColors } from './palettes.ts';

type Fields = Record<string, unknown>;
interface Layer {
  id: string;
  type: string;
  source?: string;
  'source-layer'?: string;
  minzoom?: number;
  maxzoom?: number;
  filter?: unknown;
  layout?: Fields;
  paint?: Fields;
}
interface Base {
  readonly layers: readonly Layer[];
  readonly sources: Fields;
}

/** A value that grows with the zoom. */
const by = (...stops: readonly number[]): unknown => [
  'interpolate',
  ['exponential', 1.5],
  ['zoom'],
  ...stops,
];
const fade = (from: number, to: number, most = 1): unknown => [
  'interpolate',
  ['linear'],
  ['zoom'],
  from,
  0,
  to,
  most,
];
const line = (color: string, width: unknown, rest: Fields = {}): Fields => ({
  'line-color': color,
  'line-width': width,
  ...rest,
});

/** Noise at a glance, or drawn with pictures that this map has not. */
const LEFT_OUT =
  /hatching|road_area_pattern|natural_earth|one_way|shield|^poi_|^airport$|park_outline|boundary_disputed/;

/** Widths of a road and of the edge around it. */
const WIDTHS: readonly (readonly [RegExp, unknown, unknown])[] = [
  [
    /motorway_link|(^|_)link/,
    by(12, 1, 14, 3, 16, 7, 18, 14, 20, 28),
    by(12, 2, 14, 4.4, 16, 9, 18, 17, 20, 32),
  ],
  [
    /motorway/,
    by(5, 0.7, 8, 1.6, 12, 4, 14, 7, 16, 13, 18, 26, 20, 52),
    by(5, 1.2, 8, 2.4, 12, 5.4, 14, 9, 16, 16, 18, 30, 20, 58),
  ],
  [
    /trunk_primary/,
    by(7, 0.5, 10, 1.3, 12, 3, 14, 6, 16, 12, 18, 24, 20, 48),
    by(9, 1.2, 12, 4, 14, 7.6, 16, 14.4, 18, 27, 20, 53),
  ],
  [
    /secondary_tertiary/,
    by(9, 0.4, 12, 1.7, 14, 4.4, 16, 10, 18, 21, 20, 42),
    by(11, 1, 12, 2.4, 14, 5.8, 16, 12, 18, 24, 20, 46),
  ],
  [
    /minor|street/,
    by(12, 0.4, 14, 2.2, 16, 7, 18, 17, 20, 34),
    by(13, 0.8, 14, 3.2, 16, 8.8, 18, 20, 20, 38),
  ],
  [/service_track/, by(14, 0.5, 16, 3, 18, 9, 20, 20), by(15, 1.4, 16, 4.4, 18, 11, 20, 23)],
];

function roadPaint(id: string, c: MapColors): Fields {
  const edge = id.includes('casing');
  const tunnel = id.startsWith('tunnel');
  const found = WIDTHS.find(([names]) => names.test(id));
  const width = found?.[edge ? 2 : 1] ?? by(14, 1, 20, 12);
  const color = /motorway/.test(id)
    ? [c.motorway, c.motorwayEdge]
    : /trunk|primary|secondary|_link/.test(id)
      ? [c.major, c.majorEdge]
      : [c.road, c.roadEdge];
  const start = /minor|street/.test(id) ? 12.5 : /service/.test(id) ? 14 : undefined;
  return line(color[edge ? 1 : 0] ?? c.road, width, {
    ...(tunnel ? { 'line-opacity': edge ? 0.5 : 0.45 } : {}),
    ...(tunnel && edge ? { 'line-dasharray': [2, 1.5] } : {}),
    ...(!tunnel && start ? { 'line-opacity': fade(start, start + 0.8) } : {}),
  });
}

const AREAS: Readonly<Record<string, keyof MapColors>> = {
  park: 'park',
  landuse_residential: 'town',
  landcover_wood: 'wood',
  landcover_grass: 'park',
  landcover_ice: 'ice',
  landcover_wetland: 'park',
  landcover_sand: 'sand',
  landuse_pitch: 'park',
  landuse_track: 'park',
  landuse_cemetery: 'park',
  landuse_hospital: 'health',
  landuse_school: 'campus',
  aeroway_fill: 'airport',
  water: 'water',
};

/** Fonts by what they are for: the map draws letters with those of the system. */
const REGULAR = ['kgx map medium'];
const BOLD = ['kgx map bold'];
const ITALIC = ['kgx map medium italic'];
const NAME = ['get', 'name'];

/** How names of places are set: size by zoom, and whether they are heavy. */
const PLACES: Readonly<Record<string, readonly [unknown, boolean, boolean]>> = {
  label_other: [by(8, 9.5, 12, 11, 16, 15), false, true],
  label_village: [by(8, 9.5, 12, 12.5, 16, 19), false, false],
  label_town: [by(6, 10, 10, 13, 14, 19), true, false],
  label_state: [by(4, 9.5, 8, 14), false, true],
  label_city: [by(3, 10.5, 6, 13.5, 10, 20, 14, 27), true, false],
  label_city_capital: [by(3, 12, 6, 15, 10, 22, 14, 29), true, false],
  label_country_3: [by(2, 9.5, 6, 15), true, false],
  label_country_2: [by(1, 10, 6, 18), true, false],
  label_country_1: [by(0, 10.5, 5, 21), true, false],
};

function labelOf(layer: Layer, c: MapColors): Layer {
  const { id } = layer;
  const halo = { 'text-halo-color': c.halo, 'text-halo-width': 1.4, 'text-halo-blur': 0.4 };
  const place = PLACES[id];
  if (place) {
    const [size, heavy, soft] = place;
    const spread = id === 'label_state' || id === 'label_other';
    return {
      ...layer,
      layout: {
        'text-field': NAME,
        'text-font': heavy ? BOLD : REGULAR,
        'text-size': size,
        'text-max-width': 7,
        'text-padding': 6,
        ...(spread ? { 'text-letter-spacing': 0.08 } : {}),
        ...(id.startsWith('label_country') ? { 'text-letter-spacing': 0.03 } : {}),
        ...(layer.layout?.['symbol-sort-key']
          ? { 'symbol-sort-key': layer.layout['symbol-sort-key'] }
          : { 'symbol-sort-key': ['get', 'rank'] }),
      },
      paint: { 'text-color': soft ? c.textSoft : c.text, ...halo },
    };
  }
  if (id.startsWith('water'))
    return {
      ...layer,
      layout: {
        ...layer.layout,
        'text-field': NAME,
        'text-font': ITALIC,
        'text-size': id.endsWith('point_label')
          ? by(2, 11, 8, 13, 14, 10.5, 18, 13)
          : by(8, 10.5, 16, 14),
        'text-letter-spacing': 0.06,
      },
      paint: { 'text-color': c.textWater, 'text-halo-width': 0 },
    };
  // What is left is the names of streets, along them.
  return {
    ...layer,
    layout: {
      ...layer.layout,
      'text-field': NAME,
      'text-font': REGULAR,
      'text-size': id.endsWith('major') ? by(13, 11, 16, 13, 19, 17) : by(15, 10.5, 19, 15),
      'symbol-spacing': 420,
    },
    paint: { 'text-color': c.textRoad, ...halo },
  };
}

function layerOf(layer: Layer, c: MapColors): Layer {
  const { id, type } = layer;
  if (id === 'background') return { ...layer, paint: { 'background-color': c.land } };
  if (type === 'symbol') return labelOf(layer, c);
  if (id === 'building')
    return {
      id,
      type,
      source: layer.source,
      'source-layer': layer['source-layer'],
      minzoom: 13.5,
      paint: {
        'fill-color': c.building,
        'fill-outline-color': c.buildingEdge,
        'fill-opacity': fade(13.5, 15),
      },
    };
  if (id === 'building-3d') {
    const grown = (height: unknown): unknown => [
      'interpolate',
      ['linear'],
      ['zoom'],
      15,
      0,
      15.8,
      height,
    ];
    return {
      ...layer,
      minzoom: 15,
      layout: {},
      paint: {
        'fill-extrusion-color': [
          'interpolate',
          ['linear'],
          ['get', 'render_height'],
          0,
          c.building,
          120,
          c.buildingTall,
        ],
        'fill-extrusion-height': grown(['get', 'render_height']),
        'fill-extrusion-base': grown(['coalesce', ['get', 'render_min_height'], 0]),
        'fill-extrusion-opacity': fade(15, 15.8, 0.82),
        'fill-extrusion-vertical-gradient': true,
      },
    };
  }
  const area = AREAS[id];
  if (area && type === 'fill') {
    const soft = /wood|grass|park|wetland/.test(id);
    return {
      ...layer,
      layout: {},
      paint: {
        'fill-color': c[area],
        'fill-antialias': id === 'water',
        ...(soft ? { 'fill-opacity': ['interpolate', ['linear'], ['zoom'], 4, 0.55, 9, 1] } : {}),
      },
    };
  }
  if (id.startsWith('waterway'))
    return { ...layer, paint: line(c.water, by(8, 0.6, 12, 1.6, 16, 6, 20, 22)) };
  if (id.startsWith('aeroway'))
    return {
      ...layer,
      paint: line(
        c.road,
        id.endsWith('runway') ? by(11, 2, 14, 12, 18, 90) : by(11, 0.6, 14, 3, 18, 28),
      ),
    };
  if (id.startsWith('boundary'))
    return {
      ...layer,
      paint: line(
        id === 'boundary_2' ? c.border : c.borderSoft,
        id === 'boundary_2' ? by(1, 0.6, 5, 1.2, 12, 2.4) : by(4, 0.5, 12, 1.4),
        id === 'boundary_2' ? {} : { 'line-dasharray': [3, 2] },
      ),
    };
  if (id.includes('rail')) return { ...layer, paint: line(c.rail, by(13, 0.5, 16, 1.8, 20, 5)) };
  if (/path_pedestrian/.test(id))
    return {
      ...layer,
      paint: line(c.path, by(14, 0.6, 16, 1.6, 20, 7), {
        'line-dasharray': [2, 1],
        'line-opacity': fade(14.4, 15.4),
      }),
    };
  return {
    ...layer,
    layout: { 'line-cap': id.includes('casing') ? 'butt' : 'round', 'line-join': 'round' },
    paint: roadPaint(id, c),
  };
}

/** The colour of the name of a place, by its kind. */
const nameInk = (dark: boolean): unknown => [
  'match',
  ['get', 'class'],
  ...KIND_WORDS.flatMap(([word, kind]) => [word, KIND_INK[kind][dark ? 'dark' : 'light']]),
  KIND_INK.place[dark ? 'dark' : 'light'],
];

function pois(c: MapColors): readonly Layer[] {
  const isNamed = ['has', 'name'];
  const common = {
    type: 'symbol',
    source: 'openmaptiles',
    'source-layer': 'poi',
  } as const;
  /** A stop of a bus is of use only to those who stand near it. */
  const isStop = ['in', ['get', 'subclass'], ['literal', STOPS]];
  const rank = (least: number, most: number): unknown => [
    'all',
    isNamed,
    ['!', isStop],
    ['>=', ['get', 'rank'], least],
    ['<', ['get', 'rank'], most],
    ['!', ['in', ['get', 'class'], ['literal', QUIET]]],
  ];
  const paint = {
    'text-halo-color': c.halo,
    'text-halo-width': 1.3,
    'text-halo-blur': 0.3,
    'text-color': nameInk(c === DARK),
  };
  const layout = {
    'icon-image': ['concat', 'poi:', ['get', 'class'], ':', ['get', 'subclass']],
    'text-field': NAME,
    'text-font': BOLD,
    'text-size': by(14, 10.5, 18, 12.5),
    'text-variable-anchor': ['left', 'right', 'top', 'bottom'],
    'text-radial-offset': 0.95,
    'text-justify': 'auto',
    'text-max-width': 8,
    'text-optional': true,
    'text-padding': 4,
    'symbol-sort-key': ['get', 'rank'],
  };
  return [
    { id: 'poi_far', minzoom: 14, filter: rank(0, 7), layout, paint, ...common },
    { id: 'poi_near', minzoom: 15.4, filter: rank(7, 20), layout, paint, ...common },
    { id: 'poi_close', minzoom: 16.6, filter: rank(20, 1e6), layout, paint, ...common },
    {
      id: 'poi_stop',
      minzoom: 16.8,
      filter: ['all', isNamed, isStop],
      layout: { ...layout, 'icon-size': 0.72, 'text-size': 10.5 },
      paint,
      ...common,
    },
    {
      id: 'airport',
      type: 'symbol',
      source: 'openmaptiles',
      'source-layer': 'aerodrome_label',
      minzoom: 9,
      filter: ['has', 'iata'],
      layout: { ...layout, 'icon-image': 'poi:airport:' },
      paint,
    },
  ];
}
/** Of use to those who mend streets, not to those who look for a place. */
const STOPS = ['bus_stop', 'tram_stop', 'platform', 'stop_position'];
const QUIET = ['gate', 'bollard', 'waste_basket', 'recycling', 'toilets', 'bicycle_parking'];

const shield = (c: MapColors): Layer => ({
  id: 'shield',
  type: 'symbol',
  source: 'openmaptiles',
  'source-layer': 'transportation_name',
  minzoom: 8,
  filter: ['all', ['has', 'ref'], ['<=', ['get', 'ref_length'], 6]],
  layout: {
    'icon-image': 'shield',
    'icon-text-fit': 'both',
    'icon-text-fit-padding': [2, 4, 2, 4],
    'text-field': ['get', 'ref'],
    'text-font': BOLD,
    'text-size': 9.5,
    'text-rotation-alignment': 'viewport',
    'icon-rotation-alignment': 'viewport',
    'symbol-placement': ['step', ['zoom'], 'point', 11, 'line'],
    'symbol-spacing': 480,
    'text-padding': 24,
  },
  paint: { 'text-color': c.textRoad },
});

function styleOf(base: Base, name: string, c: MapColors): StyleSpecification {
  const layers = base.layers
    .filter(({ id }) => !LEFT_OUT.test(id))
    .map((layer) => layerOf(layer, c));
  const first = layers.findIndex(({ id }) => id.startsWith('label_'));
  const all = [...layers.slice(0, first), shield(c), ...pois(c), ...layers.slice(first)];
  return {
    version: 8,
    name,
    sources: {
      openmaptiles: { type: 'vector', url: 'https://tiles.openfreemap.org/planet' },
    },
    // The kinds of layers and their paints are checked where the map reads them, and by a test.
    layers: all.map((layer): LayerSpecification => JSON.parse(JSON.stringify(layer))),
  };
}

const here = (path: string): URL => new URL(path, import.meta.url);
const base: Base = JSON.parse(await readFile(here('./liberty.json'), 'utf8'));
for (const [name, colors] of [
  ['apple-light', LIGHT],
  ['apple-dark', DARK],
] as const)
  await writeFile(
    here(`../styles/${name}.json`),
    `${JSON.stringify(styleOf(base, name, colors), null, 1)}\n`,
  );
