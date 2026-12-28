/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { describe, expect, it } from 'vitest';
import { createKgxUiTheme } from '@kgx/ui';
import {
  BackdropMaterial,
  GradientMaterial,
  ShaderMaterial,
  SolidMaterial,
  UiNode,
  corners,
  createDefaultShaderRegistry,
  insets,
  pct,
  px,
  rgba,
  type UiStyleSpec,
} from '@kgx/ir';
import type { RenderContext } from '@kgx/host';
import { ReactNativeRenderer } from '@kgx/renderer-mobile/compilers';
import { styleFor } from '../../src/style.js';

function makeContext(
  overrides?: Partial<RenderContext['viewport']> & {
    readonly dark?: boolean;
    readonly selectionColor?: RenderContext['selectionColor'];
  },
): RenderContext {
  return {
    theme: createKgxUiTheme(overrides?.dark ? 'dark' : 'light'),
    viewport: {
      width: overrides?.width ?? 1440,
      height: overrides?.height ?? 900,
      dpr: overrides?.dpr ?? 2,
      reducedMotion: overrides?.reducedMotion ?? false,
      reducedTransparency: overrides?.reducedTransparency ?? false,
      highContrast: overrides?.highContrast ?? false,
    },
    shaderRegistry: createDefaultShaderRegistry(),
    ...(overrides?.selectionColor !== undefined
      ? { selectionColor: overrides.selectionColor }
      : {}),
  };
}

