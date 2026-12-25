/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { BoxShadowValue, TextStyle, ViewStyle } from 'react-native';
import {
  colorToken,
  normalizeMaterialIR,
  resolveStyleForViewport,
  UiNode,
  type BackdropMaterialIR,
  type LayoutStyle,
  type ShaderMaterialIR,
  type ShadowSpec,
  type TypographyStyle,
  type UiInteractiveStateStyle,
  type UiStyleSpec,
} from '@kgx/ir';
import {
  resolveColorToCss,
  resolveColorToSrgb,
  solidGlassCss,
  resolveLengthToPx,
  responsiveWidth,
  type RenderContext,
} from '@kgx/host';
import { ReactNativeRenderer } from '../react-native.js';
import { gradient } from './paint/gradient.js';

const compiler = new ReactNativeRenderer();

/** What a page starts with. */
const ROOT_FONT_SIZE = 16;

/** The text properties CSS inherits and React Native does not pass from a view to its text. */
const INHERITED = [
  'color',
  'fontFamily',
  'fontSize',
  'fontStyle',
  'fontWeight',
  'letterSpacing',
  'lineHeight',
  'textAlign',
  'textDecorationLine',
  'textTransform',
] as const satisfies readonly (keyof TextStyle)[];

const LEGACY_SHADOW = [
  'shadowColor',
  'shadowOffset',
  'shadowOpacity',
  'shadowRadius',
  'elevation',
] as const;

type Values = Record<string, unknown>;

function omit(values: Values, keys: readonly string[]): Values {
  return Object.fromEntries(Object.entries(values).filter(([key]) => !keys.includes(key)));
}

function boxShadow(shadows: readonly ShadowSpec[], context: RenderContext): BoxShadowValue[] {
  return shadows.map((shadow) => ({
    offsetX: shadow.offsetX,
    offsetY: shadow.offsetY,
    blurRadius: shadow.blurRadius,
    spreadDistance: shadow.spreadRadius ?? 0,
    color: resolveColorToCss(shadow.color, context.theme, false),
    ...(shadow.inset ? { inset: true } : {}),
  }));
}

/** Light on the upper edge of glass, which a browser without a lens draws the same way. */
function edgeLight(style: UiStyleSpec, { theme, viewport }: RenderContext): BoxShadowValue[] {
  const ir = normalizeMaterialIR(style.material);
  const rim = ir?.kind === 'backdrop' || ir?.kind === 'shader' ? ir.rimLighting : undefined;
  if (!rim || viewport.reducedTransparency) return [];
  const [r, g, b, a] = resolveColorToSrgb(theme.color('materialRim'), theme);
  const alpha = Number(Math.max(0, Math.min(1, a * rim.specularIntensity)).toFixed(3));
  return [
    {
      inset: true,
      offsetX: 0,
      offsetY: 1,
      blurRadius: Math.max(1, rim.diffuseDepth),
      spreadDistance: 0,
      color: `rgba(${r}, ${g}, ${b}, ${alpha})`,
    },
  ];
}

/**
 * The colour glass has over what it blurs: a tint, as thin as the material says. Without a blur
 * behind it the tint covers nearly everything, or text on it could not be read.
 */
function glassTint(ir: BackdropMaterialIR | ShaderMaterialIR, context: RenderContext): string {
  const { theme, viewport } = context;
  const lens = ir.kind === 'shader' ? ir.passes[0]?.uniforms : undefined;
  const tint = lens?.tintColor?.type === 'color' ? lens.tintColor.value : ir.backdrop?.tintColor;
  if (viewport.reducedTransparency) return solidGlassCss(tint ?? ir.fallbackColor, theme);
  const [r, g, b, a] = resolveColorToSrgb(tint ?? ir.fallbackColor, theme);
  // A lens says how strong its tint is. Other glass says it only for a colour that covers.
  const strength =
    lens?.tintOpacity?.type === 'f32'
      ? lens.tintOpacity.value
      : a >= 0.99
        ? (ir.backdrop?.tintOpacity ?? a)
        : a;
  return `rgba(${r}, ${g}, ${b}, ${Number(Math.max(0, Math.min(1, strength)).toFixed(3))})`;
}

function material(style: UiStyleSpec | UiInteractiveStateStyle, context: RenderContext): Values {
  const ir = normalizeMaterialIR(style.material);
  if (ir?.kind === 'backdrop' || ir?.kind === 'shader')
    return { backgroundColor: glassTint(ir, context) };
  // The box itself is out of focus. Android can draw that since version 12, and iOS leaves it out.
  const soft = ir?.blur && ir.blur.radius > 0 ? { filter: `blur(${ir.blur.radius}px)` } : {};
  if (ir?.kind === 'gradient')
    return { backgroundColor: undefined, backgroundImage: gradient(ir, context), ...soft };
  return soft;
}

