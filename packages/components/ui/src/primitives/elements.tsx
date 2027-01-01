/*
 * KazumiGX.
 * Copyright © 2026 Andrii Vynohradov. All rights reserved.
 * Licensed under the Apache License, Version 2.0; see LICENSE.
 * SPDX-License-Identifier: Apache-2.0.
 */

import * as React from 'react';
import { renderPressableWithRim } from './rim.js';
import { renderScrollableBox } from './scroll/scroll-container.js';
import { colorToken, insets, px } from '@kgx/ir';
import type { ColorValue, UiMotionSpec, UiStyleSpec } from '@kgx/ir';
import type {
  HostBlurEvent,
  HostBounds,
  HostBoxProps,
  HostBoxSemantic,
  HostDataAttrs,
  HostKeyEvent,
  HostPressEvent,
  HostFileDrops,
  HostMirrorSource,
  HostMotionLayerHandle,
  HostPointerEvent,
  HostScrollEvent,
  HostSurfacePinchEvent,
  HostSurfacePointerEvent,
  HostSurfaceWheelEvent,
  HostSurfaceTokens,
  HostTextSemantic,
  HostTouchEvent,
  ImperativeLayerValues,
} from '@kgx/host';
import { composeStyles, resolveInteractiveStyle } from '../styles/sheet.js';
import { useKgxUi, type KgxUiContextValue } from './context.js';
import { withHapticFeedback } from './activation.js';
import { ForegroundContext, useStableForegroundColor } from './text/foreground.js';
export * from './media.js';

export interface BoxProps extends HostMirrorSource, HostFileDrops {
  readonly onBoundsChange?: (bounds: HostBounds) => void;
  readonly id?: string;
  readonly className?: string;
  readonly semantic?: HostBoxSemantic;
  readonly style?: UiStyleSpec;
  readonly surfaceTokens?: HostSurfaceTokens;
  readonly motion?: UiMotionSpec;
  readonly motionLayer?: ImperativeLayerValues;
  readonly motionLayerRef?: React.Ref<HostMotionLayerHandle>;
  readonly layoutTransition?: string;
  /** Glass beside this box shows it blurred. See `HostBoxProps.backdropSource`. */
  readonly backdropSource?: boolean;
  readonly paddingPx?: number;
  readonly gapPx?: number;
  readonly role?: string;
  readonly title?: string;
  readonly tabIndex?: number;
  readonly hidden?: boolean;
  readonly inert?: boolean;
  readonly disabled?: boolean;
  readonly draggable?: boolean;
  readonly ariaLabel?: string;
  readonly ariaLabelledBy?: string;
  readonly ariaDescribedBy?: string;
  readonly ariaModal?: boolean;
  readonly layerFrame?: boolean;
  readonly ariaMultiSelectable?: boolean;
  readonly ariaHidden?: boolean;
  readonly ariaBusy?: boolean;
  readonly ariaSelected?: boolean;
  readonly ariaExpanded?: boolean;
  readonly ariaLevel?: number;
  readonly ariaLive?: 'polite' | 'assertive' | 'off';
  readonly ariaSort?: 'none' | 'ascending' | 'descending' | 'other';
  readonly ariaKeyShortcuts?: string;
  readonly ariaValueMin?: number;
  readonly ariaValueMax?: number;
  readonly ariaValueNow?: number;
  readonly dataKind?: string;
  readonly dataAttrs?: HostDataAttrs;
  readonly boxRef?: React.Ref<unknown>;
  readonly onPress?: () => void;
  readonly stopPropagation?: boolean;
  readonly onBackdropPress?: () => void;
  readonly onPointerDown?: () => void;
  readonly onPointerDownEvent?: (event: HostSurfacePointerEvent) => void;
  readonly onPointerMoveEvent?: (event: HostSurfacePointerEvent) => void;
  readonly onPointerUpEvent?: (event: HostSurfacePointerEvent) => void;
  readonly onPointerCancel?: () => void;
  readonly onWheelEvent?: (event: HostSurfaceWheelEvent) => void;
  readonly onPinchEvent?: (event: HostSurfacePinchEvent) => void;
  readonly onScroll?: (event: HostScrollEvent) => void;
  readonly onTouchStart?: (event: HostTouchEvent) => void;
  readonly onTouchMove?: () => void;
  readonly onPointerEnter?: () => void;
  readonly onPointerLeave?: () => void;
  readonly onLayout?: (size: { readonly width: number; readonly height: number }) => void;
  readonly onSecondaryPress?: (point?: { readonly x: number; readonly y: number }) => void;
  readonly onContextMenu?: (event: React.MouseEvent<HTMLElement>) => void;
  readonly onDragStart?: (event: React.DragEvent<HTMLElement>) => void;
  readonly onDragOver?: (event: React.DragEvent<HTMLElement>) => void;
  readonly onDragEnd?: (event: React.DragEvent<HTMLElement>) => void;
  readonly onDrop?: (event: React.DragEvent<HTMLElement>) => void;
  readonly onPointerDownCapture?: (event: HostPointerEvent) => void;
  readonly onKeyDown?: (event: HostKeyEvent) => void;
  readonly onFocusCapture?: () => void;
  readonly onBlurCapture?: (event: HostBlurEvent) => void;
  readonly onDragStartCapture?: () => void;
  readonly onDragEndCapture?: () => void;
  readonly children?: React.ReactNode;
}

