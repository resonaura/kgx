/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import {
  colorToken,
  corners,
  insets,
  mixColor,
  px,
  rgba,
  type ColorValue,
  LIQUID_GLASS_RECIPES,
  LiquidGlassMaterial,
  SolidMaterial,
  superellipseToContinuousRadiusRatio,
} from '@kgx/ir';
import { UNIFIED_ICON_SQUIRCLE_PATH } from '@kgx/icons';
import { resolveColorToCss } from '@kgx/host';
import { Box, GlassRim, Image, Text, useKgxUi, VectorGraphic } from '@kgx/ui';

/** A picture with what a picture cannot do: the glass below it, and what moves above it. */
export interface IconPicture {
  readonly src: string;
  /** Its ground lets through what is behind: the glass of KGX lies there. */
  readonly glass?: boolean;
  /** The picture has no light on its edge: the rim of KGX lies on it, as it does on glass. */
  readonly rim?: boolean;
  /** Such as the hands of a clock or the date of today, for an icon of this many points. */
  readonly live?: (size: number) => React.ReactElement;
}

/** A picture's address (a finished icon, such as one of `@kgx/icons`), or something drawn. */
export type ShellIcon = string | IconPicture | React.ReactElement;

const HUES = ['hueBlue', 'hueTeal', 'hueGreen', 'hueOrange', 'hueRose', 'hueViolet'] as const;

const hueOf = (name: string): ColorValue => {
  let sum = 0;
  for (const letter of name) sum = (sum * 31 + (letter.codePointAt(0) ?? 0)) >>> 0;
  return colorToken(HUES[sum % HUES.length] ?? 'hueBlue');
};

/** What the tile of an icon takes of its canvas, and its corners, as the icon engine makes them. */
export const ICON_TILE = { part: 0.9, radius: 0.26 } as const;

/** A coloured tile in the shape of the icon engine, with a letter. */
function LetterTile({ name, size }: { readonly name: string; readonly size: number }) {
  const { theme } = useKgxUi();
  return (
    <>
      <Box style={{ layout: { position: 'absolute', inset: insets(0) } }}>
        <VectorGraphic
          viewWidth={1024}
          viewHeight={1024}
          width={size}
          height={size}
          preserveColors
          paths={[
            {
              d: UNIFIED_ICON_SQUIRCLE_PATH,
              fill: resolveColorToCss(mixColor(hueOf(name), rgba(0, 0, 0), 0.12), theme, false),
            },
          ]}
        />
      </Box>
      <Text
        style={{
          layout: { position: 'relative' },
          typography: { size: size * 0.44, weight: 600, lineHeight: 1, color: rgba(255, 255, 255) },
        }}
      >
        {[...name.trim()][0]?.toUpperCase() ?? '?'}
      </Text>
    </>
  );
}

const GLASS = LIQUID_GLASS_RECIPES.appIcons;

/**
 * The radius of the plate of an icon this large, for `corners` of a superellipse: that curve needs
 * a larger one than the continuous corner of the icon to lie on it.
 */
export const iconCorner = (size: number): number =>
  (size * ICON_TILE.part * ICON_TILE.radius) / superellipseToContinuousRadiusRatio();

/** The glass of one icon. It bends what is behind the icon, wherever that lies. */
function IconGlass({ size }: { readonly size: number }) {
  const { theme, viewport } = useKgxUi();
  const { reducedTransparency } = viewport;
  const material = React.useMemo(
    () =>
      reducedTransparency
        ? new SolidMaterial(theme.color('surfaceElevated'))
        : new LiquidGlassMaterial({
            blurRadius: GLASS.maxBlurRadius ?? GLASS.blurRadius,
            refractionStrength: GLASS.refractionStrength,
            chromaticDispersion: GLASS.dispersion,
            saturation: GLASS.saturation,
            ior: GLASS.ior,
            bevelWidth: Math.max(4, Math.min(28, size * 0.17)),
            tintColor: theme.color('glassClear'),
            tintOpacity: 0.06,
            rimPreset: 'none',
          }),
    [theme, reducedTransparency, size],
  );
  const edge = (size * (1 - ICON_TILE.part)) / 2;
  return (
    <Box
      dataKind="icon-glass"
      style={{
        layout: { position: 'absolute', inset: insets(edge) },
        corners: corners(iconCorner(size), 'superellipse', 1.4),
        material,
      }}
    />
  );
}

