/*
 * KazumiGX
 * Licensed under the GNU General Public License v3.0 or later; see LICENSE.
 * SPDX-License-Identifier: GPL-3.0-or-later.
 */

/*
 * K2.6: the native engine really paints Classic's inset bevels, Aero's backdrop glass and the
 * button faces measured from 7.css and XP.css. Each case
 * renders into an offscreen window, captures a PNG through the platform renderer and checks pixels.
 * The window root takes one child (KazumiGX contract), so every scene is wrapped in a single box.
 */

import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import * as React from 'react';
import { afterAll, describe, expect, it } from 'vitest';
import { createCanvas, loadImage } from '@napi-rs/canvas';
import { createTestRoot, hasNativeTestRenderer } from '@kazumigx/react/testing';
import { Button, HausUiProvider, Modal } from '@kazumigx/ui';
import { aero } from '@kazumigx/theme-aero';
import { classic } from '@kazumigx/theme-classic';
import { luna } from '@kazumigx/theme-luna';
import { KGX_CONTENT_HOST } from '../../src/index.js';

const W = 480;
const H = 320;
const dir = mkdtempSync(join(tmpdir(), 'kgx-pixels-'));
afterAll(() => rmSync(dir, { recursive: true, force: true }));

interface Frame {
  readonly width: number;
  readonly height: number;
  /** RGB at a device pixel. */
  at(x: number, y: number): readonly [number, number, number];
}

async function capture(name: string, scene: React.ReactElement): Promise<Frame> {
  const root = createTestRoot({ width: W, height: H });
  const path = join(dir, `${name}.png`);
  try {
    root.render(scene);
    root.renderer.flush();
    root.renderer.captureScreenshot(path);
  } finally {
    root.unmount();
  }
  const image = await loadImage(path);
  const canvas = createCanvas(image.width, image.height);
  const context = canvas.getContext('2d');
  context.drawImage(image, 0, 0);
  const data = context.getImageData(0, 0, image.width, image.height).data;
  return {
    width: image.width,
    height: image.height,
    at(x, y) {
      const i = (y * image.width + x) * 4;
      return [data[i] ?? 0, data[i + 1] ?? 0, data[i + 2] ?? 0];
    },
  };
}

/** Grey levels from the first pixel that differs from `outside`, walking `step` from `start`. */
function edge(
  frame: Frame,
  start: [number, number],
  step: [number, number],
  outside: number[],
  n: number,
) {
  let [x, y] = start;
  const same = (p: readonly number[]) => p.every((v, i) => Math.abs(v - (outside[i] ?? 0)) <= 2);
  while (same(frame.at(x, y))) {
    x += step[0];
    y += step[1];
  }
  const out: number[] = [];
  for (let k = 0; k < n; k += 1) out.push(frame.at(x + step[0] * k, y + step[1] * k)[0]);
  return out;
}

const stripes = Array.from({ length: W / 8 }, (_, i) => (
  <div key={i} style={{ width: 8, height: H, backgroundColor: i % 2 ? '#000000' : '#ffffff' }} />
));