/**
 * Hands a colour to the text inside. The provider is there even without a colour: one that comes
 * with a hover or a press must not mount the element again, because a finger that goes down on one
 * element and up on another never clicks.
 */
function useForegroundScope(
  color: ColorValue | undefined,
  element: React.ReactElement,
): React.ReactElement {
  const inherited = React.useContext(ForegroundContext);
  const stable = useStableForegroundColor(color ?? inherited);
  return <ForegroundContext.Provider value={stable}>{element}</ForegroundContext.Provider>;
}

function useContainer(props: HostBoxProps, ctx: KgxUiContextValue): React.ReactElement {
  return useForegroundScope(props.style?.typography?.color, renderScrollableBox(props, ctx));
}

/** Universal container primitive styled purely through TypeScript `UiStyleSpec`. */
export function Box({
  paddingPx,
  gapPx,
  style,
  dataKind = 'box',
  ...rest
}: BoxProps): React.ReactElement {
  const ctx = useKgxUi();
  const merged = composeStyles(
    paddingPx !== undefined || gapPx !== undefined
      ? {
          layout: {
            ...(paddingPx !== undefined ? { padding: insets(paddingPx) } : {}),
            ...(gapPx !== undefined ? { gap: px(gapPx) } : {}),
          },
        }
      : undefined,
    style,
  );
  return useContainer({ ...rest, style: merged, dataKind }, ctx);
}

export interface StackProps extends BoxProps {
  readonly align?: 'start' | 'center' | 'end' | 'stretch';
  readonly justify?: 'start' | 'center' | 'end' | 'between';
}

const MAX_FLEX_CACHE = 256;
const flexSpecCache = new Map<string, UiStyleSpec>();

function cachedFlexSpec(
  direction: 'row' | 'column',
  gapPx: number,
  align: StackProps['align'],
  justify: StackProps['justify'],
  wrap: boolean | undefined,
  paddingPx: number | undefined,
): UiStyleSpec {
  const key = `${direction}|${gapPx}|${align ?? ''}|${justify ?? ''}|${wrap ? 1 : 0}|${paddingPx ?? ''}`;
  const hit = flexSpecCache.get(key);
  if (hit) return hit;
  const spec: UiStyleSpec = {
    layout: {
      display: 'flex',
      direction,
      gap: px(gapPx),
      ...(align ? { alignItems: align } : {}),
      ...(justify ? { justifyContent: justify } : {}),
      ...(wrap ? { wrap: 'wrap' } : {}),
      ...(paddingPx !== undefined ? { padding: insets(paddingPx) } : {}),
    },
  };
  if (flexSpecCache.size >= MAX_FLEX_CACHE) flexSpecCache.clear();
  flexSpecCache.set(key, spec);
  return spec;
}

/** Vertical flex layout primitive. */
export function Stack({
  gapPx = 8,
  align,
  justify,
  paddingPx,
  style,
  ...rest
}: StackProps): React.ReactElement {
  const ctx = useKgxUi();
  const base = cachedFlexSpec('column', gapPx, align, justify, undefined, paddingPx);
  const merged = style ? composeStyles(base, style) : base;
  return useContainer({ ...rest, style: merged, dataKind: 'stack' }, ctx);
}

export interface RowProps extends StackProps {
  readonly wrap?: boolean;
}

/** Horizontal flex layout primitive. */
export function Row({
  gapPx = 8,
  align = 'center',
  justify,
  wrap,
  paddingPx,
  style,
  ...rest
}: RowProps): React.ReactElement {
  const ctx = useKgxUi();
  const base = cachedFlexSpec('row', gapPx, align, justify, wrap, paddingPx);
  const merged = style ? composeStyles(base, style) : base;
  return useContainer({ ...rest, style: merged, dataKind: 'row' }, ctx);
}

export { Grid, type GridProps } from './layout/grid.js';

