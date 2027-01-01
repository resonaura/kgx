/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type {
  CustomShaderDesc,
  LiquidGlassDesc,
  StyleDesc,
  TransformDesc,
  TransformOriginDesc,
} from '@kgx/react';
import {
  normalizeMaskIR,
  normalizeMaterialIR,
  PILL_RADIUS_THRESHOLD,
  resolveStyleForViewport,
  superellipseToContinuousRadiusRatio,
  type BackdropEffect,
  type TransformSpec,
  type UiInteractiveStateStyle,
  type UiStyleSpec,
} from '@kgx/ir';
import {
  resolveColorToCss,
  resolveColorToSrgb,
  resolveSelectionCssColor,
  responsiveWidth,
  solidGlassCss,
  type RenderContext,
} from '@kgx/host';
import { GONE } from './gone.js';
import { resolveShaderBackdrop } from '@kgx/renderer-dom';
import { applyDirectBaseStyle } from './layout/style-base.js';
import { boxOverscroll } from './overscroll.js';

type MutableStyleDesc = { -readonly [K in keyof StyleDesc]: StyleDesc[K] };

interface MaterialResolution {
  readonly clearBackgroundColor?: boolean;
  readonly background?: StyleDesc['background'];
  readonly backgroundColor?: string;
  readonly backdropBlur?: number;
  readonly backdropTone?: StyleDesc['backdropTone'];
  readonly blur?: number;
  readonly cornerSmoothing?: number;
  readonly liquidGlass?: LiquidGlassDesc;
  readonly shader?: CustomShaderDesc;
}

/**
 * KazumiGX natively supports edge-fade masks; gradient masks need a native renderer pass,
 * and custom image silhouettes render through `ShaderMaterial` with `customShapeAlpha: true`.
 */
function resolveMask(spec: UiStyleSpec['mask']): StyleDesc['mask'] {
  const mask = normalizeMaskIR(spec);
  if (mask?.kind !== 'edges') return undefined;
  return {
    ...(mask.top ? { fadeTop: mask.top } : {}),
    ...(mask.bottom ? { fadeBottom: mask.bottom } : {}),
    ...(mask.left ? { fadeLeft: mask.left } : {}),
    ...(mask.right ? { fadeRight: mask.right } : {}),
  };
}

function resolveTransform(spec: TransformSpec | undefined): {
  readonly transform?: TransformDesc;
  readonly transformOrigin?: TransformOriginDesc;
} {
  if (!spec) return {};
  const hasMatrix = spec.matrix !== undefined && spec.matrix.length === 6;
  const hasFields =
    spec.translateX !== undefined ||
    spec.translateY !== undefined ||
    spec.scale !== undefined ||
    spec.scaleX !== undefined ||
    spec.scaleY !== undefined ||
    spec.rotateDeg !== undefined ||
    spec.skewXDeg !== undefined ||
    spec.skewYDeg !== undefined ||
    hasMatrix;
  const transform: TransformDesc | undefined = hasFields
    ? {
        ...(spec.translateX !== undefined ? { translateX: spec.translateX } : {}),
        ...(spec.translateY !== undefined ? { translateY: spec.translateY } : {}),
        ...(spec.scale !== undefined ? { scale: spec.scale } : {}),
        ...(spec.scaleX !== undefined ? { scaleX: spec.scaleX } : {}),
        ...(spec.scaleY !== undefined ? { scaleY: spec.scaleY } : {}),
        ...(spec.rotateDeg !== undefined ? { rotate: spec.rotateDeg } : {}),
        ...(spec.skewXDeg !== undefined ? { skewX: spec.skewXDeg } : {}),
        ...(spec.skewYDeg !== undefined ? { skewY: spec.skewYDeg } : {}),
        ...(hasMatrix && spec.matrix
          ? {
              matrix: [
                spec.matrix[0],
                spec.matrix[1],
                spec.matrix[2],
                spec.matrix[3],
                spec.matrix[4],
                spec.matrix[5],
              ],
            }
          : {}),
      }
    : undefined;
  const transformOrigin: TransformOriginDesc | undefined =
    spec.originX !== undefined || spec.originY !== undefined
      ? { x: spec.originX ?? 0.5, y: spec.originY ?? 0.5 }
      : undefined;
  return { transform, transformOrigin };
}