function transform(spec: UiStyleSpec['transform']): Values {
  if (!spec) return {};
  const steps = [
    ...(spec.translateX !== undefined ? [{ translateX: spec.translateX }] : []),
    ...(spec.translateY !== undefined ? [{ translateY: spec.translateY }] : []),
    ...(spec.scale !== undefined ? [{ scale: spec.scale }] : []),
    ...(spec.scaleX !== undefined ? [{ scaleX: spec.scaleX }] : []),
    ...(spec.scaleY !== undefined ? [{ scaleY: spec.scaleY }] : []),
    ...(spec.rotateDeg !== undefined ? [{ rotate: `${spec.rotateDeg}deg` }] : []),
    ...(spec.skewXDeg !== undefined ? [{ skewX: `${spec.skewXDeg}deg` }] : []),
    ...(spec.skewYDeg !== undefined ? [{ skewY: `${spec.skewYDeg}deg` }] : []),
  ];
  const origin =
    spec.originX !== undefined || spec.originY !== undefined
      ? {
          transformOrigin: [
            `${(spec.originX ?? 0.5) * 100}%`,
            `${(spec.originY ?? 0.5) * 100}%`,
            0,
          ],
        }
      : {};
  return steps.length > 0 ? { transform: steps, ...origin } : origin;
}

const SIDES = ['top', 'right', 'bottom', 'left'] as const;

/** Layout the compiled descriptor leaves out because only a live view can honour it. */
function liveLayout(layout: LayoutStyle, { viewport }: RenderContext): Values {
  const hidden = [layout.overflow, layout.overflowX, layout.overflowY];
  const { inset, margin, padding, width, alignSelf } = layout;
  const relative = Object.fromEntries(
    SIDES.flatMap((side) => {
      const name = side.charAt(0).toUpperCase() + side.slice(1);
      return [
        [side, inset?.[side]],
        [`margin${name}`, margin?.[side]],
        [`padding${name}`, padding?.[side]],
      ] as const;
    })
      .map(([key, length]) => [key, resolveLengthToPx(length, viewport)] as const)
      // The compiled descriptor has the lengths in pixels. Views also know these.
      .filter(([, length]) => typeof length === 'string'),
  );
  return {
    ...relative,
    // A view is as wide as its parent unless its place in it says otherwise.
    ...(width?.unit === 'min-content' && !alignSelf ? { alignSelf: 'flex-start' } : {}),
    // A grid of one cell places its child along both axes, as a row does with these two values.
    ...(layout.display === 'grid' && layout.gridColumns === undefined && !layout.direction
      ? { flexDirection: 'row' }
      : {}),
    ...(layout.display === 'none' ? { display: 'none' } : {}),
    // Its inset says where it holds while the page scrolls. It rests where the page puts it.
    ...(layout.position === 'sticky'
      ? { top: undefined, right: undefined, bottom: undefined, left: undefined }
      : {}),
    // A view that clips on one axis clips on both. Scrolling is a ScrollView's work, not a style's.
    ...(hidden.some((value) => value !== undefined && value !== 'visible')
      ? { overflow: 'hidden' }
      : {}),
  };
}

function typographyExtras({ lineHeight, size, tabularNums }: TypographyStyle): Values {
  return {
    ...(tabularNums ? { fontVariant: ['tabular-nums'] } : {}),
    // A line may be a fraction of a pixel high. Rounding every line moves the text under it.
    ...(lineHeight !== undefined && lineHeight <= 4
      ? { lineHeight: lineHeight * (size ?? ROOT_FONT_SIZE) }
      : {}),
  };
}

/**
 * Text on one line that hangs beside something, as a hint does, is as wide as its text. Without
 * this a view is at most as wide as what it hangs on, and the line would break.
 */
function hangs({ layout, typography }: UiStyleSpec): Values {
  const free = layout?.inset?.left === undefined || layout.inset.right === undefined;
  return layout?.position === 'absolute' &&
    typography?.whiteSpace === 'nowrap' &&
    layout.width === undefined &&
    free
    ? { width: 'max-content' }
    : {};
}

/**
 * A box with a width and a ratio that has to be higher than the ratio says. A browser leaves its
 * width as it was given; the layout engine here makes it wider, over what stands beside it.
 */
function keepsGivenWidth({ width, maxWidth, minHeight, aspectRatio }: Values): Values {
  if (aspectRatio === undefined || minHeight === undefined) return {};
  return width === undefined || width === 'auto' || maxWidth !== undefined
    ? {}
    : { maxWidth: width };
}

/**
 * A layer from edge to edge. A browser takes its percent from the frame with the padding, and the
 * layout engine here from what the padding leaves. Without the percent, the edges say it all.
 */
