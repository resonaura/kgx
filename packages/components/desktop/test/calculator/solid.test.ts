/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { describe, expect, it } from 'vitest';
import { answer, isSolid, type Curve } from '../../src/programs/calculator/formulas/lines.js';
import {
  facesOf,
  FIRST_CAMERA,
  lightOf,
  look,
  suggestReach,
  zReachOf,
} from '../../src/programs/calculator/formulas/solid.js';

function curve(line: string): Curve {
  const [first] = answer([line]);
  if (first?.answer.kind !== 'curve') throw new Error(`${line} is no curve`);
  return first.answer.curve;
}

describe('a graph in space', () => {
  it('is what has a height, or all three letters', () => {
    expect(curve('z = x^2 + y^2').kind).toBe('surface');
    expect(curve('sin(x) cos(y)').kind).toBe('surface');
    expect(curve('x^2 + y^2 + z^2 = 9').kind).toBe('space');
    expect(isSolid(curve('x^2 + y^2 = 9'))).toBe(false);
    expect(isSolid(curve('sin(x)'))).toBe(false);
    // A letter with a number of its own is that number.
    expect(answer(['z = 5', 'x^2 + y^2 = z'])[1]?.answer).toMatchObject({
      curve: { kind: 'around' },
    });
  });

  it('stays within its cube', () => {
    const faces = facesOf(curve('z = x^2 + y^2'), 5);
    const heights = faces.flat().map(([, , z]) => z);
    expect(Math.min(...heights)).toBeCloseTo(0, 9);
    expect(Math.max(...heights)).toBeCloseTo(5, 9);
    expect(facesOf(curve('z = x + y + 100'), 5)).toEqual([]);
    // No wall is drawn where the function jumps.
    const jump = facesOf(curve('z = 1/x + 0y'), 5).flat();
    expect(jump.every(([x, , z]) => x * z >= 0)).toBe(true);
  });

  it('goes around a ball, which is round and closed', () => {
    const faces = facesOf(curve('x^2 + y^2 + z^2 = 9'), 5);
    for (const [x, y, z] of faces.flat()) {
      expect(Math.abs(Math.hypot(x, y, z) - 3)).toBeLessThan(0.05);
    }
    const name = (spot: readonly number[]): string => spot.map((one) => one.toFixed(6)).join();
    const sides = new Map<string, number>();
    for (const face of faces) {
      face.forEach((spot, index) => {
        const side = [name(spot), name(face[(index + 1) % face.length] ?? spot)].sort().join(' ');
        sides.set(side, (sides.get(side) ?? 0) + 1);
      });
    }
    expect([...sides.values()].every((count) => count === 2)).toBe(true);
  });

  it('is turned and lit', () => {
    const size = { width: 400, height: 300 };
    const see = look(FIRST_CAMERA, size);
    expect(see([0, 0, 0])).toEqual({ left: 200, top: 150, near: 0 });
    expect(see([0, 0, 5]).top).toBeLessThan(150);
    const above = look({ turn: 0, tilt: Math.PI / 2, reach: 5 }, size);
    expect(above([0, 0, 5]).near).toBeCloseTo(1, 9);
    const flat = lightOf([
      [0, 0, 0],
      [1, 0, 0],
      [1, 1, 0],
      [0, 1, 0],
    ]);
    expect(flat).toBeGreaterThan(0.7);
    expect(flat).toBeLessThanOrEqual(1);
  });

  it('auto-frames off-center shallow domes and scales Z independently while keeping spheres round', () => {
    const domes = curve(
      'exp(-((x-4)^2+(y-4)^2)^2/1000) + exp(-((x+4)^2+(y+4)^2)^2/1000) + 0.1exp(-((x+4)^2+(y+4)^2)^2)+0.1exp(-((x-4)^2+(y- 4)^2)^2)',
    );
    const reach = suggestReach([domes]);
    expect(reach).toBeGreaterThanOrEqual(10);
    expect(reach).toBeLessThanOrEqual(15);

    const zReach = zReachOf([domes], reach);
    expect(zReach).toBeGreaterThanOrEqual(1.1);
    expect(zReach).toBeLessThanOrEqual(2);

    // Unbounded and periodic surfaces keep the default reach; implicit 3D spheres stay isotropic.
    expect(suggestReach([curve('z = x^2 + y^2')])).toBe(FIRST_CAMERA.reach);
    expect(suggestReach([curve('sin(x) cos(y)')])).toBe(FIRST_CAMERA.reach);
    const sphere = curve('x^2 + y^2 + z^2 = 9');
    expect(zReachOf([sphere], 5)).toBe(5);
  });
});

import { PerspectiveCamera, Vector3 } from 'three';
import { geometry, positionCamera } from '../../src/programs/calculator/view/surface.js';

it('uploads triangles and keeps the Three.js camera aligned with KGX labels', () => {
  const mesh = geometry(curve('z = x y'), 5, 25);
  const pos = mesh.getAttribute('position');
  const idx = mesh.getIndex();
  expect(pos.count).toBeGreaterThan(100);
  expect((idx ? idx.count : pos.count) % 3).toBe(0);
  expect(mesh.getAttribute('normal')?.count).toBe(pos.count);
  expect(pos.array.every(Number.isFinite)).toBe(true);
  mesh.dispose();
  for (const size of [
    { width: 670, height: 320 },
    { width: 280, height: 600 },
  ]) {
    const view = new PerspectiveCamera();
    positionCamera(view, FIRST_CAMERA, size);
    const ndc = new Vector3(1, 0.4, 0.2).project(view);
    const label = look(FIRST_CAMERA, size)([5, 2, 1]);
    expect(((ndc.x + 1) * size.width) / 2).toBeCloseTo(label.left);
    expect(((1 - ndc.y) * size.height) / 2).toBeCloseTo(label.top);
  }
});