function scaleKgxCornerRadius(radius: number, ratio: number): number {
  if (radius <= 0 || radius >= PILL_RADIUS_THRESHOLD) return radius;
  return Number((radius * ratio).toFixed(2));
}

function resolveKgxCorners(style: UiStyleSpec | undefined): {
  readonly cornerSmoothing?: number;
  readonly borderTopLeftRadius?: number;
  readonly borderTopRightRadius?: number;
  readonly borderBottomRightRadius?: number;
  readonly borderBottomLeftRadius?: number;
} {
  const c = style?.corners;
  if (!c) return {};
  const maxRadius = Math.max(c.topLeft, c.topRight, c.bottomRight, c.bottomLeft);
  if (c.shape === 'superellipse' && maxRadius > 0 && maxRadius < PILL_RADIUS_THRESHOLD) {
    const ratio = superellipseToContinuousRadiusRatio(c.exponent ?? 1.4);
    return {
      cornerSmoothing: 1,
      borderTopLeftRadius: scaleKgxCornerRadius(c.topLeft, ratio),
      borderTopRightRadius: scaleKgxCornerRadius(c.topRight, ratio),
      borderBottomRightRadius: scaleKgxCornerRadius(c.bottomRight, ratio),
      borderBottomLeftRadius: scaleKgxCornerRadius(c.bottomLeft, ratio),
    };
  }
  return { cornerSmoothing: 0 };
}

function resolveShadows(
  style: UiStyleSpec | undefined,
  context: RenderContext,
): StyleDesc['boxShadow'] {
  const shadows = style?.shadows;
  if (!shadows || shadows.length === 0) return undefined;
  // CSS paints the first shadow on top; KGX paints later inset shadows over earlier ones, so
  // inset shadows go in reverse. Drop shadows keep their order.
  const ordered = [
    ...shadows.filter((shadow) => !shadow.inset),
    ...shadows.filter((shadow) => shadow.inset).reverse(),
  ];
  return ordered.map((shadow) => ({
    offsetX: shadow.offsetX,
    offsetY: shadow.offsetY,
    blurRadius: shadow.blurRadius,
    spreadRadius: shadow.spreadRadius ?? 0,
    color: resolveColorToCss(shadow.color, context.theme, false),
    ...(shadow.inset ? { inset: true } : {}),
  }));
}

function resolveTintCss(
  color: Parameters<typeof resolveColorToSrgb>[0] | undefined,
  opacityOverride: number | undefined,
  context: RenderContext,
): string | undefined {
  if (!color) return undefined;
  const [r, g, b, a] = resolveColorToSrgb(color, context.theme);
  const alpha = opacityOverride !== undefined && a >= 0.99 ? opacityOverride : a;
  return `rgba(${r}, ${g}, ${b}, ${Number(Math.max(0, Math.min(1, alpha)).toFixed(3))})`;
}

/** Colours and optional frosted micro-grain of what is behind the glass. */
function backdropTone({
  saturation = 1,
  brightness = 1,
  contrast = 1,
  noiseOpacity = 0,
}: BackdropEffect): Pick<StyleDesc, 'backdropTone'> {
  return saturation === 1 && brightness === 1 && contrast === 1 && noiseOpacity <= 0
    ? {}
    : {
        backdropTone: {
          saturation,
          brightness,
          contrast,
          ...(noiseOpacity > 0 ? { noise: noiseOpacity } : {}),
        },
      };
}

