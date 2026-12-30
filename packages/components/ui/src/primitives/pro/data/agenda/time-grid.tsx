/* SPDX-License-Identifier: Apache-2.0. */
import * as React from 'react';
import { colorToken, insets, pct, px, transparentColor, type UiStyleSpec } from '@kgx/ir';
import type { HostKeyEvent } from '@kgx/host';
import { DEFAULT_SCROLL_SHADOW_SIZE_PX } from '@kgx/host';
import { useRtl } from '../../../../adaptive/direction.js';
import { composeStyles } from '../../../../styles/sheet.js';
import { Box, Row, Stack, Text } from '../../../elements.js';
import { ScrollView } from '../../../media.js';
import { CalendarDateTime } from '../../../date/model.js';
import { formatHourCycleOption, isSameCalendarDay } from './date.js';
import { atEnd } from './direction.js';
import { AgendaDayColumn } from './day-column.js';
import { AgendaEventCard } from './event-card.js';
import { AGENDA_TIME_COLUMN_WIDTH } from './styles.js';
import { AgendaDaysTrack } from './track.js';
import { useAgendaContext, useAgendaNow } from './types.js';
import { AgendaCurrentTimeIndicator } from './week-header.js';

export { AgendaDayColumn };

export function AgendaDayColumns({
  className,
  style,
  children,
}: {
  readonly className?: string;
  readonly style?: UiStyleSpec;
  readonly children?: React.ReactNode;
}): React.ReactElement {
  const ag = useAgendaContext();
  const renderedDays = ag?.renderedDays ?? [];

  return (
    <Box
      className={className}
      dataAttrs={{ slot: 'agenda-day-columns' }}
      style={composeStyles(
        {
          layout: {
            display: 'flex',
            direction: 'row',
            flexGrow: 1,
            minWidth: px(0),
            overflowX: 'hidden',
          },
        },
        style,
      )}
    >
      <AgendaDaysTrack
        dataSlot="agenda-day-columns-days"
        onLayoutWidth={ag?.setDaysViewportWidth}
        pointerHandlers={ag?.swipeHandlers}
      >
        {children ??
          renderedDays.map((d, colIdx) => (
            <AgendaDayColumn key={colIdx} date={d}>
              {(ag?.getEventsForDay(d) ?? []).map((ev) => (
                <AgendaEventCard key={ev.id} event={ev} />
              ))}
            </AgendaDayColumn>
          ))}
      </AgendaDaysTrack>
    </Box>
  );
}

/** For how many frames the first scroll waits for the hours to be laid out. */
const SCROLL_TRIES = 20;
/** By night the day that comes is of more use than the hours around now. */
const firstHour = (hour: number): number => (hour < 7 ? 7 : hour - 2);

