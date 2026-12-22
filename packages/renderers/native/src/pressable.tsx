/* @jsxImportSource @kgx/react */
/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { useContext, useEffect, useId, useMemo, useRef, useState } from 'react';
import {
  useKazumiGX,
  type EventPayload,
  type KeyEvent,
  type MotionBindDesc,
  type PublicInstance,
  type StyleDesc,
} from '@kgx/react';
import { Button } from '@kgx/react/button';
import { colorToken } from '@kgx/ir';
import { PressBubble, resolveColorToCss, type RenderContext } from '@kgx/host';
import type { HostKeyEvent, HostPressableProps } from '@kgx/host';
import { assignRef } from '@kgx/host';
import { textScope } from './text.js';
import { styleFor } from './style.js';
import { useHoverFill } from './pressable/hover.js';

function kgxSecondaryHandler(onSecondaryPress?: () => void) {
  if (!onSecondaryPress) return undefined;
  return (event: EventPayload) => {
    if (event.isRightClick || event.button === 2) onSecondaryPress();
  };
}

// Normalize the engine's named keys for controls shared with DOM and mobile.
const namedKeys = new Map([
  ['up', 'ArrowUp'],
  ['down', 'ArrowDown'],
  ['left', 'ArrowLeft'],
  ['right', 'ArrowRight'],
  ['enter', 'Enter'],
  ['escape', 'Escape'],
  ['space', ' '],
  ['tab', 'Tab'],
  ['home', 'Home'],
  ['end', 'End'],
  ['pageup', 'PageUp'],
  ['pagedown', 'PageDown'],
  ['backspace', 'Backspace'],
  ['delete', 'Delete'],
]);

export function kgxKeyHandler(onKeyDown?: (event: HostKeyEvent) => void) {
  if (!onKeyDown) return undefined;
  return (event: KeyEvent) => {
    onKeyDown({
      key: namedKeys.get(event.key ?? '') ?? event.key ?? '',
      altKey: event.modifiers?.alt ?? false,
      shiftKey: event.modifiers?.shift ?? false,
      ctrlKey: event.modifiers?.ctrl ?? false,
      metaKey: event.modifiers?.cmd ?? false,
      target: event.elementId,
      currentTarget: event.elementId,
      preventDefault: () => event.preventDefault(),
      stopPropagation: () => event.stopPropagation(),
    });
  };
}

const HOVER_EASE: readonly [number, number, number, number] = [0.22, 1, 0.36, 1];
const PRESS_EASE: readonly [number, number, number, number] = [0.2, 0.8, 0.2, 1];

export interface KgxAnimatedPressableProps {
  readonly forwardRef?: (node: PublicInstance | null) => void;
  readonly id?: string;
  readonly role?: string;
  readonly ariaLabel?: string;
  readonly ariaExpanded?: boolean;
  readonly ariaSelected?: boolean;
  readonly disabled?: boolean;
  readonly transitionMs: number;
  readonly resolved: StyleDesc;
  readonly nativeHover?: StyleDesc;
  readonly nativeActive?: StyleDesc;
  readonly nativeFocusVisible?: StyleDesc;
  readonly onActivate?: (info: { source: 'keyboard' | 'pointer' | 'programmatic' }) => void;
  readonly onSecondaryPress?: (event: EventPayload) => void;
  readonly onKeyDown?: (event: KeyEvent) => void;
  readonly onPointerEnter?: () => void;
  readonly onPointerLeave?: () => void;
  readonly onPointerDown?: () => void;
  readonly onPointerUp?: () => void;
  readonly children?: React.ReactNode;
}

/**
 * Native KazumiGX pressable preserving a single stable `<Button>` host element
 * while deferring MotionValue registration and hover-layer allocation until
 * the pointer actually interacts with this pressable.
 */