function resolveMaterial(
  style: UiStyleSpec | undefined,
  context: RenderContext,
): MaterialResolution {
  const material = normalizeMaterialIR(style?.material);
  if (!material) return {};

  switch (material.kind) {
    case 'solid':
      return {
        backgroundColor: resolveColorToCss(material.color, context.theme, false),
        ...(material.blur ? { blur: material.blur.radius } : {}),
      };
    case 'gradient': {
      const srgbStops = material.stops.map((stop) => ({
        position: stop.offset,
        srgb: resolveColorToSrgb(stop.color, context.theme),
      }));
      const stops = srgbStops.map((entry, idx) => {
        const [r, g, b, a] = entry.srgb;
        if (a <= 0.001) {
          const neighbor =
            srgbStops
              .slice(0, idx)
              .reverse()
              .find((s) => s.srgb[3] > 0.001) ??
            srgbStops.slice(idx + 1).find((s) => s.srgb[3] > 0.001);
          const [nr, ng, nb] = neighbor ? neighbor.srgb : [r, g, b];
          return { position: entry.position, color: `rgba(${nr}, ${ng}, ${nb}, 0)` };
        }
        return {
          position: entry.position,
          color:
            a >= 0.999
              ? `rgb(${r}, ${g}, ${b})`
              : `rgba(${r}, ${g}, ${b}, ${Number(a.toFixed(3))})`,
        };
      });
      if (stops.length < 2) {
        return material.stops[0]
          ? { backgroundColor: resolveColorToCss(material.stops[0].color, context.theme, false) }
          : {};
      }
      const gradientBlur =
        material.blur && material.blur.radius > 0 ? material.blur.radius : undefined;
      if (material.gradientType === 'radial') {
        const centerX = material.radial?.centerX ?? 0.5;
        const centerY = material.radial?.centerY ?? 0.5;
        const circle =
          (material.radial?.shape ?? (material.radial ? 'ellipse' : 'circle')) === 'circle';
        // To the farthest corner, as in CSS. The size of the box is known to the engine only.
        const radiusX = material.radial?.radiusX ?? Math.max(centerX, 1 - centerX) * Math.SQRT2;
        const radiusY = material.radial?.radiusY ?? Math.max(centerY, 1 - centerY) * Math.SQRT2;
        return {
          clearBackgroundColor: true,
          ...(gradientBlur !== undefined ? { blur: gradientBlur } : {}),
          background: {
            type: 'radial-gradient',
            stops,
            centerX,
            centerY,
            ...(circle ? { shape: 'circle' as const } : { radiusX, radiusY }),
          },
        };
      }
      return {
        clearBackgroundColor: true,
        ...(gradientBlur !== undefined ? { blur: gradientBlur } : {}),
        background: { type: 'linear-gradient', angle: material.angleDeg, stops },
      };
    }
    case 'blur':
      return {
        clearBackgroundColor: !material.tint,
        backgroundColor: material.tint
          ? resolveTintCss(material.tint, material.opacity, context)
          : undefined,
        blur: material.blur.radius,
      };
    case 'backdrop':
      if (context.viewport.reducedTransparency) {
        return {
          clearBackgroundColor: true,
          backgroundColor: solidGlassCss(
            material.backdrop.tintColor ?? material.fallbackColor,
            context.theme,
          ),
        };
      }
      return {
        clearBackgroundColor: true,
        backgroundColor: resolveTintCss(
          material.backdrop.tintColor ?? material.fallbackColor,
          material.backdrop.tintOpacity,
          context,
        ),
        backdropBlur: material.backdrop.blurRadius,
        ...backdropTone(material.backdrop),
      };
    case 'shader': {
      if (context.viewport.reducedTransparency) {
        return {
          clearBackgroundColor: true,
          backgroundColor: solidGlassCss(
            material.backdrop?.tintColor ?? material.fallbackColor,
            context.theme,
          ),
        };
      }
      const resolved = resolveShaderBackdrop(material, style?.corners, context);
      if (resolved?.liquidGlass) {
        const lg = resolved.liquidGlass;
        return {
          clearBackgroundColor: true,
          cornerSmoothing: resolved.cornerSmoothing,
          liquidGlass: {
            enabled: lg.enabled,
            blurRadius: lg.blurRadius,
            ...(lg.cornerRadius !== undefined ? { cornerRadius: lg.cornerRadius } : {}),
            ...(lg.bevelWidth !== undefined ? { bevelWidth: lg.bevelWidth } : {}),
            ior: lg.ior,
            ...(lg.magnification !== undefined ? { magnification: lg.magnification } : {}),
            refractionStrength: lg.refractionStrength,
            dispersion: lg.dispersion,
            saturation: lg.saturation,
            specularDial: lg.specularDial,
            edgeHighlight: lg.edgeHighlight,
            darkenedEdge: lg.darkenedEdge,
            nativeRim: lg.nativeRim,
            ...(lg.perimeter ? { perimeter: true } : {}),
            ...(lg.tintColor ? { tintColor: lg.tintColor } : {}),
            tintOpacity: lg.tintOpacity,
            isDark: lg.isDark,
          },
        };
      }
      if (resolved?.wgsl) {
        return {
          clearBackgroundColor: true,
          cornerSmoothing: resolved.cornerSmoothing,
          shader: {
            label: resolved.shaderId,
            wgsl: resolved.wgsl,
            samplesBackdrop: resolved.samplesBackdrop,
            ...(resolved.customShapeAlpha ? { customShapeAlpha: true } : {}),
            // Keep static ShaderMaterial passes off the frame clock so backdrop caching hits.
            time: 0,
            backdropBlurRadius: resolved.blurRadius > 0 ? resolved.blurRadius : undefined,
            params: [...resolved.params],
            colors: [...resolved.colorCss],
          },
        };
      }
      return material.backdrop
        ? {
            clearBackgroundColor: true,
            backgroundColor: resolveTintCss(
              material.backdrop.tintColor ?? material.fallbackColor,
              material.backdrop.tintOpacity,
              context,
            ),
            backdropBlur: material.backdrop.blurRadius,
            ...backdropTone(material.backdrop),
          }
        : material.fallbackColor
          ? { backgroundColor: resolveColorToCss(material.fallbackColor, context.theme, false) }
          : {};
    }
  }
}

