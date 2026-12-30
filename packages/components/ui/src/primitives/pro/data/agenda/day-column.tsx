/* SPDX-License-Identifier: Apache-2.0. */
import * as React from 'react';
import {
  colorToken,
  corners,
  mixColor,
  pct,
  px,
  SolidMaterial,
  transparentColor,
  type UiStyleSpec,
} from '@kgx/ir';
import type { HostSurfacePointerEvent } from '@kgx/host';
import { useRtl } from '../../../../adaptive/direction.js';
import { composeStyles } from '../../../../styles/sheet.js';
import { Box } from '../../../elements.js';
import { CalendarDate, CalendarDateTime } from '../../../date/model.js';
import { isSameCalendarDay, isWeekendDate } from './date.js';
import { atStart } from './direction.js';
import { AGENDA_EVENT_GAP, resolveEventAccent, weekendBackground } from './styles.js';
import { useAgendaContext } from './types.js';

const DOUBLE_PRESS_MS = 450;

export function AgendaDayColumn({
  date,
  className,
  style,
  children,
}: {
  readonly date: CalendarDate;
  readonly className?: string;
  readonly style?: UiStyleSpec;
  readonly children?: React.ReactNode;
}): React.ReactElement {
  const ag = useAgendaContext();
  const rtl = useRtl();
  const startHour = ag?.startHour ?? 0;
  const endHour = ag?.endHour ?? 24;
  const slotDuration = ag?.slotDuration ?? 60;
  const slotHeight = ag?.slotHeight ?? 60;
  const snapMinutes = ag?.snapMinutes ?? 5;
  const defaultDuration = ag?.defaultEventDuration ?? 60;
  const totalMinutes = (endHour - startHour) * 60;
  const pxPerMinute = slotHeight / slotDuration;
  const slotCount = Math.max(1, Math.floor(totalMinutes / slotDuration));
  const buffer = ag?.swipeBuffer ?? 0;
  const renderedDays = ag?.renderedDays ?? [];
  const visibleDays = ag?.visibleDays ?? [];
  const colIdx = renderedDays.findIndex((d) => isSameCalendarDay(d, date));
  const totalCols = Math.max(1, renderedDays.length);
  const isVisible = visibleDays.some((d) => isSameCalendarDay(d, date));
  const isWeekend = isWeekendDate(date);
  const dropPreview = ag?.dropPreview;

  const [createPreview, setCreatePreview] = React.useState<{
    readonly topPx: number;
    readonly heightPx: number;
  } | null>(null);
  const createSessionRef = React.useRef<{
    readonly anchorMins: number;
    readonly startY: number;
    readonly top: number;
    readonly height: number;
    dragged: boolean;
  } | null>(null);

  const pressedAt = React.useRef({ time: 0, y: 0 });

  const clientYToMinutes = (clientY: number, rectTop: number, rectHeight: number): number => {
    const gridPx = rectHeight > 0 ? rectHeight : slotCount * slotHeight;
    const ratio = Math.max(0, Math.min(1, (clientY - rectTop) / gridPx));
    return ratio * totalMinutes;
  };

  const snapFloor = (mins: number): number =>
    Math.max(0, Math.min(Math.floor(mins / snapMinutes) * snapMinutes, totalMinutes - snapMinutes));

  const snapRange = (a: number, b: number): { readonly from: number; readonly to: number } => {
    const from = snapFloor(Math.min(a, b));
    const to = Math.min(
      totalMinutes,
      Math.max(Math.ceil(Math.max(a, b) / snapMinutes) * snapMinutes, from + snapMinutes),
    );
    return { from, to };
  };

  const onPointerDownEvent = (ev: HostSurfacePointerEvent) => {
    if (ev.button !== 0 || ev.pointerType === 'touch' || !ag?.onEventCreate) return;
    ag.selectEvent(null);
    ev.setPointerCapture();
    const anchorMins = clientYToMinutes(ev.clientY, ev.rect.top, ev.rect.height);
    const initial = snapRange(anchorMins, anchorMins);
    createSessionRef.current = {
      anchorMins,
      startY: ev.clientY,
      top: ev.rect.top,
      height: ev.rect.height,
      dragged: false,
    };
    ag.setDragState({ type: 'creating', date });
    if (ag.createOn === 'double-press') return;
    setCreatePreview({
      topPx: initial.from * pxPerMinute,
      heightPx: (initial.to - initial.from) * pxPerMinute,
    });
  };

  const onPointerMoveEvent = (ev: HostSurfacePointerEvent) => {
    const sess = createSessionRef.current;
    if (!sess) return;
    if (!sess.dragged && Math.abs(ev.clientY - sess.startY) > 3) {
      sess.dragged = true;
    }
    if (sess.dragged) {
      const curMins = clientYToMinutes(ev.clientY, sess.top, sess.height);
      const range = snapRange(sess.anchorMins, curMins);
      setCreatePreview({
        topPx: range.from * pxPerMinute,
        heightPx: (range.to - range.from) * pxPerMinute,
      });
    }
  };

  const onPointerUpEvent = (ev: HostSurfacePointerEvent) => {
    const sess = createSessionRef.current;
    if (!sess) return;
    createSessionRef.current = null;
    ev.releasePointerCapture();
    setCreatePreview(null);
    ag?.setDragState({ type: 'idle' });
    if (!sess.dragged && ag?.createOn === 'double-press') {
      const { time, y } = pressedAt.current;
      const again = Date.now() - time < DOUBLE_PRESS_MS && Math.abs(ev.clientY - y) < 6;
      pressedAt.current = { time: again ? 0 : Date.now(), y: ev.clientY };
      if (!again) return;
    }
    const endMins = clientYToMinutes(ev.clientY, sess.top, sess.height);
    // A double press means the half hour that it is in.
    const step = ag?.createOn === 'double-press' ? Math.max(30, snapMinutes) : snapMinutes;
    const pressed = Math.floor(snapFloor(sess.anchorMins) / step) * step;
    const range = sess.dragged
      ? snapRange(sess.anchorMins, endMins)
      : { from: pressed, to: pressed + defaultDuration };
    const startDt = new CalendarDateTime(date.year, date.month, date.day, startHour, 0, 0).add({
      minutes: range.from,
    });
    const endDt = startDt.add({ minutes: Math.max(snapMinutes, range.to - range.from) });
    ag?.onEventCreate?.({ start: startDt, end: endDt, allDay: false });
  };

  const onPointerCancel = () => {
    createSessionRef.current = null;
    setCreatePreview(null);
    ag?.setDragState({ type: 'idle' });
  };

  return (
    <Box
      ariaHidden={!isVisible && buffer > 0 ? true : undefined}
      inert={!isVisible && buffer > 0 ? true : undefined}
      className={className}
      dataAttrs={{
        slot: 'agenda-day-column',
        date: date.toString(),
        weekend: isWeekend || undefined,
      }}
      onPointerDownEvent={onPointerDownEvent}
      onPointerMoveEvent={onPointerMoveEvent}
      onPointerUpEvent={onPointerUpEvent}
      onPointerCancel={onPointerCancel}
      style={composeStyles(
        {
          layout: { position: 'relative', width: pct(100 / totalCols), flexShrink: 0 },
          ...(isWeekend ? { material: weekendBackground() } : {}),
          ...(colIdx !== 0
            ? {
                border: {
                  width: 0,
                  style: 'solid',
                  color: transparentColor,
                  sides: atStart(rtl, { width: 1, color: colorToken('separator') }),
                },
              }
            : {}),
        },
        style,
      )}
    >
      {Array.from({ length: slotCount }, (_, idx) => (
        <Box
          key={idx}
          dataAttrs={{
            slot: 'agenda-time-slot',
            'slot-index': String(idx),
            last: idx === slotCount - 1 || undefined,
          }}
          style={{
            layout: { height: px(slotHeight) },
            cursor: ag?.onEventCreate ? 'pointer' : 'default',
            ...(idx < slotCount - 1
              ? {
                  border: {
                    width: 0,
                    style: 'solid',
                    color: transparentColor,
                    sides: { bottom: { width: 1, color: colorToken('separator') } },
                  },
                }
              : {}),
          }}
        />
      ))}

      {children}

      {createPreview ? (
        <Box
          dataAttrs={{ slot: 'agenda-create-preview' }}
          style={{
            layout: {
              position: 'absolute',
              inset: { top: px(createPreview.topPx), left: px(2), right: px(2) },
              height: px(Math.max(16, createPreview.heightPx - AGENDA_EVENT_GAP)),
              zIndex: 10,
            },
            material: new SolidMaterial(mixColor(colorToken('surface'), colorToken('accent'), 0.2)),
            border: { width: 1, style: 'dashed', color: colorToken('accent') },
            corners: corners(8),
            opacity: 0.75,
            pointerEvents: 'none',
          }}
        />
      ) : null}

      {dropPreview && dropPreview.dateStr === date.toString() && dropPreview.topPx !== undefined ? (
        <Box
          dataAttrs={{ slot: 'agenda-drop-preview' }}
          style={{
            layout: {
              position: 'absolute',
              inset: { top: px(dropPreview.topPx), left: px(2), right: px(2) },
              height:
                dropPreview.heightPx !== undefined
                  ? px(Math.max(20, dropPreview.heightPx - AGENDA_EVENT_GAP))
                  : undefined,
              zIndex: 10,
            },
            border: {
              width: 2,
              style: 'solid',
              color: resolveEventAccent(dropPreview.color),
            },
            corners: corners(8),
            opacity: 0.55,
            pointerEvents: 'none',
          }}
        />
      ) : null}
    </Box>
  );
}