export function AgendaTimeGrid({
  className,
  style,
  children,
}: {
  readonly className?: string;
  readonly style?: UiStyleSpec;
  readonly children?: React.ReactNode;
}): React.ReactElement {
  const ag = useAgendaContext();
  const rtl = useRtl();
  const now = useAgendaNow();
  const scrollRef = React.useRef<unknown>(null);
  const didAutoScrollRef = React.useRef(false);

  const startHour = ag?.startHour ?? 0;
  const endHour = ag?.endHour ?? 24;
  const slotDuration = ag?.slotDuration ?? 60;
  const slotHeight = ag?.slotHeight ?? 60;
  const snapMinutes = ag?.snapMinutes ?? 5;
  const defaultDuration = ag?.defaultEventDuration ?? 60;
  const hourRowHeight = (60 * slotHeight) / slotDuration;
  const compact = ag?.isCompact ?? false;

  const hours = React.useMemo(
    () => Array.from({ length: Math.max(1, endHour - startHour) }, (_, i) => startHour + i),
    [endHour, startHour],
  );

  const hourFmt = React.useMemo(
    () =>
      new Intl.DateTimeFormat(
        ag?.locale,
        ag?.hourCycle === 24
          ? { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }
          : { hour: 'numeric', ...formatHourCycleOption(ag?.hourCycle) },
      ),
    [ag?.hourCycle, ag?.locale],
  );

  const hourLabels = React.useMemo(
    () =>
      hours.map((hour) => ({
        hour,
        isFirst: hour === startHour,
        label: hourFmt.format(new Date(2000, 0, 1, hour % 24)),
        nearCurrent: now !== null && Math.abs(hour * 60 - now.minutes) < 20,
      })),
    [hourFmt, hours, now, startHour],
  );

  React.useEffect(() => {
    if (!ag?.registerTimeGridFocus) return undefined;
    ag.registerTimeGridFocus(() => {
      const node = scrollRef.current as {
        focus?: (opts?: { preventScroll?: boolean }) => void;
      } | null;
      node?.focus?.({ preventScroll: true });
    });
    return () => ag.registerTimeGridFocus?.(null);
  }, [ag]);

  const visibleDays = ag?.visibleDays ?? [];
  const renderedDays = ag?.renderedDays ?? [];
  const daysViewportWidth = ag?.daysViewportWidth ?? 0;
  const isTodayInView = Boolean(now && renderedDays.some((d) => isSameCalendarDay(d, now.today)));
  const earliestEventHour = React.useMemo(() => {
    let minHour: number | null = null;
    for (const day of visibleDays) {
      for (const ev of ag?.getEventsForDay(day) ?? []) {
        if (minHour === null || ev.start.hour < minHour) minHour = ev.start.hour;
      }
    }
    return minHour;
  }, [ag, visibleDays]);

  const selected = ag?.selectedEventId ?? null;
  const selectedHour = React.useMemo(() => {
    if (selected === null) return null;
    const events = visibleDays.flatMap((day) => ag?.getEventsForDay(day) ?? []);
    return events.find(({ id }) => id === selected)?.start.hour ?? null;
  }, [ag, selected, visibleDays]);
  // An event may be selected from outside. One that a person pressed is in sight already.
  const revealedRef = React.useRef<string | null>(null);
  React.useEffect(() => {
    if (selected === null) revealedRef.current = null;
    // One that goes to another hour is followed there.
    const place = `${selected} ${selectedHour}`;
    if (selected === null || selectedHour === null || revealedRef.current === place) return;
    const scroller = scrollRef.current as {
      readonly scrollTop?: number;
      readonly clientHeight?: number;
      readonly scrollTo?: (opts: { top: number; behavior: 'instant' }) => void;
    } | null;
    if (!scroller?.scrollTo || daysViewportWidth <= 0) return;
    revealedRef.current = place;
    didAutoScrollRef.current = true;
    const top = (selectedHour - startHour) * hourRowHeight;
    const from = scroller.scrollTop ?? 0;
    const height = scroller.clientHeight ?? 0;
    if (top >= from && height > 0 && top + hourRowHeight <= from + height) return;
    scroller.scrollTo({ top: Math.max(0, top - hourRowHeight), behavior: 'instant' });
  }, [daysViewportWidth, hourRowHeight, selected, selectedHour, startHour]);

  React.useEffect(() => {
    if (didAutoScrollRef.current) return;
    if (typeof requestAnimationFrame !== 'function') return undefined;
    const anchorHour =
      isTodayInView && now
        ? firstHour(Math.floor(now.minutes / 60))
        : earliestEventHour !== null
          ? earliestEventHour - 1
          : Math.max(startHour, 8);
    let left = SCROLL_TRIES;
    const scroll = (): void => {
      const scroller = scrollRef.current as {
        scrollTop?: number;
        scrollTo?: (opts: { top: number; behavior: 'instant' }) => void;
      } | null;
      if (!scroller || didAutoScrollRef.current) return;
      const top =
        anchorHour >= startHour && anchorHour < endHour
          ? (anchorHour - startHour) * hourRowHeight
          : 0;
      if (top > 0) {
        if (typeof scroller.scrollTo === 'function') {
          scroller.scrollTo({ top, behavior: 'instant' });
        } else scroller.scrollTop = top;
        // While the hours are laid out there is less to scroll than there will be.
        left -= 1;
        if (daysViewportWidth <= 0) return;
        if ((scroller.scrollTop ?? 0) < top - 1 && left > 0) {
          frame = requestAnimationFrame(scroll);
          return;
        }
      }
      didAutoScrollRef.current = true;
    };
    let frame = requestAnimationFrame(scroll);
    return () => cancelAnimationFrame(frame);
  }, [daysViewportWidth, earliestEventHour, endHour, hourRowHeight, isTodayInView, now, startHour]);

  const handleKeyDown = (ev: HostKeyEvent) => {
    if (
      ev.target !== ev.currentTarget ||
      !ag?.onEventCreate ||
      ev.key !== 'Enter' ||
      ev.altKey ||
      ev.ctrlKey ||
      ev.metaKey ||
      ev.shiftKey
    ) {
      return;
    }
    const targetDay =
      ag.visibleDays.find((d) => isSameCalendarDay(d, ag.date)) ?? ag.visibleDays[0];
    if (!targetDay) return;
    ev.preventDefault();
    const scroller = scrollRef.current as { readonly scrollTop?: number } | null;
    const scrollTop = scroller?.scrollTop ?? 0;
    const totalMinutes = (endHour - startHour) * 60;
    const offsetMins = Math.max(
      0,
      Math.min(
        Math.ceil(scrollTop / (slotHeight / slotDuration) / slotDuration) * slotDuration,
        totalMinutes - snapMinutes,
      ),
    );
    const startDt = new CalendarDateTime(
      targetDay.year,
      targetDay.month,
      targetDay.day,
      startHour,
      0,
      0,
    ).add({
      minutes: offsetMins,
    });
    ag.selectEvent(null);
    ag.focusEventAfterChange?.(null);
    ag.onEventCreate({
      start: startDt,
      end: startDt.add({ minutes: defaultDuration }),
      allDay: false,
    });
  };

  return (
    <Box
      tabIndex={0}
      onKeyDown={handleKeyDown}
      className={className}
      dataAttrs={{ slot: 'agenda-time-grid' }}
      style={composeStyles(
        {
          layout: {
            flexGrow: 1,
            minHeight: px(0),
            width: pct(100),
            display: 'flex',
            direction: 'column',
            position: 'relative',
          },
        },
        style,
      )}
    >
      <ScrollView
        scrollRef={scrollRef}
        orientation="vertical"
        shadowSizePx={DEFAULT_SCROLL_SHADOW_SIZE_PX}
        edges={['top', 'bottom']}
        style={{
          layout: {
            flexGrow: 1,
            minHeight: px(0),
            width: pct(100),
          },
        }}
      >
        <Row align="start" gapPx={0} style={{ layout: { width: pct(100), position: 'relative' } }}>
          <Stack
            gapPx={0}
            dataAttrs={{ slot: 'agenda-time-labels' }}
            style={{
              layout: { width: px(AGENDA_TIME_COLUMN_WIDTH), flexShrink: 0 },
              border: {
                width: 0,
                style: 'solid',
                color: transparentColor,
                sides: atEnd(rtl, { width: 1, color: colorToken('separator') }),
              },
            }}
          >
            {hourLabels.map(({ hour, isFirst, label, nearCurrent }) => (
              <Box
                key={hour}
                dataAttrs={{ slot: 'agenda-time-label' }}
                style={{
                  layout: {
                    height: px(hourRowHeight),
                    padding: insets(0, 8, 0, 0),
                    position: 'relative',
                  },
                }}
              >
                {!isFirst ? (
                  <Box
                    style={{
                      layout: { position: 'absolute', inset: { right: px(8), top: px(0) } },
                      transform: { translateY: -6 },
                      opacity: nearCurrent ? 0 : 1,
                    }}
                  >
                    <Text
                      size={compact ? 9 : 11}
                      tone="muted"
                      style={{ typography: { lineHeight: 1, tabularNums: true } }}
                    >
                      {label}
                    </Text>
                  </Box>
                ) : null}
              </Box>
            ))}
          </Stack>

          {children ?? (
            <>
              <AgendaDayColumns />
              <AgendaCurrentTimeIndicator />
            </>
          )}
        </Row>
      </ScrollView>
    </Box>
  );
}
