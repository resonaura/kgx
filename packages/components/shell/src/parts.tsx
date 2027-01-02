/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import {
  colorToken,
  corners,
  ImageMask,
  insets,
  mixColor,
  px,
  rgba,
  type ColorValue,
  LIQUID_GLASS_RECIPES,
  shellGlassControls,
  LiquidGlassMaterial,
  ShaderMaterial,
  SolidMaterial,
  superellipseToContinuousRadiusRatio,
} from '@kgx/ir';
import { UNIFIED_ICON_SQUIRCLE_PATH } from '@kgx/icons';
import { resolveColorToCss } from '@kgx/host';
import { Box, GlassRim, Image, Text, useKgxUi, VectorGraphic } from '@kgx/ui';

/** Custom glass silhouette filling the icon square instead of the default rounded tile. */
export interface IconGlassShape {
  readonly id: string;
  readonly wgsl: string;
  readonly maskSrc: string;
  /** Optional tint override (e.g. for Tinted icon mode on translucent glass icons). */
  readonly tintColor?: ColorValue;
  readonly tintOpacity?: number;
  /**
   * When > 0, the shader derives its luminous tint per-pixel from live backdrop chroma,
   * staying crisp neutral monochrome over dark/gray windows and lifting local colour organically.
   */
  readonly adaptiveChroma?: number;
}

