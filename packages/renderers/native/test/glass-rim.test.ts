/*
 * KazumiGX.
 * Copyright © 2026 Andrii Vynohradov. All rights reserved.
 * Licensed under the Apache License, Version 2.0; see LICENSE.
 * SPDX-License-Identifier: Apache-2.0.
 */

import * as React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import {
  COMPILED_GLASS_RIM_WGSL,
  GLASS_RIM_PRESETS,
  GlassRim,
  KgxUiProvider,
  LiquidGlassMaterial,
  SegmentedControl,
  compileStyleToReactCss,
  corners,
  createDefaultShaderRegistry,
  createKgxUiTheme,
  evaluateGlassRimIntensity,
  evaluateGlassRimSdf,
  mixColor,
  renderGlassRimNineSlice,
  resolveColorToSrgb,
  rgba,
  transparentColor,
} from './support/index.js';
import { createLensMaterial } from '@kgx/theme-mizu/controls';
import { KgxGlassRim } from '../src/glass-rim.js';
import { renderProgressiveBlur, renderVariableBlur } from '../src/progressive-blur.js';
import { styleFor } from '../src/style.js';
import type { RenderContext } from '@kgx/host';

function testRenderContext(overrides: Partial<RenderContext['viewport']> = {}): RenderContext {
  return {
    theme: createKgxUiTheme('dark'),
    viewport: {
      width: 1280,
      height: 800,
      dpr: 2,
      reducedMotion: false,
      reducedTransparency: false,
      highContrast: false,
      ...overrides,
    },
    shaderRegistry: createDefaultShaderRegistry(),
  };
}

