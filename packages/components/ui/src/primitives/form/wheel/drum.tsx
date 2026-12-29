/* SPDX-License-Identifier: Apache-2.0. */
import * as React from 'react';
import { insets, pct, px, SolidMaterial, transparentColor, type UiStyleSpec } from '@kgx/ir';
import type { HostSurfacePointerEvent, HostSurfaceWheelEvent } from '@kgx/host';
import { composeStyles } from '../../../styles/sheet.js';
import { useKgxUi } from '../../context.js';
import { Box, Pressable, Text } from '../../elements.js';
import { KgxIcon } from '../../icons/lucide.js';
import { createSpring, type Spring } from '../../kit/spring.js';
import { normalizeSystemIcon } from '../../layout/style-context.js';
import {
  computeWheelFacet,
  findTappedSlot,
  isDiscreteWheelClick,
  matchWheelTypeahead,
  mod,
  nextEnabledSlot,
  normalizeWheelDeltaPx,
  projectFlickTarget,
  resolveOptionIndex,
  rubberBandClamp,
  shortestLoopSlot,
  visibleDrumSlots,
  WHEEL_DRAG_STEP_PX,
  WHEEL_DRUM_HEIGHT_PX,
  WHEEL_ROW_HEIGHT_PX,
  WHEEL_SCROLL_STEP_PX,
  WHEEL_SETTLE_DAMPING,
  WHEEL_SETTLE_STIFFNESS,
  WHEEL_TRACK_DAMPING,
  WHEEL_TRACK_STIFFNESS,
  type PickerStyleOption,
} from './math.js';
import { useSay } from '../../provider/language.js';

export interface WheelDrumProps<T extends string = string> {
  readonly id?: string;
  readonly ariaLabel?: string;
  readonly options: readonly PickerStyleOption<T>[];
  readonly value: T;
  readonly onChange: (value: T) => void;
  /** Stationary inline unit label rendered beside the center value (e.g. `hours`, `min`, `sec`). */
  readonly unit?: string;
  /** Minimum reserved width for the stationary unit label so numbers never shift when pluralizing. */
  readonly unitWidthPx?: number;
  /** Enables seamless infinite wrap-around scrolling (ideal for circular hours/minutes). */
  readonly loop?: boolean;
  /** Horizontal alignment of the scrolling values (`right` by default when `unit` is set). */
  readonly align?: 'left' | 'center' | 'right';
  readonly widthPx?: number;
  readonly disabled?: boolean;
  readonly className?: string;
  readonly style?: UiStyleSpec;
}

interface DragState {
  readonly id: number;
  readonly startY: number;
  readonly startPos: number;
  lastY: number;
  lastTime: number;
  velocity: number;
  hasVelocity: boolean;
  moved: boolean;
}

/**
 * Single interactive 3D cylindrical wheel drum with spring-interpolated trackpad & mouse wheel
 * scrolling, smoothed flick inertia, optional infinite wrap-around, tap-to-roll, and keyboard
 * typeahead navigation.
 */