function fillsItsFrame(style: Values): Values {
  const { position, aspectRatio, left, right, top, bottom, width, height } = style;
  if (position !== 'absolute' || aspectRatio !== undefined) return {};
  return {
    ...(width === '100%' && left === 0 && right === 0 ? { width: undefined } : {}),
    ...(height === '100%' && top === 0 && bottom === 0 ? { height: undefined } : {}),
  };
}

/** Compiles a style for a live React Native view. */
export function nativeStyle(
  style: UiStyleSpec | undefined,
  context: RenderContext,
): ViewStyle & TextStyle {
  const resolved = resolveStyleForViewport(
    style ?? {},
    responsiveWidth(context),
    context.theme.palette.breakpoints,
  );
  const compiled = compiler.render(new UiNode({ kind: 'box', style: resolved }), context);
  const base: Values = { ...compiled.style };
  const shadows = [...boxShadow(resolved.shadows ?? [], context), ...edgeLight(resolved, context)];
  return {
    ...(resolved.shadows ? omit(base, LEGACY_SHADOW) : base),
    ...(resolved.shadows || shadows.length > 0 ? { boxShadow: shadows } : {}),
    ...(resolved.layout ? liveLayout(resolved.layout, context) : {}),
    ...hangs(resolved),
    ...keepsGivenWidth(base),
    ...fillsItsFrame(base),
    ...material(resolved, context),
    ...(resolved.typography ? typographyExtras(resolved.typography) : {}),
    ...transform(resolved.transform),
    ...(resolved.pointerEvents ? { pointerEvents: resolved.pointerEvents } : {}),
    ...(resolved.cursor === 'pointer' ? { cursor: 'pointer' } : {}),
    ...(resolved.selectNone ? { userSelect: 'none' } : {}),
  };
}

/** What an interactive state puts over the resting style. */
export function stateStyle(
  state: UiInteractiveStateStyle | undefined,
  context: RenderContext,
): ViewStyle & TextStyle {
  if (!state) return {};
  const { textColor, glassRim: _, shadowPulse: __, cursor: ___, ...visual } = state;
  const compiled = nativeStyle(visual, context);
  return textColor
    ? { ...compiled, color: resolveColorToCss(textColor, context.theme, false) }
    : compiled;
}

/** Splits a view's style into its box and the text properties its descendants inherit. */
export function splitInherited(style: ViewStyle & TextStyle): {
  readonly box: ViewStyle;
  readonly text: TextStyle | undefined;
} {
  const values: Values = { ...style };
  const text = Object.fromEntries(
    INHERITED.filter((key) => values[key] !== undefined).map((key) => [key, values[key]]),
  );
  return {
    box: omit(values, INHERITED),
    text: Object.keys(text).length > 0 ? text : undefined,
  };
}

/** The page's own text style, which a browser takes from the document. */
export function rootTextStyle(context: RenderContext): TextStyle {
  return {
    color: resolveColorToCss(colorToken('textPrimary'), context.theme, false),
    fontFamily: context.theme.palette.fontFamilies.sans,
    fontSize: ROOT_FONT_SIZE,
  };
}

const CONTENT_KEYS = [
  'flexDirection',
  'flexWrap',
  'alignItems',
  'justifyContent',
  'gap',
  'rowGap',
  'columnGap',
  'paddingTop',
  'paddingRight',
  'paddingBottom',
  'paddingLeft',
] as const satisfies readonly (keyof ViewStyle)[];

/** A scroll view lays its children out in an inner content view, so that part moves there. */
export function splitContent(style: ViewStyle): {
  readonly frame: ViewStyle;
  readonly content: ViewStyle;
} {
  const values: Values = { ...style };
  return {
    // The scroll view clips by itself, and a clip on top of it would stop it from scrolling.
    frame: omit(values, [...CONTENT_KEYS, 'overflow']),
    content: Object.fromEntries(
      CONTENT_KEYS.filter((key) => values[key] !== undefined).map((key) => [key, values[key]]),
    ),
  };
}

/** The fixed tracks of a grid, or undefined when the style is not a grid. */
export function gridTracks(
  style: UiStyleSpec | undefined,
  context: RenderContext,
):
  | {
      readonly columns: number;
      readonly min: number;
      readonly gap: number;
      readonly rowGap: number;
    }
  | undefined {
  const layout = resolveStyleForViewport(
    style ?? {},
    responsiveWidth(context),
    context.theme.palette.breakpoints,
  ).layout;
  if (layout?.gridColumns === undefined) return undefined;
  const length = (value: LayoutStyle['gap']) => {
    const resolved = resolveLengthToPx(value, context.viewport);
    return typeof resolved === 'number' ? resolved : 0;
  };
  const columns =
    typeof layout.gridColumns === 'number' ? layout.gridColumns : layout.gridColumns.length;
  return {
    columns: Math.max(1, columns),
    min: length(layout.gridMinColumnWidth),
    gap: length(layout.columnGap ?? layout.gap),
    rowGap: length(layout.rowGap ?? layout.gap),
  };
}
