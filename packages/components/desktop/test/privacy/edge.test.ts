/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { describe, expect, it } from 'vitest';
import { edgePicture, edgeRing, partEdge, type EdgePicture } from '../../src/privacy/edge.js';

const WIDTH = 1440;
const HEIGHT = 900;
const warm = { brightness: 0.72, temperature: 0.3 };

/** The colour at a point of the screen. */
function at(
  picture: EdgePicture,
  x: number,
  y: number,
  pixels: Uint8Array = picture.pixels,
): readonly [number, number, number, number] {
  const column = Math.min(picture.width - 1, Math.floor((x / WIDTH) * picture.width));
  const row = Math.min(picture.height - 1, Math.floor((y / HEIGHT) * picture.height));
  const from = (row * picture.width + column) * 4;
  const [r = 0, g = 0, b = 0, a = 0] = pixels.subarray(from, from + 4);
  return [r, g, b, a];
}

describe('the ring of Edge Light', () => {
  const picture = edgePicture(WIDTH, HEIGHT, warm);
  const ring = edgeRing(WIDTH, HEIGHT, warm.brightness);
  const middle = ring.inset + ring.thickness / 2;

  it('is one closed band of the same strength on every side', () => {
    const sides = [
      at(picture, WIDTH / 2, middle),
      at(picture, WIDTH / 2, HEIGHT - middle),
      at(picture, middle, HEIGHT / 2),
      at(picture, WIDTH - middle, HEIGHT / 2),
    ];
    for (const [r, g, b, a] of sides) {
      expect(a).toBeGreaterThan(235);
      expect(Math.min(r, g, b)).toBeGreaterThan(215);
    }
  });

  it('has round corners, and leaves the middle of the screen alone', () => {
    expect(at(picture, 1, 1)[3]).toBeLessThan(40);
    expect(at(picture, WIDTH / 2, HEIGHT / 2)[3]).toBeLessThan(8);
  });

  it('glows in the colour of the light beside the band', () => {
    const inside = ring.inset + ring.thickness + 14;
    const [r, , b, a] = at(picture, WIDTH / 2, inside);
    expect(a).toBeGreaterThan(100);
    expect(r - b).toBeGreaterThan(90);
    const cold = edgePicture(WIDTH, HEIGHT, { ...warm, temperature: 1 });
    const [coldRed, , coldBlue] = at(cold, WIDTH / 2, inside);
    expect(coldBlue - coldRed).toBeGreaterThan(90);
  });

  it('gets wider with brightness and begins below the menu bar', () => {
    expect(edgeRing(WIDTH, HEIGHT, 1).thickness).toBeGreaterThan(
      edgeRing(WIDTH, HEIGHT, 0.1).thickness * 1.5,
    );
    const lowered = edgePicture(WIDTH, HEIGHT, { ...warm, top: 60 });
    expect(at(lowered, WIDTH / 2, 20)[3]).toBeLessThan(at(picture, WIDTH / 2, 40)[3] / 2);
  });

  it('parts around the pointer only, and fades as a whole', () => {
    const out = new Uint8Array(picture.pixels.length);
    partEdge(picture, WIDTH, { x: WIDTH / 2, y: middle }, 1, out);
    expect(at(picture, WIDTH / 2, middle, out)[3]).toBeLessThan(30);
    expect(at(picture, WIDTH / 2, HEIGHT - middle, out)).toEqual(
      at(picture, WIDTH / 2, HEIGHT - middle),
    );
    partEdge(picture, WIDTH, null, 0, out);
    expect(at(picture, middle, HEIGHT / 2, out)[3]).toBe(0);
  });
});
