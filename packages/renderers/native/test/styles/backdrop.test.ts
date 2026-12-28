/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

/*
 * Ported from Haus packages/ui/test/shader/backdrop.test.ts (Haus `main` @ dec03d2e): the cases
 * that check the KGX engine and the DOM renderer pack a backdrop material the same way.
 */

import { describe, expect, it } from 'vitest';
import {
  ImageMask,
  LiquidGlassMaterial,
  ShaderMaterial,
  colorToken,
  corners,
  createDefaultShaderRegistry,
  rgba,
  type ShaderPassDescriptor,
} from '@kgx/ir';
import type { RenderContext } from '@kgx/host';
import { compileStyleToReactCss } from '@kgx/renderer-dom';
import { createKgxUiTheme } from '@kgx/ui';
import { createLensMaterial, createGlassSurfaceMaterial } from '@kgx/theme-mizu';
import { styleFor } from '../../src/style.js';

function createContext(): RenderContext {
  return {
    theme: createKgxUiTheme('dark'),
    viewport: {
      width: 1280,
      height: 800,
      dpr: 2,
      reducedMotion: false,
      reducedTransparency: false,
      highContrast: false,
    },
    shaderRegistry: createDefaultShaderRegistry(),
  };
}

describe('KGX and DOM backdrop packing', () => {
  it('packs lens uniforms alike and keeps an opaque token tint translucent on the DOM', () => {
    const ctx = createContext();
    const lens = createLensMaterial(ctx.theme, {
      refractionStrength: 0,
      chromaticDispersion: 1.1,
      magnification: 0.86,
      blurRadius: 0,
      tintOpacity: 0.04,
    });
    const shape = corners(999, 'round');
    const engine = styleFor({ material: lens, corners: shape }, ctx);
    const dom = compileStyleToReactCss({ material: lens, corners: shape }, ctx);

    expect(dom.shaderBackdrop).toBeDefined();
    expect(engine.liquidGlass?.refractionStrength).toBe(
      dom.shaderBackdrop?.liquidGlass?.refractionStrength,
    );
    expect(engine.liquidGlass?.dispersion).toBe(dom.shaderBackdrop?.liquidGlass?.dispersion);
    expect(engine.liquidGlass?.magnification).toBeCloseTo(0.86, 4);
    expect(dom.shaderBackdrop?.liquidGlass?.magnification).toBeCloseTo(0.86, 4);
    expect(dom.shaderBackdrop?.blurRadius).toBe(0);
    expect(dom.shaderBackdrop?.samplesBackdrop).toBe(true);

    // An opaque theme token (`surface`) with an explicit tintOpacity must not become alpha 1.
    const dialogGlass = new LiquidGlassMaterial({
      blurRadius: 24,
      tintColor: colorToken('surface'),
      tintOpacity: 0.84,
      refractionStrength: 16,
      ior: 1.62,
      specularDial: 1.1,
    });
    const dialog = compileStyleToReactCss(
      { material: dialogGlass, corners: corners(26, 'superellipse', 1.4) },
      ctx,
    );
    expect(dialog.style.backgroundColor).toContain('0.84)');
    expect(dialog.shaderBackdrop?.params[2]).toBeCloseTo(1.62, 4);
    expect(dialog.shaderBackdrop?.params[6]).toBeCloseTo(1.1, 4);
    expect(dialog.shaderBackdrop?.params[10]).toBeCloseTo(0.84, 4);
  });

  it('packs a custom WGSL backdrop shader identically for the engine and the SVG filter', () => {
    const ctx = createContext();
    const ripple: ShaderPassDescriptor = {
      id: 'kgx.test-ripple.v1',
      stage: 'backdrop',
      samplesBackdrop: true,
      customShapeAlpha: true,
      uniforms: {
        amplitude: { type: 'f32', value: 12 },
        center: { type: 'vec2', value: [0.5, 0.5] },
        tint: { type: 'color', value: rgba(56, 189, 248, 0.25) },
      },
      targets: {
        wgsl: `
          fn shade(input: ShaderInput) -> vec4<f32> {
            let d = input.uv - input.params[0].yz;
            let shift = d * (input.params[0].x / max(input.size.x, 1.0));
            let bg = sample_backdrop(clamp(input.uv + shift, vec2<f32>(0.0), vec2<f32>(1.0)));
            return vec4<f32>(mix(bg.rgb, input.colors[0].rgb, input.colors[0].a), 1.0);
          }
        `,
      },
    };
    const material = new ShaderMaterial([ripple], { backdrop: { blurRadius: 8, saturation: 1.2 } });
    const mask = new ImageMask('data:image/svg+xml,%3Csvg/%3E', 'contain');
    const engine = styleFor({ material, mask }, ctx);
    const dom = compileStyleToReactCss({ material, mask }, ctx);

    expect(engine.shader?.customShapeAlpha).toBe(true);
    expect(engine.shader?.params.slice(0, 3)).toEqual([12, 0.5, 0.5]);
    expect(dom.shaderBackdrop?.customShapeAlpha).toBe(true);
    expect(dom.shaderBackdrop?.params.slice(0, 3)).toEqual([12, 0.5, 0.5]);
    expect(dom.shaderBackdrop?.colors[0]?.[0]).toBeCloseTo(56 / 255, 3);
    expect(dom.shaderBackdrop?.colors[0]?.[3]).toBeCloseTo(0.25, 3);
    expect(dom.shaderBackdrop?.blurRadius).toBe(8);
    expect(dom.style.maskImage).toBe('url("data:image/svg+xml,%3Csvg/%3E")');
    expect(dom.style.maskSize).toBe('contain');
    expect(dom.style.maskRepeat).toBe('no-repeat');
  });
});

it('selects perimeter optics only on panels and flat vibrancy on menus', () => {
  const ctx = createContext();
  const material = createGlassSurfaceMaterial(ctx.theme);
  expect(compileStyleToReactCss({ material }, ctx).shaderBackdrop?.params[13]).toBe(1);
  expect(styleFor({ material }, ctx).liquidGlass).toMatchObject({
    perimeter: true,
    nativeRim: false,
    edgeHighlight: 0,
    specularDial: 0,
  });
  const sidebar = createGlassSurfaceMaterial(ctx.theme, { variant: 'sidebar' });
  expect(
    compileStyleToReactCss({ material: sidebar }, ctx).shaderBackdrop?.liquidGlass,
  ).toMatchObject({
    perimeter: true,
    nativeRim: false,
    edgeHighlight: 0,
    specularDial: 0,
  });
  expect(
    compileStyleToReactCss({ material: createLensMaterial(ctx.theme, {}) }, ctx).shaderBackdrop
      ?.params[13],
  ).toBe(0);
  const popup = createGlassSurfaceMaterial(ctx.theme, { variant: 'menu' });
  expect(styleFor({ material: popup }, ctx).liquidGlass).toBeUndefined();
  expect(popup).toMatchObject({ kind: 'backdrop' });
  expect(
    createGlassSurfaceMaterial(ctx.theme, { variant: 'menu', reducedTransparency: true }),
  ).toMatchObject({ kind: 'solid' });
});
