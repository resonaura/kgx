// @vitest-environment happy-dom
/* SPDX-License-Identifier: Apache-2.0. */

/** What KGX styles become in React Native, as values. */
import { expect, describe, it, vi } from 'vitest';
import {
  colorToken,
  corners,
  createDefaultShaderRegistry,
  DEFAULT_VIEWPORT,
  GradientMaterial,
  px,
  SolidMaterial,
  Theme,
} from '@kgx/ir';
import type { RenderContext } from '@kgx/host';

vi.mock('react-native', async () => import('react-native-web'));

const { nativeStyle } = await import('../src/host/style.js');
const { encodePng } = await import('../src/host/paint/png.js');

const context: RenderContext = {
  theme: Theme.default.forAppearance('dark'),
  viewport: { ...DEFAULT_VIEWPORT, width: 390, height: 844 },
  shaderRegistry: createDefaultShaderRegistry(),
};

describe('native styles', () => {
  it('keeps every shadow, inner ones included', () => {
    const style = nativeStyle(
      {
        shadows: [
          { offsetX: 0, offsetY: 8, blurRadius: 24, spreadRadius: -4, color: colorToken('shadow') },
          { offsetX: 0, offsetY: 1, blurRadius: 0, color: colorToken('materialEdge'), inset: true },
        ],
      },
      context,
    );
    expect(style.boxShadow).toMatchObject([
      { offsetY: 8, blurRadius: 24, spreadDistance: -4 },
      { offsetY: 1, inset: true },
    ]);
    expect(style).not.toHaveProperty('elevation');
  });

  it('draws a gradient as a gradient', () => {
    const material = new GradientMaterial(
      [
        { offset: 0, color: colorToken('accent') },
        { offset: 1, color: colorToken('critical') },
      ],
      90,
    );
    const style = nativeStyle({ material, corners: corners(12) }, context);
    expect(style.backgroundImage).toMatch(/^linear-gradient\(90deg, .+ 0%, .+ 100%\)$/);
    expect(style.backgroundColor).toBeUndefined();
    expect(
      nativeStyle({ material: new SolidMaterial(colorToken('accent')) }, context).backgroundColor,
    ).toBeTruthy();
  });

  it('honours display, clipping on one axis and transform order', () => {
    expect(nativeStyle({ layout: { display: 'none' } }, context).display).toBe('none');
    expect(nativeStyle({ layout: { overflowX: 'hidden' } }, context).overflow).toBe('hidden');
    expect(
      nativeStyle({ transform: { rotateDeg: 90, translateX: 4, scale: 2 } }, context).transform,
    ).toEqual([{ translateX: 4 }, { scale: 2 }, { rotate: '90deg' }]);
  });

  it('answers breakpoints with the container width when there is one', () => {
    const style = { responsive: { md: { layout: { width: px(50) } } } };
    expect(nativeStyle(style, context).width).toBeUndefined();
    expect(nativeStyle(style, { ...context, responsiveWidth: 768 }).width).toBe(50);
  });
});

describe('the rim texture', () => {
  it('encodes a PNG that other decoders accept', async () => {
    const { inflateSync, crc32 } = await import('node:zlib');
    const width = 200;
    const height = 120;
    const pixels = Uint8ClampedArray.from(
      { length: width * height * 4 },
      (_, index) => (index * 31) % 256,
    );
    const uri = encodePng(width, height, pixels);
    const file = Buffer.from(uri.slice(uri.indexOf(',') + 1), 'base64');
    expect(file.subarray(0, 8)).toEqual(
      Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    );
    const chunks: Record<string, Buffer> = {};
    for (let at = 8; at < file.length;) {
      const length = file.readUInt32BE(at);
      const body = file.subarray(at + 4, at + 8 + length);
      expect(file.readUInt32BE(at + 8 + length)).toBe(crc32(body));
      chunks[body.subarray(0, 4).toString()] = body.subarray(4);
      at += 12 + length;
    }
    expect([chunks.IHDR?.readUInt32BE(0), chunks.IHDR?.readUInt32BE(4)]).toEqual([width, height]);
    const raw = inflateSync(chunks.IDAT ?? Buffer.alloc(0));
    expect(raw.length).toBe((width * 4 + 1) * height);
    const row = 57 * (width * 4 + 1);
    expect(raw[row]).toBe(0);
    expect([...raw.subarray(row + 1, row + 9)]).toEqual([
      ...pixels.subarray(57 * width * 4, 57 * width * 4 + 8),
    ]);
  });
});
