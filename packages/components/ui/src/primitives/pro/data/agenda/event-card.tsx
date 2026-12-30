/* SPDX-License-Identifier: Apache-2.0. */
import * as React from 'react';
import { colorToken, corners, insets, pct, px, SolidMaterial, type UiStyleSpec } from '@kgx/ir';
import type { HostKeyEvent, HostSurfacePointerEvent } from '@kgx/host';
import { readingKey, useRtl } from '../../../../adaptive/direction.js';
import { composeStyles } from '../../../../styles/sheet.js';
import { Box } from '../../../elements.js';
import { useKgxUi } from '../../../context.js';
import { CalendarDate } from '../../../date/model.js';
import {
  clampToEndOfDay,
  formatHourCycleOption,
  isSameCalendarDay,
  minutesToDateTime,
  snapPixelsToMinutes,
  toCalendarDateOnly,
} from './date.js';
import { atStart } from './direction.js';
import { normalizeSingleEvent, useFocusRegistry, useSpringMotionDrag } from './drag.js';
import { AgendaEventTime, AgendaEventTitle } from './event-parts.js';
import { useSelectedBounds } from './selected.js';
import { AGENDA_EVENT_GAP, resolveEventAccent, resolveTimedEventSurface } from './styles.js';
import {
  useAgendaContext,
  useAgendaNow,
  type AgendaEvent,
  type NormalizedAgendaEvent,
} from './types.js';

