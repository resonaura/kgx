/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { SymbolLayerSpecification } from 'maplibre-gl';
import { describe, expect, it } from 'vitest';
import { canadaDomesticStops, decodePolyline6, isCanadaPoint } from '../src/services/valhalla.js';
import { resolveShield } from '../src/stage/shields.js';
import { applyMapZoomAround } from '../src/stage/zoom.js';
import { composeStyle, type MapLook } from '../src/style/compose.js';
import { NO_OVERLAY } from '../src/style/overlay.js';

const LOOK: MapLook = {
  ground: 'standard',
  depth: '2d',
  dark: true,
  fonts: ['Inter'],
  language: 'en',
  places: true,
};

describe('worldwide vector highway shields', () => {
  it('resolves country-authentic shields across North America, Europe, Asia, and Oceania', () => {
    expect(resolveShield('CA:transcanada', 'motorway', '1')).toEqual({
      kind: 'ca-transcanada',
      label: '1',
    });
    expect(resolveShield('CA:BC', 'primary', '99')).toEqual({ kind: 'ca-bc', label: '99' });
    expect(resolveShield('CA:ON:primary', 'motorway', '401')).toEqual({
      kind: 'ca-on',
      label: '401',
    });
    expect(resolveShield('CA:QC:A', 'motorway', '20')).toEqual({
      kind: 'ca-qc-auto',
      label: '20',
    });
    expect(resolveShield('US:I', 'motorway', 'I 5')).toEqual({
      kind: 'us-interstate',
      label: '5',
    });
    expect(resolveShield('US:US', 'trunk', 'US 101')).toEqual({
      kind: 'us-highway',
      label: '101',
    });
    expect(resolveShield('e-road', 'motorway', 'E 40')).toEqual({
      kind: 'eu-eroad',
      label: 'E40',
    });
    expect(resolveShield('DE:autobahn', 'motorway', 'A 7')).toEqual({
      kind: 'de-autobahn',
      label: '7',
    });
    expect(resolveShield('DE:national', 'primary', 'B 2')).toEqual({
      kind: 'de-bundes',
      label: '2',
    });
    expect(resolveShield('FR:A-road', 'motorway', 'A 1')).toEqual({ kind: 'fr-red', label: 'A1' });
    expect(resolveShield('GB:M-road', 'motorway', 'M25')).toEqual({
      kind: 'gb-motorway',
      label: 'M25',
    });
    expect(resolveShield('UA:international', 'trunk', 'М-06')).toEqual({
      kind: 'ua-blue',
      label: 'М-06',
    });
    expect(resolveShield('JP:E', 'motorway', 'E1')).toEqual({ kind: 'jp-exp', label: 'E1' });
    expect(resolveShield('JP:national', 'primary', '1')).toEqual({ kind: 'jp-nat', label: '1' });
    expect(resolveShield('AU:national', 'trunk', 'M1')).toEqual({ kind: 'au-green', label: 'M1' });
    expect(resolveShield('CN:expressway', 'motorway', 'G2')).toEqual({
      kind: 'cn-exp',
      label: 'G2',
    });
  });

  it('wires dynamic shield expressions and land biome coloring into composeStyle', () => {
    const style = composeStyle(LOOK, NO_OVERLAY);
    const ids = style.layers.map(({ id }) => id);
    expect(ids.indexOf('land-biome')).toBe(ids.indexOf('background') + 1);
    const shieldLayer = style.layers.find(({ id }) => id === 'shield') as SymbolLayerSpecification;
    expect(Array.isArray(shieldLayer.layout?.['icon-image'])).toBe(true);
    expect(JSON.stringify(shieldLayer.layout?.['icon-image'])).toContain('shield|');
    expect(shieldLayer.layout?.['text-field']).toBe('');
  });

  it('keeps the pointer coordinate fixed on screen during cursor-anchored zoom', () => {
    let zoom = 4;
    let center = { lng: -123, lat: 49 };
    const scale = (): number => 2 ** zoom;
    const mockMap = {
      unproject: ([x, y]: [number, number]) => ({
        lng: center.lng + (x - 400) / scale(),
        lat: center.lat - (y - 300) / scale(),
      }),
      project: ({ lng, lat }: { lng: number; lat: number }) => ({
        x: 400 + (lng - center.lng) * scale(),
        y: 300 - (lat - center.lat) * scale(),
      }),
      jumpTo: ({ zoom: nextZoom }: { zoom: number }) => {
        zoom = nextZoom;
      },
      panBy: ([dx, dy]: [number, number]) => {
        center = {
          lng: center.lng + dx / scale(),
          lat: center.lat - dy / scale(),
        };
      },
    };
    const cursor = { x: 640, y: 180 };
    const before = mockMap.unproject([cursor.x, cursor.y]);
    applyMapZoomAround(mockMap as never, 7.5, 0, cursor);
    const after = mockMap.project(before);
    expect(after.x).toBeCloseTo(cursor.x, 2);
    expect(after.y).toBeCloseTo(cursor.y, 2);
  });
});

describe('domestic border-avoiding routing helpers', () => {
  it('adds Trans-Canada domestic anchors for long Canada-to-Canada routes only', () => {
    const vancouver: [number, number] = [-123.1207, 49.2827];
    const toronto: [number, number] = [-79.3832, 43.6532];
    const seattle: [number, number] = [-122.3321, 47.6062];

    expect(isCanadaPoint(vancouver)).toBe(true);
    expect(isCanadaPoint(toronto)).toBe(true);
    expect(isCanadaPoint(seattle)).toBe(false);

    const domestic = canadaDomesticStops([vancouver, toronto]);
    expect(domestic.length).toBeGreaterThan(2);
    expect(domestic.every((pt) => isCanadaPoint(pt))).toBe(true);

    // Cross-border route is left untouched.
    expect(canadaDomesticStops([vancouver, seattle])).toEqual([vancouver, seattle]);
  });

  it('decodes Valhalla precision-6 polylines accurately', () => {
    // `_izlhA` is 38,500,000 in polyline6 -> 38.5 degrees.
    const pts = decodePolyline6('_izlhA_izlhA');
    expect(pts).toHaveLength(1);
    expect(pts[0]![0]).toBeCloseTo(38.5, 5);
    expect(pts[0]![1]).toBeCloseTo(38.5, 5);
  });
});