/** A picture with what a picture cannot do: the glass below it, and what moves above it. */
export interface IconPicture {
  readonly src: string;
  /** The same without what is too fine for a few points, for the rows of lists and menus. */
  readonly small?: string;
  /** Its ground lets through what is behind: the glass of KGX lies there. */
  readonly glass?: boolean;
  /** Optional custom silhouette for the glass plate behind unframed icons such as Trash. */
  readonly glassShape?: IconGlassShape;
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

/** Up to how many points across an icon goes without its finest parts. */
const SMALL_ICON = 24;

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
const iconBacking = shellGlassControls(GLASS);

/**
 * The radius of the plate of an icon this large, for `corners` of a superellipse: that curve needs
 * a larger one than the continuous corner of the icon to lie on it.
 */
export const iconCorner = (size: number): number =>
  (size * ICON_TILE.part * ICON_TILE.radius) / superellipseToContinuousRadiusRatio();

/** The glass of one icon. It bends what is behind the icon, wherever that lies. */
const defaultIconGlassCache = new WeakMap<object, Map<number, LiquidGlassMaterial>>();

function cachedDefaultIconGlass(
  theme: ReturnType<typeof useKgxUi>['theme'],
  bevelWidth: number,
): LiquidGlassMaterial {
  const bucket = Math.round(bevelWidth * 2) / 2;
  let byBevel = defaultIconGlassCache.get(theme);
  if (!byBevel) {
    byBevel = new Map();
    defaultIconGlassCache.set(theme, byBevel);
  }
  let mat = byBevel.get(bucket);
  if (!mat) {
    mat = new LiquidGlassMaterial({
      perimeter: true,
      blurRadius: iconBacking.blurRadius,
      refractionStrength: GLASS.refractionStrength,
      chromaticDispersion: GLASS.dispersion,
      saturation: GLASS.saturation,
      ior: GLASS.ior,
      bevelWidth: bucket,
      tintColor: theme.color('glassClear'),
      tintOpacity: iconBacking.tintOpacity,
      rimPreset: 'none',
    });
    byBevel.set(bucket, mat);
  }
  return mat;
}

export const IconGlass = React.memo(function IconGlass({
  size,
  bevelSize = size,
  left,
  top,
  shape,
}: {
  readonly size: number;
  /** Optional resting size used to keep bevelWidth uniform across a single GPU shader batch. */
  readonly bevelSize?: number;
  readonly left?: number;
  readonly top?: number;
  readonly shape?: IconGlassShape;
}) {
  const { theme, viewport } = useKgxUi();
  const { reducedTransparency } = viewport;
  const { blurRadius } = iconBacking;
  const bevelWidth = Math.max(4, Math.min(28, bevelSize * 0.17));
  const material = React.useMemo(() => {
    if (reducedTransparency) return new SolidMaterial(theme.color('surfaceElevated'));
    const tintColor = theme.color('glassClear');
    if (shape) {
      const adaptiveChroma = shape.adaptiveChroma ?? 0;
      const shapeTint = shape.tintColor ?? tintColor;
      const shapeTintOpacity = shape.tintOpacity ?? 0.06;
      const backdrop = {
        blurRadius,
        saturation: GLASS.saturation,
        vibrancy: 'regular' as const,
        // Keep CSS fallback neutral when per-pixel adaptive chroma is enabled so non-WGSL
        // fallbacks never paint static wallpaper colour over a window sliding behind the icon.
        tintColor: adaptiveChroma > 0 ? tintColor : shapeTint,
        tintOpacity: adaptiveChroma > 0 ? 0.08 : shapeTintOpacity,
      };
      return new ShaderMaterial(
        [
          {
            id: shape.id,
            stage: 'backdrop',
            samplesBackdrop: true,
            customShapeAlpha: true,
            uniforms: {
              bevelWidth: { type: 'f32', value: bevelWidth },
              ior: { type: 'f32', value: GLASS.ior },
              refractionStrength: { type: 'f32', value: GLASS.refractionStrength },
              dispersion: { type: 'f32', value: GLASS.dispersion },
              saturation: { type: 'f32', value: GLASS.saturation },
              tintOpacity: { type: 'f32', value: shapeTintOpacity },
              adaptiveChroma: { type: 'f32', value: adaptiveChroma },
              tintColor: { type: 'color', value: shapeTint },
            },
            targets: { wgsl: shape.wgsl },
            fallbackBackdrop: backdrop,
          },
        ],
        { backdrop },
      );
    }
    return cachedDefaultIconGlass(theme, bevelWidth);
  }, [theme, reducedTransparency, bevelWidth, blurRadius, shape]);
  if (shape && reducedTransparency) return null;
  const edge = shape ? 0 : (size * (1 - ICON_TILE.part)) / 2;
  const span = shape ? size : size * ICON_TILE.part;
  return (
    <Box
      dataKind="icon-glass"
      style={{
        layout: {
          position: 'absolute',
          ...(left === undefined || top === undefined
            ? { inset: insets(edge) }
            : {
                inset: { left: px(left + edge), top: px(top + edge) },
                width: px(span),
                height: px(span),
              }),
        },
        pointerEvents: 'none',
        ...(shape
          ? { mask: new ImageMask(shape.maskSrc, 'contain') }
          : { corners: corners(iconCorner(size), 'superellipse', 1.4) }),
        material,
      }}
    />
  );
});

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

/** Foreground, live content and rim stay together even when the dock paints the plate below. */
export function Picture({
  icon,
  name,
  size,
  opacity,
  separate = false,
}: {
  readonly icon: IconPicture;
  readonly name: string;
  readonly size: number;
  readonly opacity?: number;
  readonly separate?: boolean;
}): React.ReactElement {
  const { glass = false, glassShape, rim = glass, live } = icon;
  const src = size <= SMALL_ICON ? (icon.small ?? icon.src) : icon.src;
  return (
    <Box
      ariaHidden
      style={{
        layout: { position: 'relative', width: px(size), height: px(size), flexShrink: 0 },
        pointerEvents: 'none',
        ...(opacity === undefined ? {} : { opacity }),
      }}
    >
      {glass && !separate && <IconGlass size={size} shape={glassShape} />}
      {src.length > 0 && (
        <Box style={{ layout: { position: 'absolute', inset: insets(0) } }}>
          <AppIcon icon={src} name={name} size={size} />
        </Box>
      )}
      {live?.(size)}
      {rim && <IconRim size={size} glass={glass} />}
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
  const { viewport } = useKgxUi();
  // Fade in smoothly only when an icon arrives asynchronously after a LetterTile placeholder,
  // never flashing cached icons that were already present on first mount.
  const sawPlaceholderRef = React.useRef(icon === undefined);
  const fadeIn =
    !viewport.reducedMotion && icon !== undefined && sawPlaceholderRef.current;

  if (icon !== undefined && typeof icon !== 'string' && !React.isValidElement(icon)) {
    const picture = <Picture icon={icon} name={name} size={size} opacity={opacity} />;
    return fadeIn ? (
      <Box
        motion={{
          initial: { opacity: 0, scale: 0.94 },
          animate: { opacity: 1, scale: 1 },
          durationMs: 180,
          ease: [0.22, 1, 0.36, 1],
        }}
        style={{ layout: { width: px(size), height: px(size), flexShrink: 0 }, pointerEvents: 'none' }}
      >
        {picture}
      </Box>
    ) : (
      picture
    );
  }
  if (typeof icon === 'string') {
    const img = (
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
    return fadeIn ? (
      <Box
        motion={{
          initial: { opacity: 0, scale: 0.94 },
          animate: { opacity: 1, scale: 1 },
          durationMs: 180,
          ease: [0.22, 1, 0.36, 1],
        }}
        style={{ layout: { width: px(size), height: px(size), flexShrink: 0 }, pointerEvents: 'none' }}
      >
        {img}
      </Box>
    ) : (
      img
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