export function WheelDrum<T extends string = string>({
  id,
  ariaLabel,
  options,
  value,
  onChange,
  unit,
  unitWidthPx,
  loop = false,
  align,
  widthPx,
  disabled = false,
  className,
  style,
}: WheelDrumProps<T>): React.ReactElement {
  const t = useSay();
  const { viewport } = useKgxUi();
  const activeIdx = Math.max(
    0,
    options.findIndex((o) => o.value === value),
  );

  const [drumPos, setDrumPos] = React.useState(activeIdx);
  const springRef = React.useRef<Spring | null>(null);
  const posRef = React.useRef(activeIdx);
  const springTargetRef = React.useRef(activeIdx);
  const wheelTargetRef = React.useRef(activeIdx);
  const lastEmittedRef = React.useRef<T | null>(null);
  const onChangeRef = React.useRef(onChange);
  const optionsRef = React.useRef(options);
  const activeIdxRef = React.useRef(activeIdx);
  const loopRef = React.useRef(loop);
  const reducedRef = React.useRef(viewport.reducedMotion);
  const disabledRef = React.useRef(disabled);
  onChangeRef.current = onChange;
  optionsRef.current = options;
  activeIdxRef.current = activeIdx;
  loopRef.current = loop;
  reducedRef.current = viewport.reducedMotion;
  disabledRef.current = disabled;

  const dragRef = React.useRef<DragState | null>(null);
  const wheelActiveRef = React.useRef(false);
  const suppressClickUntilRef = React.useRef(0);
  const wheelSettleRef = React.useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const typeBufferRef = React.useRef<{ text: string; until: number }>({ text: '', until: 0 });

  React.useLayoutEffect(() => {
    const spring = createSpring(
      activeIdxRef.current,
      WHEEL_SETTLE_STIFFNESS,
      WHEEL_SETTLE_DAMPING,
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

  /** Synchronizes spring value directly to `pos` so subsequent animations launch from the exact live angle. */
  const jumpTo = React.useCallback((pos: number) => {
    posRef.current = pos;
    springTargetRef.current = pos;
    wheelTargetRef.current = pos;
    if (springRef.current) springRef.current.set(pos, true);
    else setDrumPos(pos);
  }, []);

  const emitIndex = React.useCallback((idx: number) => {
    const opt = optionsRef.current[idx];
    if (!opt || idx === activeIdxRef.current || lastEmittedRef.current === opt.value) return;
    lastEmittedRef.current = opt.value;
    onChangeRef.current(opt.value);
  }, []);

  /** Smoothly rolls the cylinder to the nearest enabled slot for `slotTarget`. */
  const commitSlot = React.useCallback(
    (slotTarget: number, velocity = 0) => {
      const opts = optionsRef.current;
      if (opts.length === 0) return;
      const isLoop = loopRef.current && opts.length > 2;
      const clampedSlot = isLoop
        ? Math.round(slotTarget)
        : Math.max(0, Math.min(opts.length - 1, Math.round(slotTarget)));
      const optIdx = resolveOptionIndex(opts, clampedSlot, isLoop);
      const finalSlot = isLoop ? shortestLoopSlot(clampedSlot, optIdx, opts.length) : optIdx;

      springTargetRef.current = finalSlot;
      wheelTargetRef.current = finalSlot;
      if (springRef.current) {
        springRef.current.tune(WHEEL_SETTLE_STIFFNESS, WHEEL_SETTLE_DAMPING);
        springRef.current.set(finalSlot, reducedRef.current, velocity);
      } else {
        posRef.current = finalSlot;
        setDrumPos(finalSlot);
      }
      emitIndex(optIdx);
    },
    [emitIndex],
  );

  // Sync smoothly when `value` changes externally (e.g. preset button).
  React.useEffect(() => {
    if (lastEmittedRef.current !== null && options[activeIdx]?.value === lastEmittedRef.current) {
      lastEmittedRef.current = null;
      return;
    }
    lastEmittedRef.current = null;
    if (dragRef.current || wheelActiveRef.current || options.length === 0) return;

    const isLoop = loop && options.length > 2;
    const currentSlot = Math.round(springTargetRef.current);
    const currentIdx = isLoop
      ? mod(currentSlot, options.length)
      : Math.max(0, Math.min(options.length - 1, currentSlot));
    if (currentIdx === activeIdx) return;

    const nextSlot = isLoop ? shortestLoopSlot(currentSlot, activeIdx, options.length) : activeIdx;
    springTargetRef.current = nextSlot;
    wheelTargetRef.current = nextSlot;
    springRef.current?.tune(WHEEL_SETTLE_STIFFNESS, WHEEL_SETTLE_DAMPING);
    springRef.current?.set(nextSlot, reducedRef.current);
  }, [activeIdx, options, loop]);

  const stepSelection = (delta: number) => {
    if (disabled || options.length === 0) return;
    const isLoop = loop && options.length > 2;
    const next = nextEnabledSlot(options, Math.round(springTargetRef.current), delta, isLoop);
    if (next !== null) commitSlot(next);
  };

  const onWheelEvent = React.useCallback(
    (ev: HostSurfaceWheelEvent) => {
      if (disabledRef.current || optionsRef.current.length === 0) return;
      const dy = normalizeWheelDeltaPx(ev.deltaY, ev.deltaMode);
      if (Math.abs(dy) < 0.1) return;
      ev.preventDefault();
      ev.stopPropagation?.();

      const opts = optionsRef.current;
      const isLoop = loopRef.current && opts.length > 2;
      if (isDiscreteWheelClick(dy, ev.deltaMode, wheelActiveRef.current)) {
        clearTimeout(wheelSettleRef.current);
        const step = Math.sign(dy) * Math.max(1, Math.round(Math.abs(dy) / 100));
        commitSlot(Math.round(springTargetRef.current) + step);
        return;
      }

      if (!wheelActiveRef.current) {
        wheelActiveRef.current = true;
        wheelTargetRef.current = posRef.current;
      }
      const rawNext = wheelTargetRef.current + dy / WHEEL_SCROLL_STEP_PX;
      const nextPos = isLoop ? rawNext : rubberBandClamp(rawNext, Math.max(0, opts.length - 1));
      wheelTargetRef.current = nextPos;
      springTargetRef.current = nextPos;
      if (springRef.current) {
        springRef.current.tune(WHEEL_TRACK_STIFFNESS, WHEEL_TRACK_DAMPING);
        springRef.current.set(nextPos, reducedRef.current);
      } else {
        posRef.current = nextPos;
        setDrumPos(nextPos);
      }
      emitIndex(resolveOptionIndex(opts, nextPos, isLoop));
      clearTimeout(wheelSettleRef.current);
      wheelSettleRef.current = setTimeout(() => {
        wheelActiveRef.current = false;
        commitSlot(wheelTargetRef.current);
      }, 90);
    },
    [commitSlot, emitIndex],
  );

  const onPointerDownEvent = (ev: HostSurfacePointerEvent) => {
    if (disabled || options.length === 0 || (ev.pointerType === 'mouse' && ev.button !== 0)) return;
    clearTimeout(wheelSettleRef.current);
    wheelActiveRef.current = false;
    jumpTo(posRef.current);
    ev.setPointerCapture();
    const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
    dragRef.current = {
      id: ev.pointerId,
      startY: ev.clientY,
      startPos: posRef.current,
      lastY: ev.clientY,
      lastTime: now,
      velocity: 0,
      hasVelocity: false,
      moved: false,
    };
  };

  const onPointerMoveEvent = (ev: HostSurfacePointerEvent) => {
    const drag = dragRef.current;
    if (!drag || drag.id !== ev.pointerId) return;
    const totalDy = ev.clientY - drag.startY;
    if (!drag.moved && Math.abs(totalDy) > 3) drag.moved = true;
    if (!drag.moved) return;

    const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
    const dtSec = Math.max(0.006, (now - drag.lastTime) / 1000);
    const instVel = Math.max(
      -36,
      Math.min(36, -(ev.clientY - drag.lastY) / WHEEL_DRAG_STEP_PX / dtSec),
    );
    drag.velocity = drag.hasVelocity ? drag.velocity * 0.52 + instVel * 0.48 : instVel;
    drag.hasVelocity = true;
    drag.lastY = ev.clientY;
    drag.lastTime = now;

    const isLoop = loop && options.length > 2;
    const rawPos = drag.startPos - totalDy / WHEEL_DRAG_STEP_PX;
    const nextPos = isLoop ? rawPos : rubberBandClamp(rawPos, Math.max(0, options.length - 1));
    jumpTo(nextPos);
    emitIndex(resolveOptionIndex(options, nextPos, isLoop));
  };

  const finishDrag = (ev?: HostSurfacePointerEvent) => {
    const drag = dragRef.current;
    if (!drag || (ev && drag.id !== ev.pointerId)) return;
    dragRef.current = null;
    if (ev?.hasPointerCapture()) ev.releasePointerCapture();
    const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
    const isLoop = loop && options.length > 2;

    if (drag.moved) {
      suppressClickUntilRef.current = now + 120;
      const vel = now - drag.lastTime > 75 ? 0 : drag.velocity;
      const target = projectFlickTarget(posRef.current, vel, options.length, isLoop);
      commitSlot(target, Math.max(-22, Math.min(22, vel * 0.72)));
    } else if (ev) {
      const tappedSlot = findTappedSlot(options, posRef.current, ev.clientY - ev.rect.top, isLoop);
      if (tappedSlot !== null) {
        suppressClickUntilRef.current = now + 120;
        commitSlot(tappedSlot);
      }
    }
  };

  const handleKeyDown = (ev: { readonly key: string; preventDefault: () => void }) => {
    if (disabled || options.length === 0) return;
    const nav: Readonly<Record<string, () => void>> = {
      ArrowUp: () => stepSelection(-1),
      ArrowDown: () => stepSelection(1),
      PageUp: () => stepSelection(-5),
      PageDown: () => stepSelection(5),
      Home: () => commitSlot(0),
      End: () => commitSlot(Math.max(0, options.length - 1)),
    };
    const action = nav[ev.key];
    if (action) return void (ev.preventDefault(), action());
    if (ev.key.length === 1 && /^[0-9a-zA-Z]$/.test(ev.key)) {
      const now = Date.now();
      const buf =
        now <= typeBufferRef.current.until
          ? `${typeBufferRef.current.text}${ev.key.toLowerCase()}`
          : ev.key.toLowerCase();
      typeBufferRef.current = { text: buf, until: now + 650 };
      const idx = matchWheelTypeahead(options, buf);
      if (idx >= 0) {
        ev.preventDefault();
        const looped = loop && options.length > 2;
        commitSlot(
          looped ? shortestLoopSlot(Math.round(springTargetRef.current), idx, options.length) : idx,
        );
      }
    }
  };

  const isLoop = loop && options.length > 2;
  const centerTop = Math.round((WHEEL_DRUM_HEIGHT_PX - WHEEL_ROW_HEIGHT_PX) / 2);
  const visibleSlots = visibleDrumSlots(drumPos, options.length, isLoop);
  const resolvedAlign = align ?? (unit ? 'right' : 'center');
  const originX = resolvedAlign === 'right' ? 1 : resolvedAlign === 'left' ? 0 : 0.5;
  const rowJustify =
    resolvedAlign === 'right' ? 'end' : resolvedAlign === 'left' ? 'start' : 'center';
  const reservedUnitW = unit ? (unitWidthPx ?? Math.max(32, unit.length * 8 + 6)) : 0;
  const uniqueModKeys = options.length >= 10;

  return (
    <Box
      id={id}
      role="listbox"
      tabIndex={disabled ? -1 : 0}
      ariaLabel={ariaLabel ?? t('Wheel picker')}
      className={className}
      dataKind="picker-wheel"
      onPointerDownEvent={onPointerDownEvent}
      onPointerMoveEvent={onPointerMoveEvent}
      onPointerUpEvent={finishDrag}
      onPointerCancel={() => finishDrag()}
      onWheelEvent={onWheelEvent}
      onKeyDown={handleKeyDown}
      style={composeStyles(
        {
          layout: {
            position: 'relative',
            ...(widthPx !== undefined
              ? { width: px(widthPx), flexShrink: 0 }
              : { flexGrow: 1, minWidth: px(0) }),
            height: px(WHEEL_DRUM_HEIGHT_PX),
            display: 'flex',
            direction: 'row',
            alignItems: 'center',
            justifyContent: 'center',
            gap: px(6),
            overflow: 'hidden',
          },
          material: new SolidMaterial(transparentColor),
          border: { width: 0, style: 'none', color: transparentColor },
          opacity: disabled ? 0.5 : 1,
          selectNone: true,
          cursor: disabled ? 'default' : 'grab',
        },
        style,
      )}
    >
      <Box
        style={{
          layout: {
            position: 'relative',
            width: unit ? px(34) : pct(100),
            height: px(WHEEL_DRUM_HEIGHT_PX),
            flexShrink: 0,
          },
          pointerEvents: 'none',
        }}
      >
        {visibleSlots.map((slot) => {
          const idx = isLoop ? mod(slot, options.length) : slot;
          const opt = options[idx];
          if (!opt) return null;
          const delta = slot - drumPos;
          const geom = computeWheelFacet(delta);
          if (!geom) return null;
          const optDisabled = disabled || Boolean(opt.disabled);
          return (
            <Pressable
              key={uniqueModKeys ? opt.value : `${opt.value}-${slot}`}
              role="option"
              tabIndex={-1}
              ariaSelected={idx === activeIdx && Math.abs(delta) < 0.55}
              disabled={optDisabled}
              onActivate={() => {
                const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
                if (optDisabled || now < suppressClickUntilRef.current) return;
                commitSlot(slot);
              }}
              style={{
                layout: {
                  position: 'absolute',
                  inset: { top: px(centerTop), left: px(0) },
                  width: pct(100),
                  height: px(WHEEL_ROW_HEIGHT_PX),
                  display: 'flex',
                  direction: 'row',
                  alignItems: 'center',
                  justifyContent: rowJustify,
                  gap: px(6),
                  padding: unit ? insets(0) : insets(0, 8),
                  zIndex: geom.isCenter ? 3 : 2,
                },
                material: new SolidMaterial(transparentColor),
                border: { width: 0, style: 'none', color: transparentColor },
                transform: {
                  translateY: geom.translateY,
                  scaleX: geom.scaleX,
                  scaleY: geom.scaleY,
                  originX,
                  originY: 0.5,
                },
                opacity: geom.opacity,
                cursor: optDisabled ? 'default' : 'pointer',
                pointerEvents: 'none',
                selectNone: true,
              }}
            >
              {opt.icon !== undefined && <KgxIcon icon={normalizeSystemIcon(opt.icon)} size={14} />}
              <Text
                size={18}
                weight={400}
                tone={geom.isCenter ? 'primary' : 'secondary'}
                style={{
                  typography: {
                    whiteSpace: 'nowrap',
                    truncate: true,
                    align: resolvedAlign,
                    tabularNums: true,
                  },
                }}
              >
                {opt.label}
              </Text>
            </Pressable>
          );
        })}
      </Box>

      {unit !== undefined && (
        <Text
          ariaHidden
          size={14}
          weight={600}
          tone="primary"
          style={{
            layout: { width: px(reservedUnitW), flexShrink: 0, zIndex: 4 },
            typography: { whiteSpace: 'nowrap', align: 'left' },
            pointerEvents: 'none',
            selectNone: true,
          }}
        >
          {unit}
        </Text>
      )}
    </Box>
  );
}