describe.skipIf(!hasNativeTestRenderer)('KGX paints theme effects', () => {
  // Red channel of the bevel rings: [highlight, light, face] on the lit sides and
  // [dark shadow, shadow, face] on the shaded sides. Brick comes from CLASSIC_SCHEMES.
  const bevels = {
    standard: { lit: [255, 223, 192], shade: [0, 128, 192] },
    brick: { lit: [255, 226, 194], shade: [2, 108, 194] },
  } as const;
  for (const [palette, expected] of Object.entries(bevels)) {
    it(`Classic (${palette}): two-ring inset bevel, light top-left and dark bottom-right`, async () => {
      const frame = await capture(
        `classic-${palette}`,
        <HausUiProvider host={KGX_CONTENT_HOST} design={classic} designSelection={{ palette }}>
          <div style={{ width: W, height: H, padding: 20, backgroundColor: '#008080' }}>
            <Button>OK</Button>
          </div>
        </HausUiProvider>,
      );
      const s = frame.width / W; // device pixels per CSS pixel
      const ring = (v: number) => Array<number>(s).fill(v);
      const rings = ([outer, inner, face]: readonly number[]) => [
        ...ring(outer ?? -1),
        ...ring(inner ?? -1),
        face,
      ];
      const teal = [0, 128, 128];
      const midX = Math.floor(frame.width / 2);
      const midY = Math.floor(edgeRow(frame, teal));
      const lit = rings(expected.lit);
      const shade = rings(expected.shade);
      expect(edge(frame, [midX, 0], [0, 1], teal, 2 * s + 1), 'top').toEqual(lit);
      expect(edge(frame, [0, midY], [1, 0], teal, 2 * s + 1), 'left').toEqual(lit);
      expect(edge(frame, [midX, frame.height - 1], [0, -1], teal, 2 * s + 1), 'bottom').toEqual(
        shade,
      );
      expect(edge(frame, [frame.width - 1, midY], [-1, 0], teal, 2 * s + 1), 'right').toEqual(
        shade,
      );
    });
  }

  // Button faces from the CSS references: 7.css `--w7-el-grad` (#f2f2f2 to 45 %, step to
  // #ebebeb, #cfcfcf at the bottom) and XP.css (white, #ecebe5 at 86 %, #d8d0c4; #003c74 border).
  // Rows are read 10 CSS px in from the button's left edge, clear of the label.
  const faces = [
    {
      name: 'aero',
      design: aero,
      border: [142, 143, 143],
      at: [
        [0.25, 242],
        [0.75, 220],
      ],
    },
    {
      name: 'luna',
      design: luna,
      border: [0, 60, 116],
      at: [
        [0.25, 250],
        [0.93, 226],
      ],
    },
  ] as const;
  for (const face of faces) {
    it(`${face.name}: the button face follows the reference gradient`, async () => {
      const frame = await capture(
        `${face.name}-face`,
        <HausUiProvider host={KGX_CONTENT_HOST} design={face.design}>
          <div style={{ width: W, height: H, padding: 20, backgroundColor: '#008080' }}>
            <Button>OK</Button>
          </div>
        </HausUiProvider>,
      );
      const s = frame.width / W;
      const x = 30 * s;
      const run = buttonRun(frame, x, [0, 128, 128]);
      expect(frame.at(x, run.top), 'top border').toEqual(face.border);
      for (const [f, grey] of face.at) {
        const y = Math.round(run.top + f * (run.bottom - run.top));
        expect(
          Math.abs(frame.at(x, y)[1] - grey),
          `${f} of the height: ${frame.at(x, y)}`,
        ).toBeLessThanOrEqual(4);
      }
    });
  }

  it('Aero: the dialog scrim dims and the frame glass blurs what is behind it', async () => {
    const frame = await capture(
      'aero',
      <HausUiProvider host={KGX_CONTENT_HOST} design={aero}>
        <div style={{ width: W, height: H }}>
          <div style={{ width: W, height: H, display: 'flex', flexDirection: 'row' }}>
            {stripes}
          </div>
          <Modal id="glass" open title="Glass">
            {' '}
          </Modal>
        </div>
      </HausUiProvider>,
    );
    const s = frame.width / W;
    const span = (y: number) => {
      const reds = Array.from({ length: 32 * s }, (_, k) => frame.at(frame.width / 2 + k, y)[0]);
      return { min: Math.min(...reds), max: Math.max(...reds) };
    };
    // Scrim (black, 35 %) over the stripes: white drops to ~166, black stays black.
    const scrim = span(2 * s);
    expect(scrim.min).toBeLessThanOrEqual(2);
    expect(Math.abs(scrim.max - 166)).toBeLessThanOrEqual(4);
    // Inside the panel, near its bottom edge: the 8 px stripes are blurred into a flat tint.
    const panelY = lastPanelRow(frame) - 6 * s;
    const glass = span(panelY);
    expect(glass.max - glass.min, `glass row ${panelY}`).toBeLessThanOrEqual(24);
    const [r, , b] = frame.at(frame.width / 2, panelY);
    expect(b, 'blue tint').toBeGreaterThan(r + 10);
  });
});

/** Vertical middle of the first non-background run in the centre column (the button). */
function edgeRow(frame: Frame, outside: number[]): number {
  const x = Math.floor(frame.width / 2);
  const same = (y: number) => frame.at(x, y).every((v, i) => Math.abs(v - (outside[i] ?? 0)) <= 2);
  let top = 0;
  while (same(top)) top += 1;
  let bottom = top;
  while (!same(bottom)) bottom += 1;
  return (top + bottom) / 2;
}

/** First and last rows of the first non-background run in column `x`. */
function buttonRun(frame: Frame, x: number, outside: number[]): { top: number; bottom: number } {
  const same = (y: number) => frame.at(x, y).every((v, i) => Math.abs(v - (outside[i] ?? 0)) <= 2);
  let top = 0;
  while (same(top)) top += 1;
  let bottom = top;
  while (!same(bottom + 1)) bottom += 1;
  return { top, bottom };
}

/** Last row of the panel in the left quarter column: walking up from the bottom, the first row
 *  whose blue channel clearly exceeds red (stripes and scrim are neutral grey). */
function lastPanelRow(frame: Frame): number {
  const x = Math.floor(frame.width / 4);
  for (let y = frame.height - 1; y > 0; y -= 1) {
    const [r, , b] = frame.at(x, y);
    if (b > r + 10) return y;
  }
  throw new Error('panel not found');
}
