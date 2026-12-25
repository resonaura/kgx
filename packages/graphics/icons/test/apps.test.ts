/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { decodeWithCanvas } from '../src/canvas.js';
import {
  createAppIcons,
  decodePngRgba,
  encodePngRgba,
  sniffImageMime,
  type AppIcons,
} from '../src/node/index.js';
import { SOURCES } from './fixtures/sources.ts';

const source = SOURCES[0];
if (!source) throw new Error('no source');
const png = encodePngRgba(source.rgba, source.width, source.height);
const svg = Buffer.from(
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 48 48"><circle cx="24" cy="24" r="20" fill="#e22044"/></svg>',
);

let root: string;
let icons: AppIcons;
const open = (options = {}): AppIcons =>
  createAppIcons({ cacheRoot: join(root, 'cache'), size: 64, allowCpp: false, ...options });

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'kgx-icons-'));
  icons = open();
});
afterEach(async () => {
  await icons.dispose();
  rmSync(root, { recursive: true, force: true });
});

describe('createAppIcons', () => {
  it('gives every look of one file, each a tile of its own', async () => {
    const path = join(root, 'app.png');
    writeFileSync(path, png);
    const variants = await icons.variants(path, '#ff453a');
    expect(variants).not.toBeNull();
    if (!variants) return;
    const middle = Object.entries(variants).map(([, variant]) => {
      const tile = decodePngRgba(variant.png);
      expect([tile.width, tile.height]).toEqual([64, 64]);
      expect(tile.rgba[3]).toBe(0); // the corner is outside the tile
      return [...tile.rgba.subarray((12 + 32 * 64) * 4, (12 + 32 * 64) * 4 + 4)].join();
    });
    // The light and the dark look of an unsegmented square are the same picture.
    expect(new Set(middle).size).toBeGreaterThanOrEqual(5);
    expect(variants.tintedLight).toMatchObject({ appearance: 'tinted', variation: 'light' });
  });

  it('follows the desktop where the style says so', async () => {
    const style = { appearance: 'clear', variation: 'auto' } as const;
    const dark = await icons.icon(png, { style, dark: true });
    const light = await icons.icon(png, { style, dark: false });
    expect([dark?.variation, light?.variation]).toEqual(['dark', 'light']);
    expect(dark?.png).not.toEqual(light?.png);
  });

  it('keeps what it drew for the next run', async () => {
    await icons.icon(png);
    await icons.dispose();
    const before = readdirSync(join(root, 'cache'), { recursive: true }).length;
    const decode = vi.fn(async () => null);
    icons = open({ decode });
    expect(await icons.icon(png)).not.toBeNull();
    expect(readdirSync(join(root, 'cache'), { recursive: true }).length).toBe(before);
  });

  it('reads SVG with the decoder it is given, and says so when it has none', async () => {
    expect(await icons.icon(svg)).toBeNull();
    await icons.dispose();
    rmSync(join(root, 'cache'), { recursive: true, force: true });
    icons = open({ decode: decodeWithCanvas });
    const drawn = await icons.icon(svg);
    expect(drawn && decodePngRgba(drawn.png).width).toBe(64);
  });

  it('rejects a file that is not there', async () => {
    await expect(icons.icon(join(root, 'none.png'))).rejects.toThrow(/ENOENT/);
  });
});

describe('sniffImageMime', () => {
  it('trusts the bytes, not the name', () => {
    expect(sniffImageMime(png)).toBe('image/png');
    expect(sniffImageMime(svg)).toBe('image/svg+xml');
    expect(sniffImageMime(Buffer.from('hello'))).toBeNull();
  });
});
