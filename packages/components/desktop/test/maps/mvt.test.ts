/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { describe, expect, it } from 'vitest';
import { labelsOf } from '../../src/programs/maps/labels.js';
import { readTile } from '../../src/programs/maps/mvt.js';
import { parentOf } from '../../src/programs/maps/source.js';
import { downScale, projector } from '../../src/programs/maps/view.js';

const text = (value: string): number[] => [...new TextEncoder().encode(value)];
const field = (id: number, body: readonly number[]): number[] => [id * 8 + 2, body.length, ...body];
const zigzag = (value: number): number => (value < 0 ? -value * 2 - 1 : value * 2);

/** A layer with one road, one square with a hole and one town. */
function tile(): Uint8Array {
  const line = [...field(2, [0, 0]), 24, 2, ...field(4, [9, 2, 4, 18, 6, 0, 0, 8])];
  const area = [
    24,
    3,
    ...field(4, [
      ...[9, 0, 0, 26, 20, 0, 0, 20, 19, 0, 15],
      ...[9, zigzag(2), zigzag(-8), 26, 0, 4, 4, 0, 0, 3, 15],
    ]),
  ];
  const town = [...field(2, [0, 1, 1, 2, 2, 3]), 24, 1, ...field(4, [9, 40, 40])];
  const layer = [
    ...field(1, text('place')),
    ...field(2, line),
    ...field(2, area),
    ...field(2, town),
    ...field(3, text('class')),
    ...field(3, text('name')),
    ...field(3, text('rank')),
    ...field(4, field(1, text('minor'))),
    ...field(4, field(1, text('city'))),
    ...field(4, field(1, text('Yuzu'))),
    ...field(4, [32, 3]),
    40,
    100,
    120,
    2,
  ];
  return Uint8Array.from(field(3, layer));
}

describe('a vector tile', () => {
  it('gives its lines, areas and points with what is known of them', () => {
    const place = readTile(tile()).get('place');
    expect(place?.extent).toBe(100);
    const [road, area, town] = place?.features ?? [];
    expect(road).toMatchObject({ kind: 'line', fields: { class: 'minor' } });
    expect([...(road?.parts[0] ?? [])]).toEqual([1, 2, 4, 2, 4, 6]);
    expect(area?.kind).toBe('area');
    expect(area?.parts).toHaveLength(2);
    expect(town).toMatchObject({ kind: 'point', fields: { class: 'city', name: 'Yuzu', rank: 3 } });
    expect([...(town?.parts[0] ?? [])]).toEqual([20, 20]);
  });

  it('says so when it is cut short', () => {
    expect(() => readTile(tile().slice(0, 40))).toThrow(RangeError);
  });

  it('names a town in the language of the person, where the tile has it', () => {
    const [name] = labelsOf(readTile(tile()), { z: 1, x: 1, y: 0 }, 8, 'uk');
    expect(name?.text).toBe('Yuzu');
    expect(name?.line[0]).toBeCloseTo(0.6);
    expect(name?.line[1]).toBeCloseTo(0.1);
    expect(labelsOf(readTile(tile()), { z: 1, x: 1, y: 0 }, 3, 'uk')).toEqual([]);
  });
});

describe('the view of a map', () => {
  it('puts the camera in the middle and foreshortens what lies up and down when tilted', () => {
    const camera = { lat: 49, lon: -123, zoom: 12 };
    const flat = projector({ camera, width: 800, height: 600, tilted: false });
    const tilted = projector({ camera, width: 800, height: 600, tilted: true });
    expect(flat(49, -123)).toEqual({ x: 400, y: 300 });
    const [a, b] = [flat(49.05, -122.9), tilted(49.05, -122.9)];
    expect(b.x).toBeCloseTo(a.x);
    expect((b.y - 300) * downScale(true)).toBeCloseTo(a.y - 300);
  });

  it('finds the tile that holds a closer one', () => {
    expect(parentOf({ z: 16, x: 10357, y: 22427 }, 2)).toEqual({ z: 14, x: 2589, y: 5606 });
    expect(parentOf({ z: 1, x: 1, y: 1 }, 5)).toEqual({ z: 0, x: 0, y: 0 });
  });
});
