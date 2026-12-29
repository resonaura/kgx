/*
 * KazumiGX
 * Licensed under the Apache License, Version 2.0; see LICENSE.
 * SPDX-License-Identifier: Apache-2.0.
 */

/*
 * Per-side border colours, text shadows and shadow pulses, painted by the native engine. Each
 * case renders offscreen, captures PNGs through the platform renderer and reads pixels back.
 */

import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import * as React from 'react';
import { afterAll, describe, expect, it } from 'vitest';
import { createCanvas, loadImage } from '@napi-rs/canvas';
import { createTestRoot, hasNativeTestRenderer } from '@kgx/react/testing';
import { Box, KgxUiProvider, Text } from '@kgx/ui';
import { SolidMaterial, px, rgba, type UiStyleSpec } from '@kgx/ir';
import { classic } from '@kgx/theme-classic';
import { KGX_CONTENT_HOST } from '../../src/index.js';

const W = 200;
const H = 120;
const dir = mkdtempSync(join(tmpdir(), 'kgx-effects-'));
afterAll(() => rmSync(dir, { recursive: true, force: true }));

type Pixel = readonly [number, number, number];
interface Frame {
  readonly scale: number;
  at(x: number, y: number): Pixel;
}

async function read(path: string): Promise<Frame> {
  const image = await loadImage(path);
  const canvas = createCanvas(image.width, image.height);
  const context = canvas.getContext('2d');
  context.drawImage(image, 0, 0);
  const data = context.getImageData(0, 0, image.width, image.height).data;
  return {
    scale: image.width / W,
    at(x, y) {
      const i = (Math.round(y) * image.width + Math.round(x)) * 4;
      return [data[i] ?? 0, data[i + 1] ?? 0, data[i + 2] ?? 0];
    },
  };
}

/** Renders once, then captures `frames` screenshots `gapMs` apart. */
async function capture(name: string, body: React.ReactElement, frames = 1, gapMs = 0) {
  const root = createTestRoot({ width: W, height: H });
  const paths: string[] = [];
  try {
    root.render(
      <KgxUiProvider contentHost={KGX_CONTENT_HOST} design={classic}>
        <Box
          style={{
            layout: {
              width: px(W),
              height: px(H),
              padding: { top: px(20), right: px(20), bottom: px(20), left: px(20) },
            },
            material: new SolidMaterial(rgba(255, 255, 255)),
          }}
        >
          {body}
        </Box>
      </KgxUiProvider>,
    );
    for (let k = 0; k < frames; k += 1) {
      if (k > 0) await new Promise((resolve) => setTimeout(resolve, gapMs));
      root.renderer.flush();
      const path = join(dir, `${name}-${k}.png`);
      root.renderer.captureScreenshot(path);
      paths.push(path);
    }
  } finally {
    root.unmount();
  }
  return Promise.all(paths.map(read));
}

const near = (p: Pixel, q: Pixel) => p.every((v, i) => Math.abs(v - (q[i] ?? 0)) <= 3);

