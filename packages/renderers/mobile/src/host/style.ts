/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { TextStyle, ViewStyle } from 'react-native';
import {
  colorToken,
  normalizeMaterialIR,
  resolveStyleForViewport,
  UiNode,
  type GradientMaterialIR,
  type LayoutStyle,
  type ShadowSpec,
  type TypographyStyle,
  type UiInteractiveStateStyle,
  type UiStyleSpec,
} from '@kgx/ir';
import {
  resolveColorToCss,
  resolveLengthToPx,
  responsiveWidth,
  type RenderContext,
} from '@kgx/host';
import { ReactNativeRenderer } from '../react-native.js';

const compiler = new ReactNativeRenderer();

/** The text properties CSS inherits and React Native does not pass from a view to its text. */
const INHERITED = [
  'color',
  'fontFamily',
  'fontSize',
  'fontWeight',
  'letterSpacing',
  'lineHeight',
  'textAlign',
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

function boxShadow(shadows: readonly ShadowSpec[], context: RenderContext): ViewStyle['boxShadow'] {
  return shadows.map((shadow) => ({
    offsetX: shadow.offsetX,
    offsetY: shadow.offsetY,
    blurRadius: shadow.blurRadius,
    spreadDistance: shadow.spreadRadius ?? 0,
    color: resolveColorToCss(shadow.color, context.theme, false),
    ...(shadow.inset ? { inset: true } : {}),
  }));
}

/** The same CSS gradient the DOM renderer writes, which React Native parses itself. */
function gradient(material: GradientMaterialIR, context: RenderContext): string {
  const stops = material.stops
    .map(
      (stop) =>
        `${resolveColorToCss(stop.color, context.theme, false)} ${Math.round(stop.offset * 100)}%`,
    )
    .join(', ');
  if (material.gradientType === 'linear')
    return `linear-gradient(${material.angleDeg}deg, ${stops})`;
  const { centerX = 0.5, centerY = 0.5, shape = 'circle' } = material.radial ?? {};
  return `radial-gradient(${shape} at ${centerX * 100}% ${centerY * 100}%, ${stops})`;
}

function material(style: UiStyleSpec | UiInteractiveStateStyle, context: RenderContext): Values {
  const ir = normalizeMaterialIR(style.material);
  if (ir?.kind !== 'gradient') return {};
  return { backgroundColor: undefined, backgroundImage: gradient(ir, context) };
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

/** Layout the compiled descriptor leaves out because only a live view can honour it. */
function liveLayout(layout: LayoutStyle): Values {
  const hidden = [layout.overflow, layout.overflowX, layout.overflowY];
  return {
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

function typographyExtras(typography: TypographyStyle): Values {
  return typography.tabularNums ? { fontVariant: ['tabular-nums'] } : {};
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
  return {
    ...(resolved.shadows ? omit(base, LEGACY_SHADOW) : base),
    ...(resolved.shadows ? { boxShadow: boxShadow(resolved.shadows, context) } : {}),
    ...(resolved.layout ? liveLayout(resolved.layout) : {}),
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
    fontSize: 16,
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