export interface TextProps {
  readonly id?: string;
  readonly className?: string;
  readonly semantic?: HostTextSemantic;
  readonly htmlFor?: string;
  readonly dateTime?: string;
  readonly tone?: 'primary' | 'secondary' | 'muted' | 'accent' | 'critical';
  readonly size?: number;
  readonly weight?: 400 | 500 | 600 | 700;
  readonly mono?: boolean;
  readonly fontFamily?: 'sans' | 'mono' | 'display' | 'emoji';
  readonly fontFamilyName?: string;
  readonly role?: string;
  readonly title?: string;
  readonly ariaLabel?: string;
  readonly ariaHidden?: boolean;
  readonly ariaLive?: 'polite' | 'assertive' | 'off';
  readonly asParagraph?: boolean;
  readonly dataAttrs?: HostDataAttrs;
  readonly surfaceTokens?: HostSurfaceTokens;
  readonly textRef?: React.Ref<unknown>;
  readonly style?: UiStyleSpec;
  readonly children?: React.ReactNode;
}

const TONE_MAP = {
  primary: 'textPrimary',
  secondary: 'textSecondary',
  muted: 'textMuted',
  accent: 'accent',
  critical: 'critical',
} as const;

export function Text({
  tone,
  size,
  weight,
  mono,
  fontFamily,
  fontFamilyName,
  style,
  ...rest
}: TextProps): React.ReactElement {
  const ctx = useKgxUi();
  const foreground = React.useContext(ForegroundContext);
  const hasTypography =
    tone !== undefined ||
    size !== undefined ||
    weight !== undefined ||
    mono ||
    fontFamily !== undefined ||
    fontFamilyName !== undefined;
  const merged = composeStyles(
    foreground ? { typography: { color: foreground } } : undefined,
    hasTypography
      ? {
          typography: {
            ...(tone ? { color: colorToken(TONE_MAP[tone]) } : {}),
            ...(size !== undefined ? { size } : {}),
            ...(weight !== undefined ? { weight } : {}),
            ...(mono ? { fontFamily: 'mono', tabularNums: true } : {}),
            ...(fontFamily !== undefined ? { fontFamily } : {}),
            ...(fontFamilyName !== undefined ? { fontFamilyName } : {}),
          },
        }
      : undefined,
    style,
  );
  return ctx.contentHost.renderText({ ...rest, style: merged, dataKind: 'text' }, ctx);
}

export interface HeadingProps {
  readonly id?: string;
  readonly className?: string;
  readonly title?: string;
  readonly tabIndex?: number;
  readonly headingRef?: React.Ref<unknown>;
  readonly level?: 1 | 2 | 3 | 4 | 5;
  readonly tone?: 'primary' | 'secondary' | 'muted' | 'accent' | 'critical';
  readonly size?: number;
  readonly weight?: 400 | 500 | 600 | 700;
  readonly dataAttrs?: HostDataAttrs;
  readonly style?: UiStyleSpec;
  readonly children?: React.ReactNode;
}

const HEADING_SIZES = { 1: 28, 2: 20, 3: 16, 4: 13.5, 5: 12.5 } as const;

export function Heading({
  level = 3,
  tone,
  size,
  weight,
  style,
  ...rest
}: HeadingProps): React.ReactElement {
  const ctx = useKgxUi();
  const hasExplicitTypography = tone !== undefined || size !== undefined || weight !== undefined;
  const merged = composeStyles(
    hasExplicitTypography || !rest.className || ctx.contentHost !== ctx.host
      ? {
          typography: {
            fontFamily: level <= 2 ? 'display' : 'sans',
            size: size ?? HEADING_SIZES[level],
            weight: weight ?? 600,
            color: colorToken(TONE_MAP[tone ?? 'primary']),
          },
        }
      : undefined,
    style,
  );
  const props = { ...rest, level, style: merged, dataKind: 'heading' };
  return ctx.contentHost.renderHeading?.(props, ctx) ?? ctx.host.renderHeading(props, ctx);
}