describe.skipIf(!hasNativeTestRenderer)('KGX paints the extended style effects', () => {
  it('paints each border side in its own colour', async () => {
    const box: UiStyleSpec = {
      layout: { width: px(100), height: px(60) },
      border: {
        width: 4,
        style: 'solid',
        color: rgba(255, 0, 0),
        sides: {
          right: { color: rgba(0, 160, 0) },
          bottom: { color: rgba(0, 0, 255) },
          left: { width: 8, color: rgba(0, 0, 0) },
        },
      },
    };
    const [frame] = await capture('sides', <Box style={box} />);
    if (!frame) throw new Error('no frame');
    const s = frame.scale;
    // The box spans 20..120 × 20..80; sample the middle of each side's band.
    expect(near(frame.at(70 * s, 22 * s), [255, 0, 0]), `top ${frame.at(70 * s, 22 * s)}`).toBe(
      true,
    );
    expect(near(frame.at(118 * s, 50 * s), [0, 160, 0]), `right ${frame.at(118 * s, 50 * s)}`).toBe(
      true,
    );
    expect(near(frame.at(70 * s, 78 * s), [0, 0, 255]), `bottom ${frame.at(70 * s, 78 * s)}`).toBe(
      true,
    );
    expect(
      near(frame.at(26 * s, 50 * s), [0, 0, 0]),
      `left is 8 px ${frame.at(26 * s, 50 * s)}`,
    ).toBe(true);
    expect(near(frame.at(30 * s, 50 * s), [255, 255, 255]), 'inside the left band').toBe(true);
  });

  it('paints a text shadow under the glyphs at its offset', async () => {
    const red = rgba(255, 0, 0);
    const shadowed = (offset: number): UiStyleSpec => ({
      typography: {
        size: 40,
        weight: 700,
        color: rgba(255, 255, 255),
        shadows:
          offset > 0 ? [{ offsetX: offset, offsetY: offset, blurRadius: 0, color: red }] : [],
      },
    });
    const [plain] = await capture('text-plain', <Text style={shadowed(0)}>H</Text>);
    const [shadow] = await capture('text-shadow', <Text style={shadowed(3)}>H</Text>);
    if (!plain || !shadow) throw new Error('no frame');
    const reds = (frame: Frame) => {
      let n = 0;
      for (let y = 20 * frame.scale; y < 90 * frame.scale; y += 1)
        for (let x = 20 * frame.scale; x < 80 * frame.scale; x += 1) {
          const [r, g, b] = frame.at(x, y);
          if (r > 200 && g < 60 && b < 60) n += 1;
        }
      return n;
    };
    // White text on white is invisible; only the red shadow shows.
    expect(reds(plain)).toBe(0);
    expect(reds(shadow)).toBeGreaterThan(50);
  });

  it('eases a shadow pulse over time', async () => {
    const box: UiStyleSpec = {
      layout: { width: px(100), height: px(60) },
      material: new SolidMaterial(rgba(255, 255, 255)),
      shadows: [
        {
          offsetX: 0,
          offsetY: 0,
          blurRadius: 0,
          spreadRadius: 1,
          color: rgba(0, 0, 0, 0),
          inset: true,
        },
      ],
      shadowPulse: {
        shadows: [
          {
            offsetX: 0,
            offsetY: 0,
            blurRadius: 0,
            spreadRadius: 10,
            color: rgba(0, 0, 255),
            inset: true,
          },
        ],
        periodMs: 300,
      },
    };
    const frames = await capture('pulse', <Box style={box} />, 6, 70);
    const blues = frames.map((frame) => frame.at(24 * frame.scale, 50 * frame.scale)[0]);
    // Red channel at a pixel inside the 10 px band: 255 when resting, lower as the band fills.
    expect(Math.max(...blues) - Math.min(...blues), `samples ${blues.join(' ')}`).toBeGreaterThan(
      60,
    );
  });

  it('ends the last of several lines with dots, not in the middle of a letter', async () => {
    const lines = (text: string) => (
      <Text
        size={20}
        style={{
          layout: { width: px(160) },
          typography: { maxLines: 2, lineHeight: 1.5, color: rgba(0, 0, 0) },
        }}
      >
        {text}
      </Text>
    );
    const [frame] = await capture('dots', lines('H '.repeat(80)));
    if (!frame) throw new Error('no frame');
    // The second line is 50..80. The dots are at its foot, where the letters would be as high.
    const dark = (from: number, to: number): number => {
      let count = 0;
      for (let x = 168; x < 180; x += 0.5)
        for (let y = from; y < to; y += 0.5)
          if (frame.at(x * frame.scale, y * frame.scale)[0] < 128) count += 1;
      return count;
    };
    expect(dark(56, 66)).toBe(0);
  });
});
