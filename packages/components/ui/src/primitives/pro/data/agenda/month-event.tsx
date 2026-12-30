/* SPDX-License-Identifier: Apache-2.0. */
import * as React from 'react';
import { corners, insets, pct, px, type UiStyleSpec } from '@kgx/ir';
import type { HostKeyEvent, HostSurfacePointerEvent } from '@kgx/host';
import { readingKey, useRtl } from '../../../../adaptive/direction.js';
import { composeStyles } from '../../../../styles/sheet.js';
import { useKgxUi } from '../../../context.js';
import { Box, Text } from '../../../elements.js';
import { CalendarDate } from '../../../date/model.js';
import { minutesToDateTime, toCalendarDateOnly } from './date.js';
import { normalizeSingleEvent, useFocusRegistry, useSpringMotionDrag } from './drag.js';
import { useSelectedBounds } from './selected.js';
import { resolvePillEventSurface } from './styles.js';
import {
  useAgendaContext,
  useAgendaNow,
  useAgendaStaticOverlay,
  type AgendaEvent,
  type NormalizedAgendaEvent,
} from './types.js';

export function AgendaMonthEvent({
  event: rawEvent,
  className,
  style,
  children,
}: {
  readonly event: NormalizedAgendaEvent | AgendaEvent;
  readonly className?: string;
  readonly style?: UiStyleSpec;
  readonly children?: React.ReactNode;
}): React.ReactElement {
  const ag = useAgendaContext();
  const rtl = useRtl();
  const now = useAgendaNow();
  const { viewport } = useKgxUi();
  const timeZone = ag?.timeZone ?? 'UTC';
  const compact = ag?.isCompact ?? false;

  const event = React.useMemo(
    () => normalizeSingleEvent(rawEvent, ag?.events, timeZone),
    [ag?.events, rawEvent, timeZone],
  );

  const isOverlay = useAgendaStaticOverlay() !== null;
  const isPast = Boolean(now && event.end.compare(minutesToDateTime(now)) <= 0);
  const isSelected = !isOverlay && ag?.selectedEventId === event.id;
  const selectedBounds = useSelectedBounds(isSelected);
  const [isDragging, setIsDragging] = React.useState(false);

  const elRef = useFocusRegistry(event.id, isOverlay ? undefined : ag?.registerEventFocus);
  const { motionRef, stopSprings, snapToOrigin, springBackFrom } = useSpringMotionDrag(
    viewport.reducedMotion,
  );
  const suppressClickRef = React.useRef(false);
  const dragRef = React.useRef<{
    readonly startX: number;
    readonly startY: number;
    moved: boolean;
  } | null>(null);

  const onPointerDownEvent = (ev: HostSurfacePointerEvent) => {
    ev.stopPropagation?.();
    if (ev.button !== 0 || !ag?.onEventMove || event.isReadOnly) return;
    ev.preventDefault?.();
    stopSprings();
    ev.setPointerCapture();
    dragRef.current = { startX: ev.clientX, startY: ev.clientY, moved: false };
  };

  const onPointerMoveEvent = (ev: HostSurfacePointerEvent) => {
    const sess = dragRef.current;
    if (!sess || !ag) return;
    const dx = ev.clientX - sess.startX;
    const dy = ev.clientY - sess.startY;
    motionRef.current?.set({ x: dx, y: dy });
    if (!sess.moved && (Math.abs(dx) > 3 || Math.abs(dy) > 3)) {
      sess.moved = true;
      setIsDragging(true);
      ag.setDragState({ type: 'moving-month', eventId: event.id });
    }
    if (sess.moved) {
      const hitDate = ag.hitTestMonthCell?.(ev.clientX, ev.clientY);
      if (hitDate) ag.setDropPreview({ dateStr: hitDate, color: event.color });
    }
  };

  const onPointerUpEvent = (ev: HostSurfacePointerEvent) => {
    const sess = dragRef.current;
    if (!sess) return;
    dragRef.current = null;
    ev.releasePointerCapture();
    setIsDragging(false);
    ag?.setDragState({ type: 'idle' });
    ag?.setDropPreview(null);
    if (!sess.moved) return;

    const hitDate = ag?.hitTestMonthCell?.(ev.clientX, ev.clientY);
    if (hitDate) {
      const parts = hitDate.split('-').map(Number);
      if (parts.length === 3) {
        const target = new CalendarDate(parts[0]!, parts[1]!, parts[2]!);
        const curStart = toCalendarDateOnly(event.start);
        const daysDiff = Math.round(
          (Date.UTC(target.year, target.month - 1, target.day) -
            Date.UTC(curStart.year, curStart.month - 1, curStart.day)) /
            86_400_000,
        );
        if (daysDiff !== 0) {
          suppressClickRef.current = true;
          snapToOrigin();
          const drop = (ev.altKey && ag?.onEventCopy) || ag?.onEventMove;
          drop?.(event.id, event.start.add({ days: daysDiff }), event.end.add({ days: daysDiff }));
          return;
        }
      }
    }
    springBackFrom(ev.clientX - sess.startX, ev.clientY - sess.startY);
  };

  const onPointerCancel = () => {
    dragRef.current = null;
    setIsDragging(false);
    ag?.setDragState({ type: 'idle' });
    ag?.setDropPreview(null);
    snapToOrigin();
  };

  const handleKeyDown = (ev: HostKeyEvent) => {
    if (ev.target !== ev.currentTarget || !ag) return;
    if ((ev.key === 'Enter' || ev.key === ' ') && !ev.altKey && !ev.ctrlKey && !ev.metaKey) {
      ev.preventDefault();
      ag.selectEvent(event.id);
      return;
    }
    if (
      !ag.onEventMove ||
      event.isReadOnly ||
      ev.altKey ||
      ev.ctrlKey ||
      ev.metaKey ||
      ev.shiftKey
    ) {
      return;
    }
    const key = readingKey(ev.key, rtl);
    const deltaDays =
      key === 'ArrowDown'
        ? 7
        : key === 'ArrowUp'
          ? -7
          : key === 'ArrowRight'
            ? 1
            : key === 'ArrowLeft'
              ? -1
              : 0;
    if (!deltaDays) return;
    ev.preventDefault();
    const target = toCalendarDateOnly(event.start).add({ days: deltaDays });
    const firstVisible = ag.visibleWeeks[0]?.[0];
    const lastVisible = ag.visibleWeeks.at(-1)?.at(-1);
    if (!firstVisible || !lastVisible) return;
    if (target.compare(firstVisible) < 0 || target.compare(lastVisible) > 0) return;
    ag.focusEventAfterChange?.(event.id);
    ag.onEventMove(
      event.id,
      event.start.add({ days: deltaDays }),
      event.end.add({ days: deltaDays }),
    );
  };

  const pill = resolvePillEventSurface({
    kind: 'monthCell',
    color: event.color,
    status: event.status,
    isPast,
    isSelected,
  });

  return (
    <Box
      boxRef={elRef}
      motionLayerRef={motionRef}
      motionLayer={{ x: 0, y: 0 }}
      role="button"
      tabIndex={0}
      ariaSelected={isSelected}
      stopPropagation
      className={className}
      dataKind="agenda-month-event"
      dataAttrs={{
        slot: 'agenda-month-event',
        'event-id': event.id,
        status: event.status,
        selected: isSelected || undefined,
        past: isPast || undefined,
        readonly: event.isReadOnly || undefined,
        dragging: isDragging || undefined,
      }}
      onPress={() => {
        if (suppressClickRef.current) {
          suppressClickRef.current = false;
          return;
        }
        ag?.selectEvent(event.id);
      }}
      onBoundsChange={selectedBounds}
      onPointerEnter={() => ag?.onEventHover?.(event.id)}
      onPointerLeave={() => ag?.onEventHover?.(null)}
      onPointerDownEvent={onPointerDownEvent}
      onPointerMoveEvent={onPointerMoveEvent}
      onPointerUpEvent={onPointerUpEvent}
      onPointerCancel={onPointerCancel}
      onKeyDown={handleKeyDown}
      style={composeStyles(
        {
          ...pill.style,
          layout: {
            width: pct(100),
            minWidth: px(0),
            display: 'flex',
            direction: 'row',
            alignItems: 'center',
            padding: insets(2, 6),
            position: 'relative',
            zIndex: isDragging ? 50 : 1,
            overflow: 'hidden',
          },
          corners: corners(5),
          cursor: isDragging ? 'grab' : 'pointer',
          selectNone: true,
        },
        style,
      )}
    >
      <Text
        size={compact ? 9 : 10}
        weight={500}
        style={{
          layout: { flexGrow: 1, minWidth: px(0) },
          typography: {
            color: pill.textColor,
            lineHeight: 1.25,
            truncate: true,
          },
        }}
      >
        {children ?? event.title}
      </Text>
    </Box>
  );
}
