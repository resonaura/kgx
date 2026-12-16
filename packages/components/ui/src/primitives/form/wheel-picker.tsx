/* SPDX-License-Identifier: Apache-2.0. */
import * as React from 'react';
import {
  colorToken,
  corners,
  GradientMaterial,
  insets,
  pct,
  px,
  rgba,
  SolidMaterial,
  transparentColor,
  type UiStyleSpec,
} from '@kgx/ir';
import type { HostSurfacePointerEvent, HostSurfaceWheelEvent } from '@kgx/host';
import { composeStyles } from '../../styles/sheet.js';
import { useKgxUi } from '../context.js';
import { Box, Pressable, Text } from '../elements.js';
import { KgxIcon } from '../icons/lucide.js';
import type { IconSource } from '../icons/types.js';
import { createSpring, type Spring } from '../kit/spring.js';
import { normalizeSystemIcon } from '../layout/style-context.js';

export interface PickerStyleOption<T extends string = string> {
  readonly value: T;
  readonly label: string;
  readonly icon?: IconSource;
  readonly disabled?: boolean;
}

const DRUM_HEIGHT_PX = 184;
const ROW_HEIGHT_PX = 34;
const LENS_HEIGHT_PX = 36;
const DRUM_RADIUS_PX = 88;
const PERSPECTIVE_DEPTH_PX = 215;
const ANGLE_STEP_RAD = 0.44; // ~25.2 deg per slot
const DRAG_STEP_PX = 36;
const WHEEL_STEP_PX = 44;

function rubberBandClamp(pos: number, maxIndex: number): number {
  if (pos < 0) return pos * 0.32;
  if (pos > maxIndex) return maxIndex + (pos - maxIndex) * 0.32;
  return pos;
}

function nearestEnabledIndex<T extends string>(
  options: readonly PickerStyleOption<T>[],
  target: number,
): number {
  if (options.length === 0) return 0;
  const clamped = Math.max(0, Math.min(options.length - 1, Math.round(target)));
  if (!options[clamped]?.disabled) return clamped;
  for (let dist = 1; dist < options.length; dist++) {
    const up = clamped + dist;
    if (up < options.length && !options[up]?.disabled) return up;
    const down = clamped - dist;
    if (down >= 0 && !options[down]?.disabled) return down;
  }
  return clamped;
}

function findTappedOptionIndex<T extends string>(
  options: readonly PickerStyleOption<T>[],
  drumPos: number,
  localY: number,
): number | null {
  let bestIdx: number | null = null;
  let bestDist = ROW_HEIGHT_PX * 0.9;
  const drumMidY = DRUM_HEIGHT_PX / 2;
  for (let i = 0; i < options.length; i++) {
    if (options[i]?.disabled) continue;
    const theta = (i - drumPos) * ANGLE_STEP_RAD;
    if (Math.abs(theta) > 1.48) continue;
    const centerY = drumMidY + DRUM_RADIUS_PX * Math.sin(theta);
    const dist = Math.abs(localY - centerY);
    if (dist <= bestDist) {
      bestDist = dist;
      bestIdx = i;
    }
  }
  return bestIdx;
}

/**
 * 3D cylindrical wheel picker with drag inertia, trackpad wheel scrolling,
 * keyboard arrow navigation, and perspective scaling across renderers.
 */
