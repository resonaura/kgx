/* SPDX-License-Identifier: Apache-2.0. */
import * as React from 'react';
import { colorToken, corners, pct, SolidMaterial } from '@kgx/ir';
import type { HostBounds, HostKeyEvent } from '@kgx/host';
import { useRtl } from '../../../../adaptive/direction.js';
import { composeStyles } from '../../../../styles/sheet.js';
import { useKgxUi } from '../../../context.js';
import { useRetroLook } from '../../../../tokens/retro.js';
import { Stack } from '../../../elements.js';
import { nowInTimeZone, toCalendarDateOnly } from './date.js';
import { useAgendaSwipeTrack } from './swipe.js';
import { useAgendaState } from './use-agenda.js';
import { AgendaAllDayEvent, AgendaAllDayLabel, AgendaAllDaySection } from './all-day.js';
import {
  AgendaHeader,
  AgendaHeading,
  AgendaNavButton,
  AgendaNavigation,
  AgendaTodayButton,
  AgendaViewSelector,
} from './header.js';
import { AgendaMonthGrid } from './month-grid.js';
import { AgendaYearGrid } from './year-grid.js';
import { AgendaBody, AgendaCurrentTimeIndicator, AgendaWeekHeader } from './week-header.js';
import { AgendaDayColumn, AgendaDayColumns, AgendaTimeGrid } from './time-grid.js';
import { AgendaEventCard } from './event-card.js';
import {
  AgendaContext,
  AgendaNowContext,
  type AgendaCtx,
  type AgendaNow,
  type AgendaProps,
} from './types.js';

function useAgendaClock(timeZone: string): AgendaNow | null {
  const [now, setNow] = React.useState<AgendaNow | null>(() => nowInTimeZone(timeZone));

  React.useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const update = () => {
      const next = nowInTimeZone(timeZone);
      setNow((prev) =>
        prev && prev.minutes === next.minutes && prev.today.equals(next.today) ? prev : next,
      );
      timer = setTimeout(update, 60_000 - (Date.now() % 60_000));
    };
    update();
    return () => {
      if (timer !== undefined) clearTimeout(timer);
    };
  }, [timeZone]);

  return now;
}

function isPrebuiltCtx(
  props: AgendaProps | (AgendaCtx & Partial<AgendaProps>),
): props is AgendaCtx & Partial<AgendaProps> {
  return 'goToNext' in props && typeof props.goToNext === 'function' && 'getEventsForDay' in props;
}