export function KgxAnimatedPressable({
  forwardRef,
  id,
  role,
  ariaLabel,
  ariaExpanded,
  ariaSelected,
  disabled = false,
  transitionMs,
  resolved,
  nativeHover,
  nativeActive,
  nativeFocusVisible,
  onActivate,
  onSecondaryPress,
  onKeyDown,
  onPointerEnter,
  onPointerLeave,
  onPointerDown,
  onPointerUp,
  children,
}: KgxAnimatedPressableProps) {
  const rawId = useId();
  const hoverId = `kgx-pr-h-${rawId}`;
  const opacityId = `kgx-pr-o-${rawId}`;
  const scaleId = `kgx-pr-s-${rawId}`;
  const { renderer } = useKazumiGX();
  const rendererRef = useRef(renderer);
  rendererRef.current = renderer;

  const durationSec = Math.max(0.05, transitionMs / 1000);
  const fill = useHoverFill(
    resolved.backgroundColor,
    nativeHover?.backgroundColor,
    transitionMs,
    disabled,
  );
  const pressDurationSec = Math.min(0.11, durationSec * 0.7);
  const hoveredRef = useRef(false);
  const allocatedRef = useRef<Set<string>>(new Set());
  const [engaged, setEngaged] = useState(false);
  const engagedRef = useRef(false);

  const hasHoverLayer =
    !disabled &&
    Boolean(
      nativeHover &&
      !fill.enabled &&
      (nativeHover.backgroundColor !== undefined ||
        nativeHover.background !== undefined ||
        nativeHover.borderColor !== undefined ||
        nativeHover.borderWidth !== undefined),
    );
  const baseOpacity = resolved.opacity ?? 1;
  const hoverOpacityTarget = nativeHover?.opacity;
  const hasOpacityTransition = !disabled && hoverOpacityTarget !== undefined;
  const baseScale = resolved.transform?.scale ?? 1;
  const hoverScaleTarget = nativeHover?.transform?.scale;
  const activeScaleTarget = nativeActive?.transform?.scale;
  const hasScaleTransition =
    !disabled && (hoverScaleTarget !== undefined || activeScaleTarget !== undefined);

  useEffect(() => {
    const allocated = allocatedRef.current;
    return () => {
      const r = rendererRef.current;
      if (!r?.configureMotionValue || allocated.size === 0) return;
      for (const mvId of allocated) {
        r.configureMotionValue(mvId, '{"kind":"remove"}');
      }
      allocated.clear();
    };
  }, []);

  const ensureEngaged = () => {
    if (engagedRef.current) return;
    engagedRef.current = true;
    const r = rendererRef.current;
    if (hasHoverLayer) {
      allocatedRef.current.add(hoverId);
      r?.setMotionValue?.(hoverId, 0);
    }
    if (hasOpacityTransition) {
      allocatedRef.current.add(opacityId);
      r?.setMotionValue?.(opacityId, baseOpacity);
    }
    if (hasScaleTransition) {
      allocatedRef.current.add(scaleId);
      r?.setMotionValue?.(scaleId, baseScale);
    }
    setEngaged(true);
  };

  const runAnimate = (
    mvId: string,
    to: number,
    duration: number,
    ease: readonly [number, number, number, number],
  ) => {
    allocatedRef.current.add(mvId);
    rendererRef.current?.animateMotionValue?.(
      mvId,
      JSON.stringify({ to, transition: { duration, ease } }),
    );
  };

  const animateHoverState = (entering: boolean) => {
    if (disabled || !nativeHover) return;
    ensureEngaged();
    hoveredRef.current = entering;
    fill.animate(entering);
    if (hasHoverLayer) {
      runAnimate(hoverId, entering ? 1 : 0, durationSec, HOVER_EASE);
    }
    if (hasOpacityTransition) {
      runAnimate(
        opacityId,
        entering ? (hoverOpacityTarget ?? baseOpacity) : baseOpacity,
        durationSec,
        HOVER_EASE,
      );
    }
    if (hasScaleTransition && hoverScaleTarget !== undefined) {
      runAnimate(scaleId, entering ? hoverScaleTarget : baseScale, durationSec, HOVER_EASE);
    }
  };

  const animatePressState = (down: boolean) => {
    if (disabled || activeScaleTarget === undefined) return;
    ensureEngaged();
    const restingScale =
      hoveredRef.current && hoverScaleTarget !== undefined ? hoverScaleTarget : baseScale;
    runAnimate(scaleId, down ? activeScaleTarget : restingScale, pressDurationSec, PRESS_EASE);
  };

  let remainingHover: StyleDesc | undefined;
  if (nativeHover) {
    const {
      backgroundColor: _bgc,
      background: _bg,
      borderColor: _bc,
      borderWidth: _bw,
      opacity: _op,
      transform: _tr,
      ...restHover
    } = nativeHover;
    if (Object.keys(restHover).length > 0) remainingHover = restHover;
  }

  let remainingActive = nativeActive;
  if (nativeActive && hasScaleTransition) {
    const { transform: _tr, ...restActive } = nativeActive;
    remainingActive = Object.keys(restActive).length > 0 ? restActive : undefined;
  }

  const existingBind = resolved.motionBind;
  const binds = useMemo<MotionBindDesc[]>(() => {
    const list: MotionBindDesc[] = Array.isArray(existingBind)
      ? [...existingBind]
      : existingBind
        ? [existingBind]
        : [];
    if (!engaged) return list;
    if (hasOpacityTransition) list.push({ sourceId: opacityId, property: 'opacity' });
    if (hasScaleTransition) list.push({ sourceId: scaleId, property: 'scale' });
    return list;
  }, [engaged, existingBind, hasOpacityTransition, hasScaleTransition, opacityId, scaleId]);

  const needsRelative =
    hasHoverLayer &&
    resolved.position !== 'absolute' &&
    resolved.position !== 'fixed' &&
    resolved.position !== 'sticky';

  const hoverBind = useMemo<MotionBindDesc>(
    () => ({ sourceId: hoverId, property: 'opacity' }),
    [hoverId],
  );

  return (
    <Button
      ref={forwardRef}
      testId={id}
      role={role}
      aria-label={ariaLabel}
      aria-expanded={ariaExpanded}
      aria-selected={ariaSelected}
      disabled={disabled}
      onClick={(event) =>
        onActivate?.({
          source: event.key ? 'keyboard' : event.button === 0 ? 'pointer' : 'programmatic',
        })
      }
      onAuxClick={onSecondaryPress}
      onKeyDown={onKeyDown}
      onMouseEnter={() => {
        animateHoverState(true);
        onPointerEnter?.();
      }}
      onMouseLeave={() => {
        if (engagedRef.current) animateHoverState(false);
        onPointerLeave?.();
      }}
      onMouseDown={() => {
        animatePressState(true);
        onPointerDown?.();
      }}
      onMouseUp={() => {
        if (engagedRef.current) animatePressState(false);
        onPointerUp?.();
      }}
      style={{
        ...resolved,
        ...(fill.enabled ? { backgroundColor: fill.color } : {}),
        ...(needsRelative ? { position: 'relative' } : {}),
        ...(binds.length > 0 ? { motionBind: binds } : {}),
        cursor: disabled ? 'default' : (resolved.cursor ?? 'pointer'),
        hover: engaged || fill.enabled ? remainingHover : nativeHover,
        active: engaged ? remainingActive : nativeActive,
        ...(nativeFocusVisible ? { focusVisible: nativeFocusVisible } : {}),
      }}
    >
      {engaged && hasHoverLayer && nativeHover && (
        <div
          style={{
            position: 'absolute',
            top: 0,
            right: 0,
            bottom: 0,
            left: 0,
            opacity: 0,
            pointerEvents: 'none',
            ...(nativeHover.backgroundColor !== undefined
              ? { backgroundColor: nativeHover.backgroundColor }
              : {}),
            ...(nativeHover.background !== undefined ? { background: nativeHover.background } : {}),
            ...(nativeHover.borderColor !== undefined
              ? {
                  borderColor: nativeHover.borderColor,
                  borderWidth: nativeHover.borderWidth ?? resolved.borderWidth ?? 1,
                }
              : {}),
            ...(resolved.borderRadius !== undefined ? { borderRadius: resolved.borderRadius } : {}),
            ...(resolved.borderTopLeftRadius !== undefined
              ? { borderTopLeftRadius: resolved.borderTopLeftRadius }
              : {}),
            ...(resolved.borderTopRightRadius !== undefined
              ? { borderTopRightRadius: resolved.borderTopRightRadius }
              : {}),
            ...(resolved.borderBottomRightRadius !== undefined
              ? { borderBottomRightRadius: resolved.borderBottomRightRadius }
              : {}),
            ...(resolved.borderBottomLeftRadius !== undefined
              ? { borderBottomLeftRadius: resolved.borderBottomLeftRadius }
              : {}),
            ...(resolved.cornerSmoothing !== undefined
              ? { cornerSmoothing: resolved.cornerSmoothing }
              : {}),
            motionBind: hoverBind,
          }}
        />
      )}
      {children}
    </Button>
  );
}