export function WheelPickerView<T extends string>({
  id,
  label,
  options,
  value,
  onChange,
  disabled = false,
  className,
  style,
}: {
  readonly id?: string;
  readonly label?: string;
  readonly options: readonly PickerStyleOption<T>[];
  readonly value: T;
  readonly onChange: (value: T) => void;
  readonly disabled?: boolean;
  readonly className?: string;
  readonly style?: UiStyleSpec;
}): React.ReactElement {
  const { theme, viewport } = useKgxUi();
  const activeIdx = Math.max(
    0,
    options.findIndex((o) => o.value === value),
  );

  const [drumPos, setDrumPos] = React.useState(activeIdx);
  const springRef = React.useRef<Spring | null>(null);
  const posRef = React.useRef(activeIdx);
  const springTargetRef = React.useRef(activeIdx);
  const onChangeRef = React.useRef(onChange);
  onChangeRef.current = onChange;
  const optionsRef = React.useRef(options);
  optionsRef.current = options;
  const activeIdxRef = React.useRef(activeIdx);
  activeIdxRef.current = activeIdx;
  const reducedRef = React.useRef(viewport.reducedMotion);
  reducedRef.current = viewport.reducedMotion;
  const disabledRef = React.useRef(disabled);
  disabledRef.current = disabled;

  const dragRef = React.useRef<{
    id: number;
    startY: number;
    startPos: number;
    lastY: number;
    lastTime: number;
    velocity: number;
    moved: boolean;
  } | null>(null);
  const wheelActiveRef = React.useRef(false);
  const suppressClickUntilRef = React.useRef(0);
  const wheelSettleRef = React.useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  React.useLayoutEffect(() => {
    const spring = createSpring(
      activeIdxRef.current,
      480,
      44,
      (val) => {
        posRef.current = val;
        setDrumPos(val);
      },
      () => reducedRef.current,
    );
    springRef.current = spring;
    return () => {
      springRef.current = null;
      spring.stop();
      clearTimeout(wheelSettleRef.current);
    };
  }, []);

  React.useEffect(() => {
    if (dragRef.current || wheelActiveRef.current) return;
    if (Math.abs(springTargetRef.current - activeIdx) > 0.001) {
      springTargetRef.current = activeIdx;
      springRef.current?.set(activeIdx, reducedRef.current);
    }
  }, [activeIdx]);

  const commitIndex = React.useCallback((index: number, velocity = 0) => {
    const opts = optionsRef.current;
    if (opts.length === 0) return;
    const targetIdx = nearestEnabledIndex(opts, index);
    const targetOpt = opts[targetIdx];
    springTargetRef.current = targetIdx;
    springRef.current?.set(targetIdx, reducedRef.current, velocity);
    if (targetOpt && targetIdx !== activeIdxRef.current) {
      onChangeRef.current(targetOpt.value);
    }
  }, []);

  const stepSelection = (delta: number) => {
    if (disabled || options.length === 0) return;
    let next = activeIdx + delta;
    while (next >= 0 && next < options.length) {
      const candidate = options[next];
      if (candidate && !candidate.disabled) {
        commitIndex(next);
        return;
      }
      next += delta > 0 ? 1 : -1;
    }
  };

  const onWheelEvent = React.useCallback(
    (ev: HostSurfaceWheelEvent) => {
      if (disabledRef.current || optionsRef.current.length === 0) return;
      const mult = ev.deltaMode === 1 ? 16 : 1;
      const dy = ev.deltaY * mult;
      if (Math.abs(dy) < 0.1) return;
      ev.preventDefault();
      ev.stopPropagation?.();

      wheelActiveRef.current = true;
      springRef.current?.stop();
      const maxIdx = Math.max(0, optionsRef.current.length - 1);
      const nextPos = Math.max(0, Math.min(maxIdx, posRef.current + dy / WHEEL_STEP_PX));
      posRef.current = nextPos;
      springTargetRef.current = nextPos;
      setDrumPos(nextPos);

      const rounded = nearestEnabledIndex(optionsRef.current, nextPos);
      const candidate = optionsRef.current[rounded];
      if (candidate && rounded !== activeIdxRef.current) {
        onChangeRef.current(candidate.value);
      }

      clearTimeout(wheelSettleRef.current);
      wheelSettleRef.current = setTimeout(() => {
        wheelActiveRef.current = false;
        commitIndex(posRef.current);
      }, 120);
    },
    [commitIndex],
  );

  const onPointerDownEvent = (ev: HostSurfacePointerEvent) => {
    if (disabled || options.length === 0) return;
    if (ev.pointerType === 'mouse' && ev.button !== 0) return;
    clearTimeout(wheelSettleRef.current);
    springRef.current?.stop();
    ev.setPointerCapture();
    const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
    dragRef.current = {
      id: ev.pointerId,
      startY: ev.clientY,
      startPos: posRef.current,
      lastY: ev.clientY,
      lastTime: now,
      velocity: 0,
      moved: false,
    };
  };

  const onPointerMoveEvent = (ev: HostSurfacePointerEvent) => {
    const drag = dragRef.current;
    if (!drag || drag.id !== ev.pointerId) return;
    const totalDy = ev.clientY - drag.startY;
    if (!drag.moved && Math.abs(totalDy) > 4) {
      drag.moved = true;
    }
    if (!drag.moved) return;

    const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
    const dt = Math.max(8, now - drag.lastTime) / 1000;
    const stepDelta = -(ev.clientY - drag.lastY) / DRAG_STEP_PX;
    drag.velocity = Math.max(-6, Math.min(6, stepDelta / dt));
    drag.lastY = ev.clientY;
    drag.lastTime = now;

    const rawPos = drag.startPos - totalDy / DRAG_STEP_PX;
    const bounded = rubberBandClamp(rawPos, Math.max(0, options.length - 1));
    posRef.current = bounded;
    springTargetRef.current = bounded;
    setDrumPos(bounded);

    const rounded = nearestEnabledIndex(options, bounded);
    const candidate = options[rounded];
    if (candidate && rounded !== activeIdxRef.current) {
      onChangeRef.current(candidate.value);
    }
  };

  const finishDrag = (ev?: HostSurfacePointerEvent) => {
    const drag = dragRef.current;
    if (!drag) return;
    if (ev && drag.id !== ev.pointerId) return;
    dragRef.current = null;
    if (ev?.hasPointerCapture()) ev.releasePointerCapture();
    if (drag.moved) {
      suppressClickUntilRef.current =
        (typeof performance !== 'undefined' ? performance.now() : Date.now()) + 120;
      const flickOffset =
        Math.abs(drag.velocity) > 1.8 ? Math.max(-1.5, Math.min(1.5, drag.velocity * 0.08)) : 0;
      const maxIdx = Math.max(0, options.length - 1);
      const projected = Math.max(0, Math.min(maxIdx, posRef.current + flickOffset));
      commitIndex(projected, drag.velocity);
    } else if (ev) {
      const localY = ev.clientY - ev.rect.top;
      const tappedIdx = findTappedOptionIndex(options, posRef.current, localY);
      if (tappedIdx !== null) {
        suppressClickUntilRef.current =
          (typeof performance !== 'undefined' ? performance.now() : Date.now()) + 120;
        commitIndex(tappedIdx);
      }
    }
  };

  const centerTop = Math.round((DRUM_HEIGHT_PX - ROW_HEIGHT_PX) / 2);
  const lensTop = Math.round((DRUM_HEIGHT_PX - LENS_HEIGHT_PX) / 2);

  return (
    <Box
      id={id}
      role="listbox"
      tabIndex={disabled ? -1 : 0}
      ariaLabel={label ?? 'Wheel picker'}
      className={className}
      dataKind="picker-wheel"
      onPointerDownEvent={onPointerDownEvent}
      onPointerMoveEvent={onPointerMoveEvent}
      onPointerUpEvent={finishDrag}
      onPointerCancel={() => finishDrag()}
      onWheelEvent={onWheelEvent}
      onKeyDown={(ev) => {
        if (ev.key === 'ArrowUp') {
          ev.preventDefault();
          stepSelection(-1);
        } else if (ev.key === 'ArrowDown') {
          ev.preventDefault();
          stepSelection(1);
        } else if (ev.key === 'Home') {
          ev.preventDefault();
          commitIndex(0);
        } else if (ev.key === 'End') {
          ev.preventDefault();
          commitIndex(Math.max(0, options.length - 1));
        }
      }}
      style={composeStyles(
        {
          layout: {
            position: 'relative',
            width: pct(100),
            minWidth: px(220),
            height: px(DRUM_HEIGHT_PX),
            overflow: 'hidden',
          },
          material: new SolidMaterial(colorToken('surfaceSecondary')),
          corners: corners(theme.palette.radii.card + 2, 'superellipse', 1.3),
          border: { width: 1, style: 'solid', color: colorToken('borderSubtle') },
          opacity: disabled ? 0.5 : 1,
          selectNone: true,
          cursor: disabled ? 'default' : 'grab',
        },
        style,
      )}
    >
      {/* Center 3D magnifying lens bar */}
      <Box
        ariaHidden
        style={{
          layout: {
            position: 'absolute',
            inset: { top: px(lensTop), left: px(8), right: px(8) },
            height: px(LENS_HEIGHT_PX),
            zIndex: 1,
          },
          material: new SolidMaterial(colorToken('selectionHighlight')),
          corners: corners(10, 'superellipse', 1.3),
          border: {
            width: 1,
            style: 'solid',
            color: colorToken('borderSubtle'),
          },
          shadows: [
            {
              offsetX: 0,
              offsetY: 2,
              blurRadius: 10,
              color: rgba(0, 0, 0, theme.mode === 'dark' ? 0.32 : 0.1),
            },
          ],
          pointerEvents: 'none',
        }}
      />

      {/* Cylindrical rotating facets */}
      {options.map((opt, idx) => {
        const delta = idx - drumPos;
        const theta = delta * ANGLE_STEP_RAD;
        if (Math.abs(theta) > 1.48) return null;

        const cosTheta = Math.max(0.06, Math.cos(theta));
        const translateY = Number((DRUM_RADIUS_PX * Math.sin(theta)).toFixed(2));
        const persp =
          PERSPECTIVE_DEPTH_PX / (PERSPECTIVE_DEPTH_PX + DRUM_RADIUS_PX * (1 - cosTheta));
        const scaleX = Number(persp.toFixed(3));
        const scaleY = Number(Math.max(0.24, cosTheta).toFixed(3));
        const opacity = Number(Math.max(0.06, Math.pow(cosTheta, 1.55)).toFixed(3));
        const isCenter = Math.abs(delta) < 0.45;
        const optDisabled = disabled || Boolean(opt.disabled);

        return (
          <Pressable
            key={opt.value}
            role="option"
            tabIndex={-1}
            ariaSelected={idx === activeIdx}
            disabled={optDisabled}
            onActivate={() => {
              const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
              if (optDisabled || now < suppressClickUntilRef.current) return;
              commitIndex(idx);
            }}
            style={{
              layout: {
                position: 'absolute',
                inset: { top: px(centerTop), left: px(0) },
                width: pct(100),
                height: px(ROW_HEIGHT_PX),
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: px(6),
                padding: insets(0, 18),
                zIndex: isCenter ? 3 : 2,
              },
              material: new SolidMaterial(transparentColor),
              border: { width: 0, style: 'none', color: transparentColor },
              transform: {
                translateY,
                scaleX,
                scaleY,
                originX: 0.5,
                originY: 0.5,
              },
              opacity,
              cursor: optDisabled ? 'default' : 'pointer',
              pointerEvents: 'none',
              selectNone: true,
            }}
          >
            {opt.icon !== undefined && (
              <KgxIcon icon={normalizeSystemIcon(opt.icon)} size={isCenter ? 14 : 13} />
            )}
            <Text
              size={isCenter ? 14.5 : 13.5}
              weight={isCenter ? 600 : 400}
              tone={isCenter ? 'primary' : 'secondary'}
              style={{ typography: { whiteSpace: 'nowrap', truncate: true, align: 'center' } }}
            >
              {opt.label}
            </Text>
          </Pressable>
        );
      })}

      {/* Top & bottom cylindrical depth fade shading */}
      <Box
        ariaHidden
        style={{
          layout: {
            position: 'absolute',
            inset: { top: px(0), left: px(0), right: px(0) },
            height: px(46),
            zIndex: 4,
          },
          material: new GradientMaterial(
            [
              { offset: 0, color: colorToken('surfaceSecondary') },
              { offset: 1, color: transparentColor },
            ],
            180,
          ),
          pointerEvents: 'none',
        }}
      />
      <Box
        ariaHidden
        style={{
          layout: {
            position: 'absolute',
            inset: { bottom: px(0), left: px(0), right: px(0) },
            height: px(46),
            zIndex: 4,
          },
          material: new GradientMaterial(
            [
              { offset: 0, color: transparentColor },
              { offset: 1, color: colorToken('surfaceSecondary') },
            ],
            180,
          ),
          pointerEvents: 'none',
        }}
      />
    </Box>
  );
}