export function AgendaRoot(
  props: AgendaProps | (AgendaCtx & Partial<AgendaProps>),
): React.ReactElement {
  const { id, 'aria-label': ariaLabel = 'Agenda', className, style, children } = props;
  const { theme, viewport } = useKgxUi();
  const retro = useRetroLook();
  const [rootWidth, setRootWidth] = React.useState<number>(() => viewport.width);
  const isCompact = (rootWidth > 0 ? rootWidth : viewport.width) < 480;

  const builtCtx = useAgendaState(isPrebuiltCtx(props) ? {} : props, isCompact);
  const activeCtx: AgendaCtx = isPrebuiltCtx(props) ? props : builtCtx;

  const now = useAgendaClock(activeCtx.timeZone);

  const eventFocusMapRef = React.useRef<Map<string, () => void>>(new Map());
  const cellMoreFocusMapRef = React.useRef<Map<string, () => void>>(new Map());
  const timeGridFocusRef = React.useRef<(() => void) | null>(null);
  const pendingFocusRef = React.useRef<{
    readonly id: string | null;
    readonly previousIds: ReadonlySet<string>;
  } | null>(null);

  const monthCellBoundsRef = React.useRef<Map<string, HostBounds>>(new Map());
  const colWidthPx =
    activeCtx.daysViewportWidth > 0 && activeCtx.visibleDays.length > 0
      ? activeCtx.daysViewportWidth / activeCtx.visibleDays.length
      : 0;
  const rtl = useRtl();
  const swipe = useAgendaSwipeTrack({
    enabled: activeCtx.allowsSwipe,
    buffer: activeCtx.swipeBuffer ?? 0,
    dayWidthPx: colWidthPx,
    startDate: activeCtx.visibleDays[0],
    isRtl: rtl,
    reducedMotion: viewport.reducedMotion,
    isBusy: () => activeCtx.dragState.type !== 'idle',
    onMove: activeCtx.setVisibleStart,
  });

  const registerEventFocus = React.useCallback((eventId: string, fn: (() => void) | null) => {
    if (fn) eventFocusMapRef.current.set(eventId, fn);
    else eventFocusMapRef.current.delete(eventId);
  }, []);

  const registerCellMoreFocus = React.useCallback((dateStr: string, fn: (() => void) | null) => {
    if (fn) cellMoreFocusMapRef.current.set(dateStr, fn);
    else cellMoreFocusMapRef.current.delete(dateStr);
  }, []);

  const registerTimeGridFocus = React.useCallback((fn: (() => void) | null) => {
    timeGridFocusRef.current = fn;
  }, []);

  const registerMonthCellBounds = React.useCallback(
    (dateStr: string, bounds: HostBounds | null) => {
      if (bounds) monthCellBoundsRef.current.set(dateStr, bounds);
      else monthCellBoundsRef.current.delete(dateStr);
    },
    [],
  );

  const hitTestMonthCell = React.useCallback((clientX: number, clientY: number): string | null => {
    for (const [dateStr, b] of monthCellBoundsRef.current) {
      if (
        clientX >= b.x &&
        clientX <= b.x + b.width &&
        clientY >= b.y &&
        clientY <= b.y + b.height
      ) {
        return dateStr;
      }
    }
    return null;
  }, []);

  const focusEventAfterChange = React.useCallback(
    (eventId: string | null) => {
      pendingFocusRef.current = {
        id: eventId,
        previousIds: new Set(activeCtx.events.map((ev) => ev.id)),
      };
    },
    [activeCtx.events],
  );

  React.useEffect(() => {
    const pending = pendingFocusRef.current;
    if (!pending) return;
    pendingFocusRef.current = null;
    const targetId =
      pending.id ?? activeCtx.events.find((ev) => !pending.previousIds.has(ev.id))?.id;
    if (!targetId) return;
    const focusEvent = eventFocusMapRef.current.get(targetId);
    if (focusEvent) {
      focusEvent();
      return;
    }
    const targetEvent = activeCtx.events.find((ev) => ev.id === targetId);
    if (targetEvent) {
      const cellDate = toCalendarDateOnly(targetEvent.start).toString();
      cellMoreFocusMapRef.current.get(cellDate)?.();
    }
  }, [activeCtx.events]);

  const swipeHandlers = React.useMemo(
    () => ({
      attachWheelElement: swipe.attachWheelElement,
      onPointerDownEvent: swipe.onPointerDownEvent,
      onPointerMoveEvent: swipe.onPointerMoveEvent,
      onPointerUpEvent: swipe.onPointerUpEvent,
      onPointerCancel: swipe.onPointerCancel,
    }),
    [swipe],
  );

  const enhancedCtx = React.useMemo<AgendaCtx>(
    () => ({
      ...activeCtx,
      // A later window comes from the side where a line ends.
      navDirection: rtl
        ? activeCtx.navDirection === 1
          ? -1
          : activeCtx.navDirection === -1
            ? 1
            : 0
        : activeCtx.navDirection,
      isCompact,
      focusEventAfterChange,
      registerEventFocus,
      registerCellMoreFocus,
      registerTimeGridFocus,
      registerMonthCellBounds,
      hitTestMonthCell,
      registerSwipeTrack: activeCtx.registerSwipeTrack ?? swipe.registerTrack,
      swipeHandlers: activeCtx.swipeHandlers ?? swipeHandlers,
    }),
    [
      activeCtx,
      focusEventAfterChange,
      hitTestMonthCell,
      isCompact,
      registerCellMoreFocus,
      registerEventFocus,
      registerMonthCellBounds,
      registerTimeGridFocus,
      rtl,
      swipe.registerTrack,
      swipeHandlers,
    ],
  );

  const handleRootKeyDown = (ev: HostKeyEvent) => {
    if (
      (ev.key === 'Delete' || ev.key === 'Backspace') &&
      enhancedCtx.selectedEventId &&
      enhancedCtx.onEventDelete
    ) {
      ev.preventDefault();
      enhancedCtx.onEventDelete(enhancedCtx.selectedEventId);
      timeGridFocusRef.current?.();
    }
  };

  return (
    <AgendaContext.Provider value={enhancedCtx}>
      <AgendaNowContext.Provider value={now}>
        <Stack
          id={id}
          role="region"
          ariaLabel={ariaLabel}
          tabIndex={-1}
          gapPx={0}
          className={className}
          dataKind="agenda"
          dataAttrs={{ slot: 'agenda', view: enhancedCtx.view }}
          onLayout={(size) => {
            if (size.width > 0) setRootWidth(size.width);
          }}
          onKeyDown={handleRootKeyDown}
          style={composeStyles(
            retro
              ? {
                  layout: { width: pct(100), height: pct(100), overflow: 'hidden' },
                  ...retro.panelSurface,
                  selectNone: true,
                }
              : {
                  layout: {
                    width: pct(100),
                    height: pct(100),
                    overflow: 'hidden',
                  },
                  material: new SolidMaterial(colorToken('card')),
                  corners: corners(theme.palette.radii.card),
                  border: { width: 1, style: 'solid', color: colorToken('border') },
                  selectNone: true,
                },
            style,
          )}
        >
          {children ?? (
            <>
              <AgendaHeader>
                <AgendaHeading />
                <AgendaViewSelector />
                <AgendaNavigation>
                  <AgendaNavButton slot="previous" />
                  <AgendaTodayButton />
                  <AgendaNavButton slot="next" />
                </AgendaNavigation>
              </AgendaHeader>
              <AgendaBody>
                {enhancedCtx.view === 'year' ? (
                  <AgendaYearGrid />
                ) : enhancedCtx.view === 'month' ? (
                  <AgendaMonthGrid />
                ) : (
                  <>
                    <AgendaWeekHeader />
                    <AgendaAllDaySection>
                      <AgendaAllDayLabel>{enhancedCtx.labels.allDay}</AgendaAllDayLabel>
                      {enhancedCtx.allDayLayout.map((item) => (
                        <AgendaAllDayEvent
                          key={item.event.id}
                          event={item.event}
                          colStart={item.colStart}
                          colSpan={item.colSpan}
                          row={item.row}
                        />
                      ))}
                    </AgendaAllDaySection>
                    <AgendaTimeGrid>
                      <AgendaCurrentTimeIndicator />
                      <AgendaDayColumns>
                        {enhancedCtx.renderedDays.map((day) => (
                          <AgendaDayColumn key={day.toString()} date={day}>
                            {enhancedCtx.getEventsForDay(day).map((ev) => (
                              <AgendaEventCard key={ev.id} event={ev} />
                            ))}
                          </AgendaDayColumn>
                        ))}
                      </AgendaDayColumns>
                    </AgendaTimeGrid>
                  </>
                )}
              </AgendaBody>
            </>
          )}
        </Stack>
      </AgendaNowContext.Provider>
    </AgendaContext.Provider>
  );
}
