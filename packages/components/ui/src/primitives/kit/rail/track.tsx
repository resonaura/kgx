/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import {
  BackdropMaterial,
  colorToken,
  corners,
  GradientMaterial,
  insets,
  LiquidGlassMaterial,
  mixColor,
  px,
  resolvePersistentBarGlass,
  rgba,
  SolidMaterial,
  transparentColor,
  type PersistentBarGlassConfig,
  type UiStyleSpec,
} from '@kgx/ir';
import { SkinRim, type useSkin } from '../../../design/skin.js';
import { createGlassSurfaceMaterial } from '../../../tokens/controls.js';
import { useKgxUi, type KgxUiContextValue } from '../../context.js';
import { Box } from '../../elements.js';
import { GlassWithinContext } from '../controllable.js';

export type TrackSurface = 'segmented' | 'field' | 'floating';
type Skin = ReturnType<typeof useSkin>;

const drop = (alpha: number, offsetY = 1, blurRadius = 4) =>
  [{ offsetX: 0, offsetY, blurRadius, color: rgba(0, 0, 0, alpha) }] as const;

/** Glass of a bar with a page moving under it: clear enough to show it, dense enough to read on. */
function floatingMaterial(
  ctx: KgxUiContextValue,
  liquidGlass: PersistentBarGlassConfig | undefined,
): UiStyleSpec['material'] {
  const dark = ctx.theme.mode === 'dark';
  if (ctx.viewport.reducedTransparency) return new SolidMaterial(colorToken('card'));
  const tintColor = dark ? rgba(20, 20, 21, 0.62) : rgba(250, 250, 250, 0.62);
  if (liquidGlass?.enabled === false) {
    return new BackdropMaterial(
      {
        blurRadius: liquidGlass.blurPx ?? 30,
        saturation: 1.45,
        tintColor,
        tintOpacity: dark ? 0.78 : 0.7,
      },
      { fallbackColor: colorToken('card') },
    );
  }
  const glass = resolvePersistentBarGlass(liquidGlass, dark);
  return new LiquidGlassMaterial({
    tintColor,
    tintOpacity: glass.tintOpacity,
    blurRadius: glass.blurRadius,
    refractionStrength: glass.refractionStrength,
    chromaticDispersion: glass.chromaticDispersion,
    bevelWidth: glass.bevelWidth,
    ior: glass.ior,
    saturation: glass.saturation,
    darkenedEdge: glass.darkenedEdge,
    rimPreset: 'none',
  });
}

/** What a bar of choices is drawn on. Its glass is a sibling of the labels, never their parent. */
export function SegmentsTrack({
  surface,
  skin,
  backdrop,
  bare,
  liquidGlass,
  widthPx,
}: {
  readonly surface: TrackSurface;
  readonly skin: Skin;
  /** Frosted glass under a segmented control that asks for it. */
  readonly backdrop?: UiStyleSpec['material'];
  /** The caller paints the bar itself. */
  readonly bare: boolean;
  readonly liquidGlass?: PersistentBarGlassConfig;
  /** Full width of the choices when the bar scrolls and shows only a part of them. */
  readonly widthPx?: number;
}): React.ReactElement {
  const ctx = useKgxUi();
  const within = React.useContext(GlassWithinContext);
  const dark = ctx.theme.mode === 'dark';
  const floating = surface === 'floating';
  const plain = surface === 'segmented' && !backdrop && !bare;
  const place: NonNullable<UiStyleSpec['layout']> = {
    position: 'absolute',
    inset: widthPx === undefined ? insets(0) : { top: px(0), bottom: px(0), left: px(0) },
    ...(widthPx === undefined ? {} : { width: px(widthPx) }),
    overflow: 'hidden',
  };

  let paint: UiStyleSpec;
  if (floating) {
    paint = {
      material: floatingMaterial(ctx, liquidGlass),
      border: {
        width: 1,
        style: 'solid',
        color: colorToken(ctx.viewport.highContrast ? 'textMuted' : 'materialEdge'),
      },
      shadows: [...drop(dark ? 0.34 : 0.14, 10, 30), ...drop(dark ? 0.22 : 0.08, 2, 6)],
    };
  } else if (surface === 'field') {
    paint = {
      material: createGlassSurfaceMaterial(ctx.theme, {
        variant: within ? 'within' : 'field',
        rimPreset: 'none',
        reducedTransparency: ctx.viewport.reducedTransparency,
      }),
      border: { width: 1, style: 'solid', color: colorToken('materialEdge') },
      shadows: drop(dark ? 0.2 : 0.06, 1, 3),
    };
  } else if (!plain) {
    paint = { material: new SolidMaterial(transparentColor) };
  } else if (dark) {
    paint = {
      material: new GradientMaterial(
        [
          { offset: 0, color: mixColor(transparentColor, colorToken('ink'), 0.11) },
          { offset: 1, color: mixColor(transparentColor, colorToken('ink'), 0.055) },
        ],
        155,
        'linear',
      ),
      shadows: drop(0.12),
    };
  } else {
    paint = { material: new SolidMaterial(colorToken(within ? 'glassWithin' : 'segmentTrack')) };
  }

  return (
    <>
      {backdrop && skin.kind('track') === 'default' && (
        <Box
          ariaHidden
          dataAttrs={{ 'data-kgx-segment-backdrop': 'glass' }}
          style={{
            layout: { position: 'absolute', inset: insets(0), overflow: 'hidden' },
            material: backdrop,
            corners: corners(999, 'round'),
            pointerEvents: 'none',
          }}
        />
      )}
      <Box
        ariaHidden
        style={skin.style('track', {
          layout: place,
          corners: corners(999, 'round'),
          ...paint,
          pointerEvents: 'none',
        })}
      >
        {(surface !== 'segmented' || (dark && plain)) && (
          <SkinRim
            skin={skin}
            preset={floating ? 'dock' : 'pill'}
            radiusPx={floating ? 30 : 999}
            continuous={false}
            opacity={floating ? 0.76 : surface === 'segmented' ? 0.68 : 0.55}
          />
        )}
      </Box>
    </>
  );
}
