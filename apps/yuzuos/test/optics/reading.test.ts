/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { createCanvas, GlobalFonts } from '@napi-rs/canvas';
import { createTextReader, type Draw } from '@kgx/desktop';
import { beforeAll, describe, expect, it } from 'vitest';
import { signDrawer } from '../../src/services/optics/signs.js';

const FONTS = { 'Test Sans': 'inter-400', 'Test Serif': 'source-serif-4-400' } as const;
/** The faces of the computer differ from one to the next: the reader has those of this folder. */
const own: Draw = (
  (draw) =>
  (sign, face, ...rest) => {
    const family = /serif/i.test(face.family.replace(/sans-serif/, ''))
      ? 'Test Serif'
      : 'Test Sans';
    return draw(sign, { ...face, family }, ...rest);
  }
)(signDrawer());

function sheet(lines: readonly string[], font: string, size: number, ink: string, paper: string) {
  const [width, height] = [size * 26, Math.round(size * 1.6 * (lines.length + 0.6))];
  const ctx = createCanvas(width, height).getContext('2d');
  ctx.fillStyle = paper;
  ctx.fillRect(0, 0, width, height);
  ctx.fillStyle = ink;
  ctx.font = `${size}px "${font}"`;
  lines.forEach((line, at) => ctx.fillText(line, size, size * 1.6 * (at + 1)));
  return { width, height, pixels: ctx.getImageData(0, 0, width, height).data };
}

beforeAll(() => {
  for (const [name, file] of Object.entries(FONTS)) {
    const path = new URL(`../../assets/fonts/${file}.ttf`, import.meta.url).pathname;
    GlobalFonts.registerFromPath(path, name);
  }
});

describe('the reader of text', () => {
  const reader = createTextReader(own);
  const read = async (...what: Parameters<typeof sheet>): Promise<readonly string[]> =>
    (await reader.read(sheet(...what))).map(({ text }) => text);

  it('reads dark letters on a light sheet', async () => {
    const lines = ['Take one tablet twice a day', 'with 250 ml of water.'];
    expect(await read(lines, 'Test Sans', 28, '#222', '#f4efe2')).toEqual(lines);
  });
  it('reads light letters on a dark one, in another script', async () => {
    const lines = ['Принимать после еды', 'два раза в день'];
    expect(await read(lines, 'Test Sans', 28, '#eee', '#1b1d20')).toEqual(lines);
  });
  it('sees no text where there is none', async () => {
    expect(await read([], 'Test Sans', 28, '#222', '#ccc')).toEqual([]);
  });
});