export function AgendaEventCard({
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

  const event = React.useMemo(
    () => normalizeSingleEvent(rawEvent, ag?.events, timeZone),
    [ag?.events, rawEvent, timeZone],
  );

  const startHour = ag?.startHour ?? 0;
  const endHour = ag?.endHour ?? 24;
  const slotDuration = ag?.slotDuration ?? 60;
  const slotHeight = ag?.slotHeight ?? 60;
  const snapMinutes = ag?.snapMinutes ?? 5;
  const totalMinutes = (endHour - startHour) * 60;
  const pxPerMinute = slotHeight / slotDuration;

  const clampedEnd = clampToEndOfDay(event.start, event.end);
  const endMinsOfDay = isSameCalendarDay(clampedEnd, event.start)
    ? clampedEnd.hour * 60 + clampedEnd.minute
    : 1440;
  const durationMinutes = Math.max(
    endMinsOfDay - (event.start.hour * 60 + event.start.minute),
    snapMinutes,
  );
  const topPx = ((event.start.hour - startHour) * 60 + event.start.minute) * pxPerMinute;
  const baseHeightPx = durationMinutes * pxPerMinute;
  const displayHeightPx = Math.max(20, baseHeightPx - AGENDA_EVENT_GAP);
  const isShort = baseHeightPx < 36;
  const isPast = Boolean(now && event.end.compare(minutesToDateTime(now)) <= 0);
  const isSelected = ag?.selectedEventId === event.id;
  const selectedBounds = useSelectedBounds(isSelected);
  const layout = ag?.getEventLayout(event.id) ?? { columnIndex: 0, totalColumns: 1 };

  const [isDragging, setIsDragging] = React.useState(false);
  const [isResizing, setIsResizing] = React.useState(false);
  const [isHovered, setIsHovered] = React.useState(false);
  const [isFocused, setIsFocused] = React.useState(false);
  const [cardWidth, setCardWidth] = React.useState(120);

  const boxElRef = useFocusRegistry(event.id, ag?.registerEventFocus);
  const { motionRef, stopSprings, snapToOrigin, springBackFrom } = useSpringMotionDrag(
    viewport.reducedMotion,
  );
  const suppressClickRef = React.useRef(false);
  const dragSessionRef = React.useRef<{
    readonly startX: number;
    readonly startY: number;
    moved: boolean;
  } | null>(null);
  const resizeSessionRef = React.useRef<{
    readonly startY: number;
    readonly minDelta: number;
    readonly maxDelta: number;
  } | null>(null);

  const timeFmt = React.useMemo(
    () =>
      new Intl.DateTimeFormat(ag?.locale, {
        hour: 'numeric',
        minute: '2-digit',
        timeZone,
        ...formatHourCycleOption(ag?.hourCycle),
      }),
    [ag?.hourCycle, ag?.locale, timeZone],
  );

  const colCount = ag?.visibleDays.length ?? 1;
  const colWidthPx =
    ag && ag.daysViewportWidth > 0 && colCount > 0 ? ag.daysViewportWidth / colCount : 0;

  const onDragPointerDown = (ev: HostSurfacePointerEvent) => {
    ev.stopPropagation?.();
    if (ev.button !== 0 || !ag?.onEventMove || event.isReadOnly) return;
    ev.preventDefault?.();
    stopSprings();
    ev.setPointerCapture();
    dragSessionRef.current = { startX: ev.clientX, startY: ev.clientY, moved: false };
  };

  const onDragPointerMove = (ev: HostSurfacePointerEvent) => {
    const sess = dragSessionRef.current;
    if (!sess || !ag) return;
    const dx = ev.clientX - sess.startX;
    const dy = ev.clientY - sess.startY;
    motionRef.current?.set({ x: dx, y: dy });
    if (!sess.moved && (Math.abs(dx) > 3 || Math.abs(dy) > 3)) {
      sess.moved = true;
      setIsDragging(true);
      ag.setDragState({ type: 'moving', eventId: event.id });
    }
    if (sess.moved) {
      const minutesDelta = Math.round(
        snapPixelsToMinutes(dy, pxPerMinute, snapMinutes) / pxPerMinute,
      );
      const daysDelta = colWidthPx > 0 ? Math.round(dx / colWidthPx) : 0;
      const targetStart = event.start.add({ days: daysDelta, minutes: minutesDelta });
      const targetDate = new CalendarDate(targetStart.year, targetStart.month, targetStart.day);
      ag.setDropPreview({
        dateStr: targetDate.toString(),
        topPx: ((targetStart.hour - startHour) * 60 + targetStart.minute) * pxPerMinute,
        heightPx: baseHeightPx,
        color: event.color,
      });
    }
  };

  const onDragPointerUp = (ev: HostSurfacePointerEvent) => {
    const sess = dragSessionRef.current;
    if (!sess) return;
    dragSessionRef.current = null;
    ev.releasePointerCapture();
    setIsDragging(false);
    ag?.setDragState({ type: 'idle' });
    ag?.setDropPreview(null);
    if (!sess.moved) return;

    const dx = ev.clientX - sess.startX;
    const dy = ev.clientY - sess.startY;
    const minutesDelta = Math.round(
      snapPixelsToMinutes(dy, pxPerMinute, snapMinutes) / pxPerMinute,
    );
    const daysDelta = colWidthPx > 0 ? Math.round(dx / colWidthPx) : 0;
    if (Math.abs(minutesDelta) >= snapMinutes || daysDelta !== 0) {
      suppressClickRef.current = true;
      snapToOrigin();
      const drop = (ev.altKey && ag?.onEventCopy) || ag?.onEventMove;
      drop?.(
        event.id,
        event.start.add({ days: daysDelta, minutes: minutesDelta }),
        event.end.add({ days: daysDelta, minutes: minutesDelta }),
      );
    } else {
      springBackFrom(dx, dy);
    }
  };

  const onDragPointerCancel = () => {
    dragSessionRef.current = null;
    setIsDragging(false);
    ag?.setDragState({ type: 'idle' });
    ag?.setDropPreview(null);
    snapToOrigin();
  };

  const onResizePointerDown = (ev: HostSurfacePointerEvent) => {
    if (ev.button !== 0 || !ag?.onEventResize || event.isReadOnly) return;
    ev.stopPropagation?.();
    ev.preventDefault?.();
    ev.setPointerCapture();
    resizeSessionRef.current = {
      startY: ev.clientY,
      minDelta: -(baseHeightPx - snapMinutes * pxPerMinute),
      maxDelta: totalMinutes * pxPerMinute - topPx - baseHeightPx,
    };
    setIsResizing(true);
    ag.setDragState({ type: 'resizing', eventId: event.id });
  };

  const onResizePointerMove = (ev: HostSurfacePointerEvent) => {
    const sess = resizeSessionRef.current;
    if (!sess) return;
    const clampedDelta = Math.max(sess.minDelta, Math.min(sess.maxDelta, ev.clientY - sess.startY));
    const snapped = snapPixelsToMinutes(clampedDelta, pxPerMinute, snapMinutes);
    const nextH =
      Math.max(
        snapMinutes * pxPerMinute,
        Math.min(totalMinutes * pxPerMinute - topPx, baseHeightPx + snapped),
      ) - AGENDA_EVENT_GAP;
    motionRef.current?.set({ height: Math.max(20, nextH) });
  };

  const onResizePointerUp = (ev: HostSurfacePointerEvent) => {
    const sess = resizeSessionRef.current;
    if (!sess) return;
    resizeSessionRef.current = null;
    ev.releasePointerCapture();
    setIsResizing(false);
    ag?.setDragState({ type: 'idle' });
    const clampedDelta = Math.max(sess.minDelta, Math.min(sess.maxDelta, ev.clientY - sess.startY));
    const deltaMinutes = Math.round(
      snapPixelsToMinutes(clampedDelta, pxPerMinute, snapMinutes) / pxPerMinute,
    );
    motionRef.current?.set({ height: displayHeightPx });
    if (Math.abs(deltaMinutes) >= snapMinutes) {
      suppressClickRef.current = true;
      const baseEnd = event.start.add({ minutes: Math.round(baseHeightPx / pxPerMinute) });
      ag?.onEventResize?.(event.id, event.start, baseEnd.add({ minutes: deltaMinutes }));
    }
  };

  const onResizePointerCancel = () => {
    resizeSessionRef.current = null;
    setIsResizing(false);
    ag?.setDragState({ type: 'idle' });
    motionRef.current?.set({ height: displayHeightPx });
  };

  const handleKeyDown = (ev: HostKeyEvent) => {
    if (ev.target !== ev.currentTarget || !ag) return;
    // What the event makes of a key is not for the window as well.
    const take = (): void => {
      ev.preventDefault();
      ev.stopPropagation();
    };
    if ((ev.key === 'Enter' || ev.key === ' ') && !ev.altKey && !ev.ctrlKey && !ev.metaKey) {
      // On the selected one Enter is left to who shows it.
      if (isSelected && ev.key === 'Enter') return;
      take();
      ag.selectEvent(event.id);
      return;
    }
    if (event.isReadOnly || ev.altKey || ev.ctrlKey || ev.metaKey) return;
    const startOffset = (event.start.hour - startHour) * 60 + event.start.minute;
    const verticalDir = ev.key === 'ArrowUp' ? -1 : ev.key === 'ArrowDown' ? 1 : 0;
    if (ev.shiftKey) {
      if (!verticalDir || !ag.onEventResize) return;
      take();
      const nextDuration = durationMinutes + verticalDir * snapMinutes;
      if (nextDuration < snapMinutes || startOffset + nextDuration > totalMinutes) return;
      ag.focusEventAfterChange?.(event.id);
      ag.onEventResize(event.id, event.start, event.start.add({ minutes: nextDuration }));
      return;
    }
    const key = readingKey(ev.key, rtl);
    const horizDir = key === 'ArrowRight' ? 1 : key === 'ArrowLeft' ? -1 : 0;
    if ((!verticalDir && !horizDir) || !ag.onEventMove) return;
    take();
    const deltaMins = verticalDir * snapMinutes;
    const nextOffset = startOffset + deltaMins;
    const targetDay = toCalendarDateOnly(event.start).add({ days: horizDir });
    if (nextOffset < 0 || nextOffset > totalMinutes - snapMinutes) return;
    if (!ag.visibleDays.some((d) => isSameCalendarDay(d, targetDay))) return;
    ag.focusEventAfterChange?.(event.id);
    ag.onEventMove(
      event.id,
      event.start.add({ days: horizDir, minutes: deltaMins }),
      event.end.add({ days: horizDir, minutes: deltaMins }),
    );
  };

  const surface = resolveTimedEventSurface({
    color: event.color,
    status: event.status,
    isPast,
    isSelected,
    isHovered,
    isDragging,
    isResizing,
    isFocused,
  });

  const hasMultiCols = layout.totalColumns > 1;
  const colLeftPct = (layout.columnIndex / layout.totalColumns) * 100;
  const colWidthPct = 100 / layout.totalColumns;
  const showTime = cardWidth >= 64;

  const cardNode = (
    <Box
      boxRef={boxElRef}
      motionLayerRef={motionRef}
      motionLayer={{ x: 0, y: 0 }}
      role="button"
      tabIndex={0}
      ariaSelected={isSelected}
      className={className}
      dataKind="agenda-event"
      dataAttrs={{
        slot: 'agenda-event',
        'event-id': event.id,
        status: event.status,
        selected: isSelected || undefined,
        past: isPast || undefined,
        readonly: event.isReadOnly || undefined,
        dragging: isDragging || undefined,
        resizing: isResizing || undefined,
        short: isShort || undefined,
      }}
      onLayout={(size) => setCardWidth(size.width)}
      onBoundsChange={selectedBounds}
      onPress={() => {
        if (suppressClickRef.current) {
          suppressClickRef.current = false;
          return;
        }
        ag?.selectEvent(event.id);
      }}
      stopPropagation
      onPointerEnter={() => {
        setIsHovered(true);
        ag?.onEventHover?.(event.id);
      }}
      onPointerLeave={() => {
        setIsHovered(false);
        ag?.onEventHover?.(null);
      }}
      onFocusCapture={() => setIsFocused(true)}
      onBlurCapture={() => setIsFocused(false)}
      onPointerDownEvent={onDragPointerDown}
      onPointerMoveEvent={onDragPointerMove}
      onPointerUpEvent={onDragPointerUp}
      onPointerCancel={onDragPointerCancel}
      onKeyDown={handleKeyDown}
      style={composeStyles(
        {
          layout: {
            ...(hasMultiCols
              ? { position: 'relative', width: pct(100) }
              : { position: 'absolute', inset: { top: px(topPx), left: px(2), right: px(2) } }),
            height: px(displayHeightPx),
            minHeight: px(20),
            padding:
              event.status === 'confirmed'
                ? insets(isShort ? 2 : 5, 8, isShort ? 2 : 5, 11)
                : insets(isShort ? 2 : 5, 8),
            zIndex: isDragging ? 35 : isSelected ? 25 : 20,
            overflow: 'hidden',
            display: 'flex',
            direction: isShort ? 'row' : 'column',
            alignItems: isShort ? 'baseline' : 'stretch',
            gap: px(isShort ? 4 : 2),
          },
          material: surface.material,
          border: surface.border,
          shadows: surface.shadows,
          corners: corners(8),
          opacity: surface.opacity,
          cursor: isDragging ? 'grab' : 'pointer',
          selectNone: true,
        },
        style,
      )}
    >
      {event.status === 'confirmed' ? (
        <Box
          style={{
            layout: {
              position: 'absolute',
              inset: {
                ...atStart(rtl, px(4)),
                top: px(isShort ? 3 : 5),
                bottom: px(isShort ? 3 : 5),
              },
              width: px(3),
            },
            material: new SolidMaterial(surface.accentColor),
            corners: corners(999),
            pointerEvents: 'none',
          }}
        />
      ) : null}

      {children ?? (
        <>
          <Box
            style={{
              layout: {
                display: 'inline-flex',
                alignSelf: 'start',
                maxWidth: pct(100),
                minWidth: px(0),
                position: 'relative',
              },
            }}
          >
            <AgendaEventTitle style={{ typography: { color: surface.titleColor } }}>
              {event.title}
            </AgendaEventTitle>
            {event.status === 'declined' ? (
              <Box
                style={{
                  layout: {
                    position: 'absolute',
                    inset: { left: px(0), right: px(0), top: px(8) },
                    height: px(1),
                  },
                  material: new SolidMaterial(colorToken('textMuted')),
                  pointerEvents: 'none',
                }}
              />
            ) : null}
          </Box>
          {showTime ? (
            isShort ? (
              <AgendaEventTime style={{ layout: { flexShrink: 0 } }}>
                {timeFmt.format(event.start.toDate(timeZone))}
              </AgendaEventTime>
            ) : (
              <AgendaEventTime event={event} />
            )
          ) : null}
        </>
      )}

      {ag?.onEventResize && !event.isReadOnly && !ag.isCompact ? (
        <Box
          dataAttrs={{ slot: 'agenda-resize-handle' }}
          onPointerDownEvent={onResizePointerDown}
          onPointerMoveEvent={onResizePointerMove}
          onPointerUpEvent={onResizePointerUp}
          onPointerCancel={onResizePointerCancel}
          style={{
            layout: {
              position: 'absolute',
              inset: { bottom: px(0), left: px(0), right: px(0) },
              height: px(8),
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
            },
            cursor: 'grab',
          }}
        >
          <Box
            style={{
              layout: { width: px(24), height: px(2) },
              material: new SolidMaterial(resolveEventAccent(event.color)),
              corners: corners(999),
              opacity: isHovered || isResizing ? 0.6 : 0,
              transitionMs: 150,
            }}
          />
        </Box>
      ) : null}
    </Box>
  );

  if (!hasMultiCols) return cardNode;

  const visibleCount = ag?.visibleDays.length ?? 0;
  const dayWidthPx =
    ag && ag.daysViewportWidth > 0 && visibleCount > 0 ? ag.daysViewportWidth / visibleCount : 0;
  const multiStartLength = dayWidthPx > 0 ? px((colLeftPct / 100) * dayWidthPx) : pct(colLeftPct);
  const multiWidthLength = dayWidthPx > 0 ? px((colWidthPct / 100) * dayWidthPx) : pct(colWidthPct);

  return (
    <Box
      style={{
        layout: {
          position: 'absolute',
          inset: { top: px(topPx), ...atStart(rtl, multiStartLength) },
          width: multiWidthLength,
          padding: insets(0, 2),
          zIndex: isDragging ? 35 : isSelected ? 25 : 20,
        },
      }}
    >
      {cardNode}
    </Box>
  );
}
