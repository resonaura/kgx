/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { Feature as AnyFeature, FeatureCollection, Geometry } from 'geojson';
import type { LayerSpecification, SourceSpecification } from 'maplibre-gl';
import type { MapLook } from './compose.js';

export type LngLat = readonly [longitude: number, latitude: number];

/** A mark that stands on the map. */
export interface MapPin {
  readonly id: string;
  readonly at: LngLat;
  /** The picture, by the name that `MapPictures` draws it for. */
  readonly picture: string;
  readonly label?: string;
  /** Where the picture touches the place. */
  readonly anchor?: 'center' | 'bottom';
  /** Of pins that lie on each other the higher one is seen. */
  readonly rank?: number;
}
/** A way over the ground. Those that are not chosen are fainter. */
export interface MapLine {
  readonly id: string;
  readonly points: readonly LngLat[];
  readonly chosen: boolean;
  /** Goes on foot, which is drawn as dots. */
  readonly dotted?: boolean;
}
/** A round spot that is so many metres wide in truth, such as how sure a place is. */
export interface MapSpot {
  readonly id: string;
  readonly at: LngLat;
  readonly radius: number;
  readonly color?: string;
}
export interface MapOverlay {
  readonly pins: readonly MapPin[];
  readonly lines: readonly MapLine[];
  readonly spots: readonly MapSpot[];
}
export const NO_OVERLAY: MapOverlay = { pins: [], lines: [], spots: [] };

type Feature = AnyFeature<Geometry, Record<string, string | number | boolean>>;
type Features = FeatureCollection<Geometry>;
const collection = (features: Feature[]): Features => ({ type: 'FeatureCollection', features });

const EARTH = 6_371_008.8;
/** The edge of a circle on the ground. */
function ring([longitude, latitude]: LngLat, metres: number): [number, number][] {
  const [lat, lng, way] = [(latitude * Math.PI) / 180, (longitude * Math.PI) / 180, metres / EARTH];
  return Array.from({ length: 73 }, (_, step) => {
    const turn = (step / 72) * 2 * Math.PI;
    const y = Math.asin(
      Math.sin(lat) * Math.cos(way) + Math.cos(lat) * Math.sin(way) * Math.cos(turn),
    );
    const x =
      lng +
      Math.atan2(
        Math.sin(turn) * Math.sin(way) * Math.cos(lat),
        Math.cos(way) - Math.sin(lat) * Math.sin(y),
      );
    return [(x * 180) / Math.PI, (y * 180) / Math.PI];
  });
}

const BLUE = '#1f7cf6';

/** What the sources of an overlay hold, by their names. */
export function overlayData(overlay: MapOverlay): Readonly<Record<string, Features>> {
  return {
    'overlay-spots': collection(
      overlay.spots.map(({ id, at, radius, color }) => ({
        type: 'Feature',
        geometry: { type: 'Polygon', coordinates: [ring(at, radius)] },
        properties: { id, color: color ?? BLUE },
      })),
    ),
    'overlay-lines': collection(
      overlay.lines
        .filter(({ points }) => points.length > 1)
        .map(({ id, points, chosen, dotted }) => ({
          type: 'Feature',
          geometry: { type: 'LineString', coordinates: points.map(([x, y]) => [x, y]) },
          properties: { id, chosen, dotted: dotted === true },
        })),
    ),
    'overlay-pins': collection(
      overlay.pins.map(({ id, at, picture, label, anchor, rank }) => ({
        type: 'Feature',
        geometry: { type: 'Point', coordinates: [at[0], at[1]] },
        properties: {
          id,
          picture,
          label: label ?? '',
          anchor: anchor ?? 'bottom',
          rank: rank ?? 0,
        },
      })),
    ),
  };
}

export const overlaySources = (overlay: MapOverlay): Record<string, SourceSpecification> =>
  Object.fromEntries(
    Object.entries(overlayData(overlay)).map(([name, data]) => [name, { type: 'geojson', data }]),
  );

export function overlayLayers(
  _overlay: MapOverlay,
  look: MapLook,
): { readonly ground: LayerSpecification[]; readonly marks: LayerSpecification[] } {
  const night = look.dark || look.ground === 'satellite';
  const width = (
    scale: number,
  ): ['interpolate', ['exponential', number], ['zoom'], ...number[]] => [
    'interpolate',
    ['exponential', 1.4],
    ['zoom'],
    5,
    3 * scale,
    12,
    5.5 * scale,
    16,
    9 * scale,
    20,
    18 * scale,
  ];
  const line = (
    id: string,
    chosen: boolean,
    color: string,
    scale: number,
    dotted: boolean,
  ): LayerSpecification => ({
    id,
    type: 'line',
    source: 'overlay-lines',
    filter: ['all', ['==', ['get', 'chosen'], chosen], ['==', ['get', 'dotted'], dotted]],
    layout: { 'line-cap': 'round', 'line-join': 'round' },
    paint: {
      'line-color': color,
      'line-width': width(scale),
      ...(dotted ? { 'line-dasharray': [0.01, 1.7] } : {}),
    },
  });
  const [chosen, edge] = night ? ['#4a9dff', '#0c3f86'] : [BLUE, '#0f55b8'];
  const [other, otherEdge] = night ? ['#4d6489', '#24344f'] : ['#a9cbf5', '#7ea9de'];
  return {
    ground: [
      {
        id: 'overlay-spots',
        type: 'fill',
        source: 'overlay-spots',
        paint: { 'fill-color': ['get', 'color'], 'fill-opacity': night ? 0.2 : 0.14 },
      },
      {
        id: 'overlay-spots-edge',
        type: 'line',
        source: 'overlay-spots',
        paint: { 'line-color': ['get', 'color'], 'line-opacity': 0.5, 'line-width': 1 },
      },
      line('overlay-other-edge', false, otherEdge, 1.35, false),
      line('overlay-other', false, other, 1, false),
      line('overlay-other-dots', false, other, 0.9, true),
      line('overlay-way-edge', true, edge, 1.35, false),
      line('overlay-way', true, chosen, 1, false),
      line('overlay-way-dots', true, chosen, 1, true),
    ],
    marks: [
      {
        id: 'overlay-pins',
        type: 'symbol',
        source: 'overlay-pins',
        layout: {
          'icon-image': ['get', 'picture'],
          'icon-anchor': ['match', ['get', 'anchor'], 'center', 'center', 'bottom'],
          'icon-allow-overlap': true,
          'icon-ignore-placement': false,
          'symbol-sort-key': ['get', 'rank'],
          'text-field': ['get', 'label'],
          'text-font': ['kgx map bold', ...look.fonts],
          'text-size': 12,
          'text-anchor': 'top',
          'text-offset': [0, 0.5],
          'text-optional': true,
        },
        paint: {
          'text-color': night ? '#ffffff' : '#25262b',
          'text-halo-color': night ? '#12151c' : '#ffffff',
          'text-halo-width': 1.5,
        },
      },
    ],
  };
}