function overlayStyleDesc(
  overlay: UiInteractiveStateStyle | undefined,
  context: RenderContext,
): StyleDesc | undefined {
  if (!overlay) return undefined;
  const overlaySpec: UiStyleSpec = {
    ...(overlay.material ? { material: overlay.material } : {}),
    ...(overlay.border ? { border: overlay.border } : {}),
    ...(overlay.opacity !== undefined ? { opacity: overlay.opacity } : {}),
    ...(overlay.transform ? { transform: overlay.transform } : {}),
    ...(overlay.shadows ? { shadows: overlay.shadows } : {}),
    ...(overlay.shadowPulse ? { shadowPulse: overlay.shadowPulse } : {}),
    ...(overlay.cursor ? { cursor: overlay.cursor } : {}),
    ...(overlay.textColor ? { typography: { color: overlay.textColor } } : {}),
  };
  return buildSingleStyle(overlaySpec, context);
}

const EMPTY_STYLE_DESC: StyleDesc = {};
const EMPTY_STYLE_KEY: UiStyleSpec = {};
const styleForCache = new WeakMap<RenderContext, WeakMap<UiStyleSpec, StyleDesc>>();

function buildSingleStyle(
  resolvedSpec: UiStyleSpec | undefined,
  context: RenderContext,
  seed?: MutableStyleDesc,
): StyleDesc {
  if (!resolvedSpec) return seed ?? EMPTY_STYLE_DESC;
  const out: MutableStyleDesc = seed ?? {};
  applyDirectBaseStyle(resolvedSpec, context, out);

  const { layout } = resolvedSpec;
  const material = resolveMaterial(resolvedSpec, context);
  const { transform, transformOrigin } = resolveTransform(resolvedSpec.transform);
  const boxShadow = resolveShadows(resolvedSpec, context);
  const textShadows = resolvedSpec.typography?.shadows;
  const textShadow =
    textShadows && textShadows.length > 0
      ? textShadows.map((shadow) => ({
          offsetX: shadow.offsetX,
          offsetY: shadow.offsetY,
          blurRadius: shadow.blurRadius,
          color: resolveColorToCss(shadow.color, context.theme, false),
        }))
      : undefined;
  // A pulse needs resting shadows to ease from; reduced motion holds them still.
  const pulse =
    resolvedSpec.shadowPulse && !context.viewport.reducedMotion
      ? resolveShadows({ shadows: resolvedSpec.shadowPulse.shadows }, context)
      : undefined;
  const kgxCorners = resolveKgxCorners(resolvedSpec);
  const cornerSmoothing = kgxCorners.cornerSmoothing ?? material.cornerSmoothing;
  const mask = resolveMask(resolvedSpec.mask);

  if (kgxCorners.borderTopLeftRadius !== undefined) {
    out.borderTopLeftRadius = kgxCorners.borderTopLeftRadius;
    out.borderTopRightRadius = kgxCorners.borderTopRightRadius;
    out.borderBottomRightRadius = kgxCorners.borderBottomRightRadius;
    out.borderBottomLeftRadius = kgxCorners.borderBottomLeftRadius;
  }
  if (material.clearBackgroundColor) out.backgroundColor = undefined;
  if (material.backgroundColor !== undefined) out.backgroundColor = material.backgroundColor;
  if (material.background) out.background = material.background;
  if (material.backdropBlur !== undefined) out.backdropBlur = material.backdropBlur;
  if (material.backdropTone) out.backdropTone = material.backdropTone;
  if (material.blur !== undefined) out.blur = material.blur;
  if (resolvedSpec.blur !== undefined && resolvedSpec.blur > 0 && !context.viewport.reducedMotion) {
    out.blur = Math.max(out.blur ?? 0, resolvedSpec.blur);
  }
  if (material.liquidGlass) out.liquidGlass = material.liquidGlass;
  if (material.shader) out.shader = material.shader;
  if (mask) out.mask = mask;
  if (cornerSmoothing !== undefined) out.cornerSmoothing = cornerSmoothing;
  if (boxShadow) out.boxShadow = boxShadow;
  if (pulse && resolvedSpec.shadowPulse) {
    out.boxShadowPulse = { boxShadow: pulse, periodMs: resolvedSpec.shadowPulse.periodMs };
  }
  if (textShadow) out.textShadow = textShadow;
  if (transform) out.transform = transform;
  if (transformOrigin) out.transformOrigin = transformOrigin;
  if (typeof layout?.gridColumns === 'number') out.gridTemplateColumns = layout.gridColumns;
  const ox = layout?.overflowX ?? layout?.overflow;
  if (ox) out.overflowX = ox === 'auto' ? 'scroll' : ox;
  const oy = layout?.overflowY ?? layout?.overflow;
  if (oy) out.overflowY = oy === 'auto' ? 'scroll' : oy;
  if (resolvedSpec.pointerEvents) out.pointerEvents = resolvedSpec.pointerEvents;
  if (resolvedSpec.cursor) out.cursor = resolvedSpec.cursor;
  if (resolvedSpec.selectNone) out.userSelect = 'none';
  return out;
}