/** An icon is no pane of glass: it only catches a little of the light that glass does. */
const RIM = { glass: 0.5, solid: 0.25 } as const;

/** The rim of KGX along the edge of the plate of an icon, above all that is on it. */
function IconRim({ size, glass }: { readonly size: number; readonly glass: boolean }) {
  const edge = (size * (1 - ICON_TILE.part)) / 2;
  return (
    <Box dataKind="icon-rim" style={{ layout: { position: 'absolute', inset: insets(edge) } }}>
      <GlassRim
        preset="control"
        continuous
        radiusPx={iconCorner(size)}
        opacity={RIM[glass ? 'glass' : 'solid']}
      />
    </Box>
  );
}

/** The icon of a program, or its first letter on a coloured tile while there is none. */
export function AppIcon({
  icon,
  name,
  size,
  opacity,
}: {
  readonly icon?: ShellIcon;
  readonly name: string;
  readonly size: number;
  readonly opacity?: number;
}): React.ReactElement {
  if (icon !== undefined && typeof icon !== 'string' && !React.isValidElement(icon)) {
    const { src, glass = false, rim = glass, live } = icon;
    return (
      <Box
        ariaHidden
        style={{
          layout: { position: 'relative', width: px(size), height: px(size), flexShrink: 0 },
          pointerEvents: 'none',
          ...(opacity === undefined ? {} : { opacity }),
        }}
      >
        {glass && <IconGlass size={size} />}
        <Box style={{ layout: { position: 'absolute', inset: insets(0) } }}>
          <AppIcon icon={src} name={name} size={size} />
        </Box>
        {live?.(size)}
        {rim && <IconRim size={size} glass={glass} />}
      </Box>
    );
  }
  if (typeof icon === 'string') {
    return (
      <Image
        src={icon}
        alt=""
        ariaHidden
        objectFit="contain"
        style={{
          layout: { width: px(size), height: px(size), flexShrink: 0 },
          pointerEvents: 'none',
          ...(opacity === undefined ? {} : { opacity }),
        }}
      />
    );
  }
  return (
    <Box
      ariaHidden
      style={{
        layout: {
          position: 'relative',
          width: px(size),
          height: px(size),
          flexShrink: 0,
          display: 'flex',
          direction: 'row',
          alignItems: 'center',
          justifyContent: 'center',
        },
        pointerEvents: 'none',
        ...(opacity === undefined ? {} : { opacity }),
      }}
    >
      {icon ?? <LetterTile name={name} size={size} />}
    </Box>
  );
}

/** Moves the keyboard to an element of whatever host drew it. */
export function focusNode(node: unknown): void {
  if (typeof node !== 'object' || node === null || !('focus' in node)) return;
  if (typeof node.focus === 'function') node.focus({ preventScroll: true });
}

/** Elements by the id of what they stand for, with refs that stay the same between renders. */
export class NodeMap {
  private readonly nodes = new Map<string, unknown>();
  private readonly refs = new Map<string, (node: unknown) => void>();

  ref(id: string): (node: unknown) => void {
    const known = this.refs.get(id);
    if (known) return known;
    const ref = (node: unknown): void => {
      if (node) this.nodes.set(id, node);
      else this.nodes.delete(id);
    };
    this.refs.set(id, ref);
    return ref;
  }

  focus(id: string | undefined): void {
    if (id !== undefined) focusNode(this.nodes.get(id));
  }
}
