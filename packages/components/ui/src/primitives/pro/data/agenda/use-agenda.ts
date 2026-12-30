/* SPDX-License-Identifier: Apache-2.0. */
import * as React from 'react';
import { useControllable } from '../../../kit/controllable.js';
import { useUiLanguage } from '../../../provider/language.js';
import { CalendarDate } from '../../../date/model.js';
import {
  agendaLabels,
  isSameCalendarDay,
  resolveLocalTimeZone,
  startOfWeekDate,
  toCalendarDateTime,
  toCalendarDateValue,
  todayInTimeZone,
} from './date.js';
import {
  computeAllDayCountPerDay,
  computeAllDayLayout,
  computeMonthRowLayout,
  computeOverlapLayouts,
  computePerCellEvents,
} from './layout.js';
import {
  AgendaContext,
  type AgendaCtx,
  type AgendaDragState,
  type AgendaDropPreview,
  type AgendaLabels,
  type AgendaView,
  type NormalizedAgendaEvent,
  type UseAgendaOptions,
} from './types.js';

const EMPTY_OPTIONS: UseAgendaOptions = {};

function useAgendaInternal(options: UseAgendaOptions, isCompact = false): AgendaCtx {
  const {
    events: rawEvents = [],
    view: controlledView,
    defaultView = 'week',
    onViewChange,
    date: controlledDate,
    defaultDate,
    onDateChange,
    selectedEventId: controlledSelectedId,
    defaultSelectedEventId = null,
    onEventSelect,
    onEventCreate,
    onEventMove,
    onEventResize,
    onEventDelete,
    onEventCopy,
    onEventHover,
    onSelectedBoundsChange,
    createOn,
    views,
    startHour = 0,
    endHour = 24,
    slotDuration = 60,
    slotHeight: explicitSlotHeight,
    snapMinutes = 5,
    defaultEventDuration = 60,
    firstDayOfWeek,
    hourCycle,
    timeZone: explicitTimeZone,
    locale: ownLocale,
    weekDays: explicitWeekDays,
    allowsSwipe = false,
    labels: customLabels,
  } = options;

  const { locale: spokenLocale, say } = useUiLanguage();
  const locale = ownLocale ?? spokenLocale;
  const timeZone = explicitTimeZone ?? resolveLocalTimeZone();
  const weekDays = explicitWeekDays ?? (isCompact ? 3 : 7);
  const slotHeight = explicitSlotHeight ?? (isCompact ? 48 : 60);

  const labels = React.useMemo<AgendaLabels>(() => {
    const own = agendaLabels(say);
    return { ...own, ...customLabels, views: { ...own.views, ...customLabels?.views } };
  }, [customLabels, say]);

  const [view, setRawView] = useControllable<AgendaView>(controlledView, defaultView, onViewChange);

  const fallbackDate = React.useMemo(
    () => toCalendarDateValue(defaultDate, timeZone),
    [defaultDate, timeZone],
  );
  const controlledCalDate = React.useMemo(
    () =>
      controlledDate !== undefined ? toCalendarDateValue(controlledDate, timeZone) : undefined,
    [controlledDate, timeZone],
  );
  const [date, setRawDate] = useControllable<CalendarDate>(
    controlledCalDate,
    fallbackDate,
    onDateChange,
  );

  const [rollingAnchor, setRollingAnchor] = React.useState<CalendarDate | null>(null);
  const isRolling =
    view === 'week' &&
    weekDays >= 7 &&
    rollingAnchor !== null &&
    isSameCalendarDay(rollingAnchor, date);

  const [selectedEventId, setSelectedEventId] = useControllable<string | null>(
    controlledSelectedId,
    defaultSelectedEventId,
    onEventSelect,
  );

  const [dragState, setDragState] = React.useState<AgendaDragState>({ type: 'idle' });
  const [dropPreview, setDropPreview] = React.useState<AgendaDropPreview | null>(null);
  const [isAllDayExpanded, setIsAllDayExpanded] = React.useState(true);
  const [daysViewportWidth, setDaysViewportWidth] = React.useState(0);
  const [navDirection, setNavDirection] = React.useState<-1 | 0 | 1>(0);

  const toggleAllDayExpanded = React.useCallback(() => {
    setIsAllDayExpanded((prev) => !prev);
  }, []);

  const events = React.useMemo<readonly NormalizedAgendaEvent[]>(
    () =>
      rawEvents.map((ev) => ({
        raw: ev,
        id: ev.id,
        title: ev.title,
        start: toCalendarDateTime(ev.start, timeZone),
        end: toCalendarDateTime(ev.end, timeZone),
        isAllDay: Boolean(ev.isAllDay ?? ev.allDay),
        color: ev.color,
        status: ev.status ?? 'confirmed',
        isReadOnly: Boolean(ev.isReadOnly),
        description: ev.description,
      })),
    [rawEvents, timeZone],
  );

  const visibleDays = React.useMemo<readonly CalendarDate[]>(() => {
    if (view === 'day') return [date];
    if (view === '3day') {
      return [date.subtract({ days: 1 }), date, date.add({ days: 1 })];
    }
    if (view === 'week') {
      if (weekDays >= 7) {
        const start = isRolling ? date : startOfWeekDate(date, locale, firstDayOfWeek);
        return Array.from({ length: 7 }, (_, i) => start.add({ days: i }));
      }
      const half = Math.floor(weekDays / 2);
      return Array.from({ length: weekDays }, (_, i) => date.add({ days: i - half }));
    }
    return [];
  }, [view, date, weekDays, isRolling, locale, firstDayOfWeek]);

  const swipeBuffer = React.useMemo(() => {
    if (!allowsSwipe || visibleDays.length === 0 || daysViewportWidth <= 0) return 0;
    return view === 'day' ? 3 : visibleDays.length;
  }, [allowsSwipe, daysViewportWidth, view, visibleDays.length]);

  const renderedDays = React.useMemo<readonly CalendarDate[]>(() => {
    if (swipeBuffer <= 0 || visibleDays.length === 0) return visibleDays;
    const start = visibleDays[0]!.subtract({ days: swipeBuffer });
    return Array.from({ length: visibleDays.length + 2 * swipeBuffer }, (_, i) =>
      start.add({ days: i }),
    );
  }, [swipeBuffer, visibleDays]);

  const visibleWeeks = React.useMemo<readonly (readonly CalendarDate[])[]>(() => {
    if (view !== 'month') return [];
    const firstOfMonth = date.set({ day: 1 });
    let cursor = startOfWeekDate(firstOfMonth, locale, firstDayOfWeek);
    const weeks: CalendarDate[][] = [];
    for (let r = 0; r < 6; r++) {
      const row: CalendarDate[] = [];
      for (let c = 0; c < 7; c++) {
        row.push(cursor);
        cursor = cursor.add({ days: 1 });
      }
      weeks.push(row);
    }
    return weeks;
  }, [view, date, locale, firstDayOfWeek]);

  const getEventsForDay = React.useCallback(
    (day: CalendarDate) => events.filter((ev) => !ev.isAllDay && isSameCalendarDay(ev.start, day)),
    [events],
  );

  const getAllEventsForDay = React.useCallback(
    (day: CalendarDate) => events.filter((ev) => isSameCalendarDay(ev.start, day)),
    [events],
  );

  const overlapMap = React.useMemo(
    () => computeOverlapLayouts(events, snapMinutes),
    [events, snapMinutes],
  );

  const getEventLayout = React.useCallback(
    (eventId: string) => overlapMap.get(eventId) ?? { columnIndex: 0, totalColumns: 1 },
    [overlapMap],
  );

  const getMonthRowLayout = React.useCallback(
    (week: readonly CalendarDate[]) => computeMonthRowLayout(events, week),
    [events],
  );

  const getPerCellEvents = React.useCallback(
    (day: CalendarDate, week: readonly CalendarDate[]) => computePerCellEvents(events, day, week),
    [events],
  );

  const allDayEvents = React.useMemo(() => events.filter((ev) => ev.isAllDay), [events]);

  const allDayLayout = React.useMemo(
    () => computeAllDayLayout(allDayEvents, renderedDays),
    [allDayEvents, renderedDays],
  );

  const allDayCountPerDay = React.useMemo(
    () => computeAllDayCountPerDay(allDayEvents, renderedDays),
    [allDayEvents, renderedDays],
  );

  const heading = React.useMemo(() => {
    try {
      return new Intl.DateTimeFormat(locale, {
        ...(view === 'year' ? {} : { month: 'long' as const }),
        year: 'numeric',
        timeZone,
      }).format(date.toDate(timeZone));
    } catch {
      return `${date.year}-${String(date.month).padStart(2, '0')}`;
    }
  }, [date, locale, timeZone, view]);

  const setDate = React.useCallback(
    (next: CalendarDate) => {
      setRollingAnchor(null);
      setNavDirection(next.compare(date) > 0 ? 1 : next.compare(date) < 0 ? -1 : 0);
      setRawDate(next);
    },
    [date, setRawDate],
  );

  const setView = React.useCallback(
    (next: AgendaView) => {
      setRollingAnchor(null);
      setNavDirection(0);
      setRawView(next);
    },
    [setRawView],
  );

  const navigate = React.useCallback(
    (dir: -1 | 1) => {
      setNavDirection(dir);
      if (view === 'month') {
        setRawDate(date.add({ months: dir }));
        return;
      }
      if (view === 'year') {
        setRawDate(date.add({ months: 12 * dir }));
        return;
      }
      const step = view === 'day' ? 1 : view === '3day' ? 3 : weekDays;
      const next = date.add({ days: dir * step });
      if (isRolling) setRollingAnchor(next);
      setRawDate(next);
    },
    [date, isRolling, setRawDate, view, weekDays],
  );

  const goToNext = React.useCallback(() => navigate(1), [navigate]);
  const goToPrevious = React.useCallback(() => navigate(-1), [navigate]);

  const goToToday = React.useCallback(() => {
    setDate(todayInTimeZone(timeZone));
  }, [setDate, timeZone]);

  const setVisibleStart = React.useCallback(
    (d: CalendarDate) => {
      setNavDirection(0);
      if (view === 'day') {
        setRawDate(d);
      } else if (view === '3day') {
        setRawDate(d.add({ days: 1 }));
      } else if (view === 'week' && weekDays >= 7) {
        setRollingAnchor(d);
        setRawDate(d);
      } else if (view === 'week') {
        setRawDate(d.add({ days: Math.floor(weekDays / 2) }));
      }
    },
    [setRawDate, view, weekDays],
  );

  const selectEvent = React.useCallback(
    (id: string | null) => {
      setSelectedEventId(id);
    },
    [setSelectedEventId],
  );

  const createEventAt = React.useCallback(
    (day: CalendarDate, hour = startHour) => {
      const start = toCalendarDateTime(day, timeZone).set({ hour, minute: 0, second: 0 });
      const end = start.add({ minutes: defaultEventDuration });
      onEventCreate?.({ start, end, allDay: false });
    },
    [defaultEventDuration, onEventCreate, startHour, timeZone],
  );

  const moveEvent = React.useCallback(
    (eventId: string, deltaMinutes: number) => {
      const ev = events.find((item) => item.id === eventId);
      if (!ev || ev.isReadOnly) return;
      onEventMove?.(
        ev.id,
        ev.start.add({ minutes: deltaMinutes }),
        ev.end.add({ minutes: deltaMinutes }),
      );
    },
    [events, onEventMove],
  );

  const resizeEvent = React.useCallback(
    (eventId: string, deltaMinutes: number) => {
      const ev = events.find((item) => item.id === eventId);
      if (!ev || ev.isReadOnly) return;
      const minEnd = ev.start.add({ minutes: snapMinutes });
      const candidateEnd = ev.end.add({ minutes: deltaMinutes });
      const nextEnd = candidateEnd.compare(minEnd) < 0 ? minEnd : candidateEnd;
      onEventResize?.(ev.id, ev.start, nextEnd);
    },
    [events, onEventResize, snapMinutes],
  );

  const deleteEvent = React.useCallback(
    (eventId: string) => {
      onEventDelete?.(eventId);
    },
    [onEventDelete],
  );

  return {
    view,
    setView,
    date,
    currentDate: date,
    setDate,
    setVisibleStart,
    events,
    allDayEvents,
    allDayLayout,
    allDayCountPerDay,
    isAllDayExpanded,
    toggleAllDayExpanded,
    selectedEventId: selectedEventId ?? null,
    selectEvent,
    dragState,
    setDragState,
    dropPreview,
    setDropPreview,
    startHour,
    endHour,
    slotDuration,
    slotHeight,
    snapMinutes,
    defaultEventDuration,
    firstDayOfWeek,
    hourCycle,
    timeZone,
    locale,
    weekDays,
    allowsSwipe,
    isCompact,
    heading,
    visibleDays,
    renderedDays,
    visibleWeeks,
    daysViewportWidth,
    setDaysViewportWidth,
    labels,
    goToNext,
    goToPrevious,
    navigate,
    goToToday,
    goToday: goToToday,
    getEventsForDay,
    getAllEventsForDay,
    getEventLayout,
    getMonthRowLayout,
    getPerCellEvents,
    createEventAt,
    moveEvent,
    resizeEvent,
    deleteEvent,
    onEventCreate,
    onEventMove,
    onEventResize,
    onEventDelete,
    onEventCopy,
    onEventHover,
    onSelectedBoundsChange,
    createOn,
    views,
    swipeBuffer,
    swipeTrackWidthPct:
      visibleDays.length > 0 ? (renderedDays.length / visibleDays.length) * 100 : 100,
    navDirection,
  };
}

export function useAgendaState(options: UseAgendaOptions = {}, isCompact = false): AgendaCtx {
  return useAgendaInternal(options, isCompact);
}

/**
 * Dual-mode `useAgenda`:
 * - Without arguments inside `<Agenda>`, reads the enclosing `AgendaContext`.
 * - With `UseAgendaOptions`, creates controlled/uncontrolled Agenda state ready to spread into `<Agenda {...agenda}>`.
 */
export function useAgenda(): AgendaCtx | null;
export function useAgenda(options: UseAgendaOptions): AgendaCtx;
export function useAgenda(options?: UseAgendaOptions): AgendaCtx | null {
  const ctx = React.useContext(AgendaContext);
  const created = useAgendaInternal(options ?? EMPTY_OPTIONS, false);
  return options === undefined ? ctx : created;
}