/** Converts any `@kgx/ui` `UiStyleSpec` into a native KazumiGX compositor `StyleDesc`. */
export function styleFor(style: UiStyleSpec | undefined, context: RenderContext): StyleDesc {
  const key = style ?? EMPTY_STYLE_KEY;
  let byStyle = styleForCache.get(context);
  const cached = byStyle?.get(key);
  if (cached !== undefined) return cached;

  const resolvedSpec = style?.responsive
    ? resolveStyleForViewport(style, responsiveWidth(context), context.theme.palette.breakpoints)
    : style;
  const out: MutableStyleDesc = {
    display: resolvedSpec?.layout?.display === 'grid' ? 'grid' : 'flex',
    flexDirection: 'column',
  };
  buildSingleStyle(resolvedSpec, context, out);
  const overscroll = boxOverscroll(out, context);
  if (overscroll.overscroll !== undefined) out.overscroll = overscroll.overscroll;
  if (context.selectionColor !== undefined) {
    out.selectionColor = resolveSelectionCssColor(context.selectionColor, context.theme, false);
  }
  const hover = overlayStyleDesc(resolvedSpec?.states?.hover, context);
  if (hover) out.hover = hover;
  const active = overlayStyleDesc(resolvedSpec?.states?.pressed, context);
  if (active) out.active = active;
  const focusVisible = overlayStyleDesc(resolvedSpec?.states?.focus, context);
  if (focusVisible) out.focusVisible = focusVisible;
  if (resolvedSpec?.layout?.display === 'none') Object.assign(out, GONE);

  if (!byStyle) {
    byStyle = new WeakMap();
    styleForCache.set(context, byStyle);
  }
  byStyle.set(key, out);
  return out;
}