describe('direct native styleFor compilation and WeakMap caching', () => {
  it('matches ReactNativeRenderer base layout, typography, corners, borders, and opacity', () => {
    const ctx = makeContext();
    const spec: UiStyleSpec = {
      layout: {
        direction: 'row',
        wrap: 'wrap',
        alignItems: 'start',
        justifyContent: 'between',
        gap: px(8),
        rowGap: px(4),
        columnGap: px(12),
        width: pct(100),
        minWidth: px(120),
        maxWidth: px(800),
        height: px(48),
        padding: insets(6, 12, 8, 16),
        margin: insets(2, 4, 6, 8),
        position: 'absolute',
        inset: { top: px(10), right: px(20), bottom: px(30), left: px(40) },
        overflow: 'auto',
        alignSelf: 'end',
        flexGrow: 1,
        flexShrink: 0,
        aspectRatio: 1.5,
      },
      typography: {
        fontFamily: 'mono',
        size: 13,
        lineHeight: 1.4,
        weight: 600,
        italic: true,
        decoration: 'underline',
        letterSpacing: 0.05,
        align: 'center',
        color: rgba(24, 30, 40, 0.9),
      },
      corners: corners(10, 'round'),
      border: {
        width: 1,
        style: 'dotted',
        color: rgba(100, 110, 120),
        sides: { top: { width: 2, color: rgba(255, 0, 0) } },
      },
      material: new SolidMaterial(rgba(30, 40, 50, 0.85)),
      opacity: 0.92,
    };

    const rn = new ReactNativeRenderer().render(
      new UiNode({ kind: 'box', style: spec }),
      ctx,
    ).style;
    const desc = styleFor(spec, ctx);

    expect(desc.flexDirection).toBe(rn.flexDirection);
    expect(desc.flexWrap).toBe(rn.flexWrap);
    expect(desc.alignItems).toBe(rn.alignItems);
    expect(desc.justifyContent).toBe(rn.justifyContent);
    expect(desc.gap).toBe(rn.gap);
    expect(desc.rowGap).toBe(rn.rowGap);
    expect(desc.columnGap).toBe(rn.columnGap);
    expect(desc.width).toBe(rn.width);
    expect(desc.minWidth).toBe(rn.minWidth);
    expect(desc.maxWidth).toBe(rn.maxWidth);
    expect(desc.height).toBe(rn.height);
    expect(desc.paddingTop).toBe(rn.paddingTop);
    expect(desc.paddingRight).toBe(rn.paddingRight);
    expect(desc.paddingBottom).toBe(rn.paddingBottom);
    expect(desc.paddingLeft).toBe(rn.paddingLeft);
    expect(desc.marginTop).toBe(rn.marginTop);
    expect(desc.marginRight).toBe(rn.marginRight);
    expect(desc.marginBottom).toBe(rn.marginBottom);
    expect(desc.marginLeft).toBe(rn.marginLeft);
    expect(desc.position).toBe(rn.position);
    expect(desc.top).toBe(rn.top);
    expect(desc.right).toBe(rn.right);
    expect(desc.bottom).toBe(rn.bottom);
    expect(desc.left).toBe(rn.left);
    expect(desc.overflow).toBe(rn.overflow);
    expect(desc.overflowX).toBe('scroll');
    expect(desc.overflowY).toBe('scroll');
    expect(desc.alignSelf).toBe(rn.alignSelf);
    expect(desc.flexGrow).toBe(rn.flexGrow);
    expect(desc.flexShrink).toBe(rn.flexShrink);
    expect(desc.aspectRatio).toBe(rn.aspectRatio);
    expect(desc.fontSize).toBe(rn.fontSize);
    expect(desc.lineHeight).toBe(rn.lineHeight);
    expect(desc.fontWeight).toBe(rn.fontWeight);
    expect(desc.fontStyle).toBe(rn.fontStyle);
    expect(desc.textDecoration).toBe('underline');
    expect(desc.letterSpacing).toBe(rn.letterSpacing);
    expect(desc.textAlign).toBe(rn.textAlign);
    expect(desc.color).toBe(rn.color);
    expect(desc.borderTopLeftRadius).toBe(rn.borderTopLeftRadius);
    expect(desc.borderBottomRightRadius).toBe(rn.borderBottomRightRadius);
    expect(desc.cornerSmoothing).toBe(0);
    expect(desc.borderWidth).toBe(rn.borderWidth);
    expect(desc.borderStyle).toBe('dashed');
    expect(desc.borderColor).toBe(rn.borderColor);
    expect(desc.borderTopWidth).toBe(rn.borderTopWidth);
    expect(desc.borderTopColor).toBe(rn.borderTopColor);
    expect(desc.backgroundColor).toBe(rn.backgroundColor);
    expect(desc.opacity).toBe(rn.opacity);
  });

  it('handles min-content, sticky, display none, responsive overrides, and material fallbacks', () => {
    const narrow = makeContext({ width: 480 });
    const wide = makeContext({ width: 1440 });

    const minContent = styleFor({ layout: { width: { unit: 'min-content' } } }, wide);
    expect(minContent.alignSelf).toBe('flex-start');

    const sticky = styleFor({ layout: { position: 'sticky', inset: { top: px(0) } } }, wide);
    expect(sticky.position).toBe('sticky');
    expect(sticky.top).toBe(0);

    const hidden = styleFor({ layout: { display: 'none', width: px(200) } }, wide);
    expect(hidden.visibility).toBe('hidden');
    expect(hidden.width).toBe(0);
    expect(hidden.height).toBe(0);

    const oneStop = styleFor(
      { material: new GradientMaterial([{ offset: 0, color: rgba(10, 20, 30) }], 90) },
      wide,
    );
    expect(oneStop.backgroundColor).toBe('rgb(10, 20, 30)');

    const shaderFallback = styleFor(
      {
        material: new ShaderMaterial(
          [{ id: 'missing-unregistered-shader', targets: {}, uniforms: {} }],
          { fallbackColor: rgba(70, 80, 90) },
        ),
      },
      wide,
    );
    expect(shaderFallback.backgroundColor).toBe('rgb(70, 80, 90)');

    const responsive: UiStyleSpec = {
      layout: { padding: insets(8) },
      responsive: { lg: { layout: { padding: insets(24) } } },
    };
    expect(styleFor(responsive, narrow).paddingTop).toBe(8);
    expect(styleFor(responsive, wide).paddingTop).toBe(24);
  });

  it('caches identical StyleDesc instances per (RenderContext, UiStyleSpec) pair', () => {
    const light = makeContext({ dark: false });
    const dark = makeContext({ dark: true });
    const reduced = makeContext({ dark: false, reducedTransparency: true });
    const spec: UiStyleSpec = {
      layout: { direction: 'row', gap: px(6) },
      material: new BackdropMaterial({
        blurRadius: 16,
        tintColor: rgba(255, 255, 255, 0.5),
      }),
    };

    const first = styleFor(spec, light);
    const second = styleFor(spec, light);
    expect(second).toBe(first);

    expect(styleFor(undefined, light)).toBe(styleFor(undefined, light));
    expect(styleFor(spec, dark)).not.toBe(first);
    expect(styleFor(spec, reduced).backdropBlur).toBeUndefined();
    expect(styleFor(spec, light).backdropBlur).toBe(16);
  });
});