/** KazumiGX pressable dispatcher choosing static fast-path or smooth compositor hover transitions. */
function renderKgxPressable(
  {
    children: content,
    style,
    id,
    role,
    ariaLabel,
    ariaChecked,
    ariaExpanded,
    ariaPressed,
    disabled,
    pressableRef,
    onActivate,
    onSecondaryPress,
    onKeyDown,
    onPointerEnter,
    onPointerLeave,
    onPointerDown,
    onPointerUp,
  }: HostPressableProps,
  context: RenderContext,
) {
  const resolved = styleFor(style, context);
  const children = textScope(style, content, context);
  const nativeHover = disabled
    ? undefined
    : (resolved.hover ?? (style ? undefined : { backgroundColor: '#32333e' }));
  const nativeActive = disabled ? undefined : resolved.active;
  const nativeFocusVisible = {
    outlineColor: '#9bb6ff',
    outlineWidth: 2,
    ...resolved.focusVisible,
  };
  const forwardRef = pressableRef
    ? (node: PublicInstance | null) => assignRef(pressableRef, node)
    : undefined;
  const baseStyle: StyleDesc = {
    color: resolveColorToCss(colorToken('textPrimary'), context.theme, false),
    ...resolved,
  };
  const transitionMs = style?.transitionMs ?? 0;
  if (
    transitionMs > 0 &&
    !context.viewport.reducedMotion &&
    (nativeHover !== undefined || nativeActive !== undefined)
  ) {
    return (
      <KgxAnimatedPressable
        forwardRef={forwardRef}
        id={id}
        role={role}
        ariaLabel={ariaLabel}
        ariaExpanded={ariaExpanded}
        ariaSelected={ariaPressed ?? ariaChecked}
        disabled={disabled}
        transitionMs={transitionMs}
        resolved={baseStyle}
        nativeHover={nativeHover}
        nativeActive={nativeActive}
        nativeFocusVisible={nativeFocusVisible}
        onActivate={onActivate}
        onSecondaryPress={kgxSecondaryHandler(onSecondaryPress)}
        onKeyDown={kgxKeyHandler(onKeyDown)}
        onPointerEnter={onPointerEnter}
        onPointerLeave={onPointerLeave}
        onPointerDown={onPointerDown}
        onPointerUp={onPointerUp}
      >
        {children}
      </KgxAnimatedPressable>
    );
  }
  return (
    <Button
      ref={forwardRef}
      testId={id}
      role={role}
      aria-label={ariaLabel}
      aria-expanded={ariaExpanded}
      aria-selected={ariaPressed ?? ariaChecked}
      disabled={disabled}
      onClick={(event) =>
        onActivate?.({
          source: event.key ? 'keyboard' : event.button === 0 ? 'pointer' : 'programmatic',
        })
      }
      onAuxClick={kgxSecondaryHandler(onSecondaryPress)}
      onKeyDown={kgxKeyHandler(onKeyDown)}
      onMouseEnter={onPointerEnter}
      onMouseLeave={onPointerLeave}
      onMouseDown={onPointerDown}
      onMouseUp={onPointerUp}
      style={{
        ...baseStyle,
        cursor: disabled ? 'default' : (resolved.cursor ?? 'pointer'),
        hover: nativeHover,
        active: nativeActive,
        focusVisible: nativeFocusVisible,
      }}
    >
      {children}
    </Button>
  );
}

export function KgxPressable({
  props,
  context,
}: {
  readonly props: HostPressableProps;
  readonly context: RenderContext;
}) {
  const around = useContext(PressBubble);
  if (!around) return renderKgxPressable(props, context);
  const onActivate: HostPressableProps['onActivate'] = (info) => {
    props.onActivate?.(info);
    if (!props.stopPropagation) around();
  };
  return renderKgxPressable({ ...props, onActivate }, context);
}