describe('shared analytical Glass Rim lighting engine', () => {
  it('follows the round corner of a capsule and the continuous one of a card', () => {
    const paramsOf = (props: Parameters<typeof KgxGlassRim>[0]['props']): readonly number[] => {
      const rim = KgxGlassRim({ props: { radiusPx: 18, ...props }, context: testRenderContext() });
      if (!rim) throw new Error('expected a rim');
      return (rim.props as { style: { shader: { params: number[] } } }).style.shader.params;
    };
    const round = paramsOf({ preset: 'pill', continuous: false });
    const continuous = paramsOf({ preset: 'pill', continuous: true });
    expect(round).not.toEqual(continuous);
    expect(paramsOf({ preset: 'pill' })).toEqual(round);
    expect(paramsOf({ preset: 'card' })).toEqual(paramsOf({ preset: 'card', continuous: true }));
  });

  it('evaluates supercircle SDF and dual-band specular + diffuse intensity', () => {
    const inside = evaluateGlassRimSdf(0, -19.5, 40, 20, 12);
    expect(inside.distance).toBeLessThan(0);
    expect(Math.abs(inside.normalY)).toBeGreaterThan(0.95);
    const crest = evaluateGlassRimIntensity(0.5, inside.normalY, 0.5);
    const diffuse = evaluateGlassRimIntensity(4.0, inside.normalY, 0.5);
    const deep = evaluateGlassRimIntensity(12.0, inside.normalY, 0.5);
    expect(crest).toBeGreaterThan(diffuse);
    expect(diffuse).toBeGreaterThan(0);
    expect(deep).toBe(0);
  });

  it('rasterizes symmetric 9-slice rim textures across all 7 presets', () => {
    expect(GLASS_RIM_PRESETS).toHaveLength(7);
    const raster = renderGlassRimNineSlice({ radius: 25, scale: 2, isDark: true });
    const midX = Math.floor(raster.width / 2);
    const topAlpha = raster.pixels[midX * 4 + 3] ?? 0;
    const bottomAlpha = raster.pixels[((raster.height - 1) * raster.width + midX) * 4 + 3] ?? 0;
    const centerAlpha =
      raster.pixels[(Math.floor(raster.height / 2) * raster.width + midX) * 4 + 3] ?? 0;
    expect(topAlpha).toBeGreaterThan(60);
    expect(bottomAlpha).toBe(topAlpha);
    expect(centerAlpha).toBe(0);

    const roundPill = renderGlassRimNineSlice({
      radius: 22,
      scale: 2,
      isDark: true,
      roundCorner: true,
    });
    expect(roundPill.sliceXPts).toBe(22);
    expect(roundPill.sliceYPts).toBe(22);
    // Corner pixel of a true circular r=22 arc stays transparent outside the circle
    const cornerAlpha = roundPill.pixels[3] ?? 0;
    expect(cornerAlpha).toBe(0);
  });

  it('renders DOM GlassRim for neutral, tinted, multi-color effects and suppresses under reducedTransparency', () => {
    const neutral = renderToStaticMarkup(
      React.createElement(
        KgxUiProvider,
        { mode: 'dark' },
        React.createElement(GlassRim, { preset: 'card', opacity: 0.56 }),
      ),
    );
    expect(neutral).toContain('data-kgx-glass-rim="card"');
    expect(neutral).toContain('data-rim-mode="neutral"');
    expect(neutral).toContain('var(--glass-rim-card)');

    const tinted = renderToStaticMarkup(
      React.createElement(
        KgxUiProvider,
        { mode: 'dark' },
        React.createElement(GlassRim, {
          preset: 'card',
          opacity: 0.76,
          tintColor: rgba(255, 204, 46),
        }),
      ),
    );
    expect(tinted).toContain('data-rim-mode="tint"');
    expect(tinted).toContain('mix-blend-mode:screen');

    const effect = renderToStaticMarkup(
      React.createElement(
        KgxUiProvider,
        { mode: 'dark' },
        React.createElement(GlassRim, {
          preset: 'card',
          opacity: 0.82,
          effectColors: [rgba(0, 229, 160), rgba(56, 189, 248), rgba(168, 85, 247)],
          effectMotion: 'aurora',
        }),
      ),
    );
    expect(effect).toContain('data-rim-mode="effect"');

    const suppressed = renderToStaticMarkup(
      React.createElement(
        KgxUiProvider,
        { mode: 'dark', reducedTransparency: true },
        React.createElement(GlassRim, { preset: 'card' }),
      ),
    );
    expect(suppressed).not.toContain('data-kgx-glass-rim');
  });

  it('keeps every progressive blur tier independent of the clock while sampling the scene', () => {
    const blur = renderProgressiveBlur(
      { maxRadius: 20, start: 0.1, style: {} },
      testRenderContext(),
    );
    const { children } = blur.props as { children: React.ReactElement[] };
    expect(children).toHaveLength(3);
    for (const tier of children) {
      expect(tier.props).toMatchObject({ style: { shader: { samplesBackdrop: true, time: 0 } } });
    }
  });

  it('packs 6 feathered variable blur tiers sampling the scene backdrop via haus.variable-blur.v1', () => {
    const halo = renderVariableBlur(
      {
        maxRadius: 28,
        spread: 108,
        cornerRadius: 28,
        bleed: { left: 108, top: 28, right: 0, bottom: 92 },
        scrimOpacity: 0.12,
        style: {},
      },
      testRenderContext(),
    );
    const { children } = halo.props as { children: React.ReactElement[] };
    expect(children).toHaveLength(6);
    for (const tier of children) {
      expect(tier.props).toMatchObject({
        style: {
          shader: {
            label: 'haus.variable-blur.v1',
            samplesBackdrop: true,
            time: 0,
          },
        },
      });
    }
  });

  it('packs KazumiGX glass-rim.wgsl uniforms and animated flag cleanly', () => {
    expect(COMPILED_GLASS_RIM_WGSL).toContain('fn shade(input: ShaderInput)');
    const ctx = testRenderContext();
    const neutralEl = KgxGlassRim({ props: { preset: 'card', opacity: 0.56 }, context: ctx });
    expect(neutralEl).not.toBeNull();
    if (!neutralEl) throw new Error('expected neutral element');
    const neutralShader = (
      neutralEl.props as {
        style: { shader: { animated: boolean; samplesBackdrop: boolean; params: number[] } };
      }
    ).style.shader;
    expect(neutralShader.samplesBackdrop).toBe(false);
    expect(neutralShader.animated).toBe(false);
    expect(neutralShader).toHaveProperty('time', 0);
    expect(neutralShader.params[5]).toBe(0);

    const fxEl = KgxGlassRim({
      props: {
        preset: 'card',
        opacity: 0.82,
        effectColors: [rgba(255, 100, 50), rgba(50, 200, 255), rgba(180, 90, 255)],
        effectMotion: 'rainbow',
      },
      context: ctx,
    });
    if (!fxEl) throw new Error('expected fx element');
    const fxShader = (
      fxEl.props as { style: { shader: { animated: boolean; params: number[]; colors: string[] } } }
    ).style.shader;
    expect(fxShader.animated).toBe(true);
    expect(fxShader).not.toHaveProperty('time');
    expect(fxShader.params[5]).toBe(2);
    expect(fxShader.params[6]).toBe(3);
    expect(fxShader.colors).toHaveLength(3);

    const reducedCtx = testRenderContext({ reducedMotion: true });
    const reducedEl = KgxGlassRim({
      props: {
        preset: 'card',
        effectColors: [rgba(255, 100, 50), rgba(50, 200, 255), rgba(180, 90, 255)],
        effectMotion: 'rainbow',
      },
      context: reducedCtx,
    });
    if (!reducedEl) throw new Error('expected reduced element');
    const reducedShader = (
      reducedEl.props as { style: { shader: { animated: boolean; params: number[] } } }
    ).style.shader;
    expect(reducedShader.animated).toBe(false);
    expect(reducedShader).toHaveProperty('time', 0);
    expect(reducedShader.params[9]).toBe(1);
  });

  it('disables shader-embedded Liquid Glass rim when rimPreset is none so explicit GlassRim never doubles', () => {
    const ctx = testRenderContext();
    const managedGlass = new LiquidGlassMaterial({
      blurRadius: 16,
      refractionStrength: 16,
      chromaticDispersion: 0.55,
      rimPreset: 'none',
    });
    expect(managedGlass.toIR().rimLighting).toBeUndefined();
    const managedStyle = styleFor({ material: managedGlass }, ctx);
    expect(managedStyle.liquidGlass?.nativeRim).toBe(false);
    expect(managedStyle.liquidGlass?.specularDial).toBe(0);
    expect(managedStyle.liquidGlass?.edgeHighlight).toBe(0);
    expect(managedStyle.liquidGlass?.darkenedEdge).toBe(0);

    const standaloneGlass = new LiquidGlassMaterial({
      blurRadius: 16,
      refractionStrength: 16,
      rimPreset: 'card',
    });
    expect(standaloneGlass.toIR().rimLighting?.preset).toBe('card');
    const standaloneStyle = styleFor({ material: standaloneGlass }, ctx);
    expect(standaloneStyle.liquidGlass?.nativeRim).toBe(true);
    expect(standaloneStyle.liquidGlass?.specularDial).toBeGreaterThan(0);
    expect(standaloneStyle.liquidGlass?.edgeHighlight).toBeGreaterThan(0);
  });

  it('renders interactive lenses with zero blur (pure distortion) and aligns capsule vs superellipse corners without double rims', () => {
    const ctx = testRenderContext();
    const lens = createLensMaterial(ctx.theme, { magnification: 1.06, bevelWidth: 12 });
    const capsuleLensStyle = styleFor({ material: lens, corners: corners(999, 'round') }, ctx);
    expect(capsuleLensStyle.liquidGlass?.blurRadius).toBe(0);
    expect(capsuleLensStyle.liquidGlass?.refractionStrength).toBeGreaterThan(0);
    expect(capsuleLensStyle.liquidGlass?.magnification).toBe(1.06);
    expect(capsuleLensStyle.liquidGlass?.bevelWidth).toBe(12);
    expect(capsuleLensStyle.cornerSmoothing).toBe(0);

    const superellipseLensStyle = styleFor(
      { material: lens, corners: corners(26, 'superellipse', 1.4) },
      ctx,
    );
    expect(superellipseLensStyle.cornerSmoothing).toBe(1);

    const domLens = compileStyleToReactCss({ material: lens, corners: corners(999, 'round') }, ctx);
    expect(domLens.shaderBackdrop?.shaderId).toBe('haus.liquid-glass.v1');
    expect(domLens.shaderBackdrop?.samplesBackdrop).toBe(true);
    expect(domLens.shaderBackdrop?.blurRadius).toBe(0);
    expect(domLens.shaderBackdrop?.wgsl).toContain('fn shade(input: ShaderInput)');
    expect(domLens.style.backdropFilter).not.toContain('blur(');

    const segmentedHtml = renderToStaticMarkup(
      React.createElement(
        KgxUiProvider,
        { mode: 'dark' },
        React.createElement(SegmentedControl, {
          value: 'day',
          items: [
            { value: 'day', label: 'Day' },
            { value: 'week', label: 'Week' },
          ],
        }),
      ),
    );
    expect(segmentedHtml).toContain('--glass-rim-capsule');
    expect(segmentedHtml).not.toContain('--glass-rim-pill)');
  });

  it('mixes colors with transparent using CSS Color 5 premultiplied alpha', () => {
    const theme = createKgxUiTheme('dark');
    expect(
      resolveColorToSrgb(mixColor(transparentColor, rgba(255, 204, 46, 1), 0.25), theme),
    ).toEqual([255, 204, 46, 0.25]);
    expect(
      resolveColorToSrgb(mixColor(transparentColor, rgba(245, 245, 245, 1), 0.09), theme),
    ).toEqual([245, 245, 245, 0.09]);
  });
});