export interface PressableProps {
  readonly onPointerDown?: () => void;
  readonly onPointerUp?: () => void;
  readonly id?: string;
  readonly className?: string;
  readonly style?: UiStyleSpec;
  readonly surfaceTokens?: HostSurfaceTokens;
  readonly type?: 'button' | 'submit' | 'reset';
  readonly form?: string;
  readonly role?: string;
  readonly title?: string;
  readonly tabIndex?: number;
  readonly ariaLabel?: string;
  readonly ariaLabelledBy?: string;
  readonly ariaBusy?: boolean;
  readonly ariaCurrent?: 'page' | 'step' | 'location' | 'date' | 'time' | boolean;
  readonly ariaHasPopup?: 'menu' | 'listbox' | 'tree' | 'grid' | 'dialog' | boolean;
  readonly ariaChecked?: boolean;
  readonly ariaSelected?: boolean;
  readonly ariaPressed?: boolean;
  readonly ariaExpanded?: boolean;
  readonly ariaKeyShortcuts?: string;
  readonly ariaControls?: string;
  readonly ariaActiveDescendant?: string;
  readonly ariaRequired?: boolean;
  readonly ariaInvalid?: boolean;
  readonly disabled?: boolean;
  /** Opt in only at a device power or lock command; navigation and settings have no power action. */
  readonly deviceAction?: import('../controls/haptics.js').DeviceHapticAction;
  readonly stopPropagation?: boolean;
  readonly selected?: boolean;
  readonly pressableRef?: React.Ref<unknown>;
  readonly dataKind?: string;
  readonly dataVariant?: string;
  readonly dataAttrs?: HostDataAttrs;
  readonly onActivate?: () => void;
  readonly onPress?: (event: HostPressEvent) => void;
  readonly onDoublePress?: () => void;
  readonly onSecondaryPress?: () => void;
  readonly onContextMenu?: (event: React.MouseEvent<HTMLButtonElement>) => void;
  readonly onKeyDown?: (event: HostKeyEvent) => void;
  readonly onKeyUp?: (event: HostKeyEvent) => void;
  readonly preferredFocus?: boolean;
  readonly onPointerEnter?: () => void;
  readonly onPointerLeave?: () => void;
  readonly onFocus?: () => void;
  readonly onBlur?: () => void;
  readonly children?: React.ReactNode;
}

/** Evaluates interaction styles for hosts without native pseudo-styles. */
function StateTrackedPressable({
  style,
  disabled,
  selected,
  onPointerEnter,
  onPointerLeave,
  onPointerDown,
  onPointerUp,
  onKeyDown,
  onFocus,
  onBlur,
  ...rest
}: PressableProps): React.ReactElement {
  const ctx = useKgxUi();
  const [hovered, setHovered] = React.useState(false);
  const [pressed, setPressed] = React.useState(false);
  const [focused, setFocused] = React.useState(false);
  const pointerDownRef = React.useRef(false);

  const resolvedStyle = style
    ? resolveInteractiveStyle(style, { hovered, pressed, focused, disabled, selected })
    : undefined;

  return useForegroundScope(
    resolvedStyle?.typography?.color,
    renderPressableWithRim(
      {
        ...rest,
        disabled,
        style: resolvedStyle,
        onPointerEnter: () => {
          setHovered(true);
          onPointerEnter?.();
        },
        onPointerLeave: () => {
          pointerDownRef.current = false;
          setHovered(false);
          setPressed(false);
          onPointerLeave?.();
        },
        onPointerDown: () => {
          pointerDownRef.current = true;
          setFocused(false);
          setPressed(true);
          onPointerDown?.();
        },
        onPointerUp: () => {
          pointerDownRef.current = false;
          setPressed(false);
          onPointerUp?.();
        },
        onKeyDown: (event) => {
          pointerDownRef.current = false;
          setFocused(true);
          onKeyDown?.(event);
        },
        onFocus: () => {
          if (!pointerDownRef.current) setFocused(true);
          onFocus?.();
        },
        onBlur: () => {
          pointerDownRef.current = false;
          setFocused(false);
          onBlur?.();
        },
      },
      ctx,
    ),
  );
}

/** Leaves hover, press and focus to the host, which has them as styles of its own. */
function NativePressable(props: PressableProps): React.ReactElement {
  const ctx = useKgxUi();
  const style = props.style
    ? resolveInteractiveStyle(props.style, { disabled: props.disabled, selected: props.selected })
    : undefined;
  return useForegroundScope(
    style?.typography?.color,
    renderPressableWithRim({ ...props, style }, ctx),
  );
}

/**
 * Interactive pressable primitive with automatic hover/pressed/focus/disabled state
 * evaluation directly from pure TypeScript `UiStyleSpec.states`.
 * Hosts with `nativeInteractiveStates` compile `hover`/`pressed`/`focus` into native
 * renderer pseudo-styles with zero JS round-trips.
 */
export function Pressable(input: PressableProps): React.ReactElement {
  const ctx = useKgxUi();
  const props = withHapticFeedback(input, ctx.haptics);
  const rimStates = Object.values(props.style?.states ?? {}).some(
    (state) => state?.glassRim !== undefined,
  );
  if (ctx.contentHost.nativeInteractiveStates && !rimStates) return <NativePressable {...props} />;
  return <StateTrackedPressable {...props} />;
}

export { Divider, type DividerProps } from './layout/divider.js';
