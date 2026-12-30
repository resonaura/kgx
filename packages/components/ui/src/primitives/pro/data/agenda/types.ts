/* SPDX-License-Identifier: Apache-2.0. */
import * as React from 'react';
import type { ColorValue, UiStyleSpec } from '@kgx/ir';
import type { HostBounds, HostMotionLayerHandle, HostSurfacePointerEvent } from '@kgx/host';
import type {
  CalendarDate,
  CalendarDateLike,
  CalendarDateTime,
  DateValue,
  WeekdayName,
} from '../../../date/model.js';

export type AgendaView = 'day' | '3day' | 'week' | 'month' | 'year';

export type AgendaEventStatus = 'confirmed' | 'unconfirmed' | 'declined';

export type AgendaDateInput = Date | CalendarDate | CalendarDateTime | CalendarDateLike | string;

export interface AgendaEvent {
  readonly id: string;
  readonly title: string;
  readonly start: AgendaDateInput;
  readonly end: AgendaDateInput;
  readonly isAllDay?: boolean;
  /** Alias for `isAllDay` retained for compatibility with earlier Agenda callers. */
  readonly allDay?: boolean;
  readonly color?: string | ColorValue;
  readonly status?: AgendaEventStatus;
  readonly isReadOnly?: boolean;
  readonly description?: string;
}

export interface NormalizedAgendaEvent {
  readonly raw: AgendaEvent;
  readonly id: string;
  readonly title: string;
  readonly start: CalendarDateTime;
  readonly end: CalendarDateTime;
  readonly isAllDay: boolean;
  readonly color?: string | ColorValue;
  readonly status: AgendaEventStatus;
  readonly isReadOnly: boolean;
  readonly description?: string;
}

export interface AgendaEventLayout {
  readonly columnIndex: number;
  readonly totalColumns: number;
}

export interface AgendaAllDayLayoutItem {
  readonly event: NormalizedAgendaEvent;
  readonly colStart: number;
  readonly colSpan: number;
  readonly row: number;
}

export interface AgendaMonthRowLayout {
  readonly items: readonly AgendaAllDayLayoutItem[];
  readonly rowCount: number;
  readonly rowCountPerCol: readonly number[];
}

export type AgendaDragState =
  | { readonly type: 'idle' }
  | { readonly type: 'creating'; readonly date: CalendarDate }
  | { readonly type: 'moving'; readonly eventId: string }
  | { readonly type: 'moving-month'; readonly eventId: string }
  | { readonly type: 'resizing'; readonly eventId: string };

export interface AgendaDropPreview {
  readonly dateStr: string;
  readonly topPx?: number;
  readonly heightPx?: number;
  readonly color?: string | ColorValue;
}

export interface AgendaNow {
  readonly today: CalendarDate;
  readonly minutes: number;
}

export interface AgendaLabels {
  readonly today: string;
  readonly allDay: string;
  readonly allDayCount: (count: number) => string;
  readonly more: (count: number) => string;
  readonly expandAllDay: string;
  readonly collapseAllDay: string;
  readonly views: Readonly<Record<AgendaView, string>>;
}

export interface UseAgendaOptions {
  readonly events?: readonly AgendaEvent[];
  readonly view?: AgendaView;
  readonly defaultView?: AgendaView;
  readonly onViewChange?: (view: AgendaView) => void;
  readonly date?: DateValue;
  readonly defaultDate?: DateValue;
  readonly onDateChange?: (date: CalendarDate) => void;
  readonly selectedEventId?: string | null;
  readonly defaultSelectedEventId?: string | null;
  readonly onEventSelect?: (eventId: string | null) => void;
  readonly onEventCreate?: (draft: {
    readonly start: CalendarDateTime;
    readonly end: CalendarDateTime;
    readonly allDay?: boolean;
  }) => void;
  readonly onEventMove?: (eventId: string, start: CalendarDateTime, end: CalendarDateTime) => void;
  readonly onEventResize?: (
    eventId: string,
    start: CalendarDateTime,
    end: CalendarDateTime,
  ) => void;
  readonly onEventDelete?: (eventId: string) => void;
  /** Dropped elsewhere with Alt held; without it such a drop moves the event. */
  readonly onEventCopy?: (eventId: string, start: CalendarDateTime, end: CalendarDateTime) => void;
  /** The event under the pointer. */
  readonly onEventHover?: (eventId: string | null) => void;
  /** Where the selected event lies in the viewport, for what is shown beside it; null when out of sight. */
  readonly onSelectedBoundsChange?: (bounds: HostBounds | null) => void;
  /** With `double-press` a single one on an empty place only lets go of the selection. */
  readonly createOn?: 'press' | 'double-press';
  /** The views that the heading offers. */
  readonly views?: readonly AgendaView[];
  readonly startHour?: number;
  readonly endHour?: number;
  readonly slotDuration?: number;
  readonly slotHeight?: number;
  readonly snapMinutes?: number;
  readonly defaultEventDuration?: number;
  readonly firstDayOfWeek?: WeekdayName;
  readonly hourCycle?: 12 | 24;
  readonly timeZone?: string;
  readonly locale?: string;
  readonly weekDays?: number;
  readonly allowsSwipe?: boolean;
  readonly labels?: Partial<AgendaLabels>;
}

export interface AgendaCtx {
  readonly view: AgendaView;
  readonly setView: (v: AgendaView) => void;
  readonly date: CalendarDate;
  /** Compatibility alias for `date`. */
  readonly currentDate: CalendarDate;
  readonly setDate: (d: CalendarDate) => void;
  readonly setVisibleStart: (d: CalendarDate) => void;
  readonly events: readonly NormalizedAgendaEvent[];
  readonly allDayEvents: readonly NormalizedAgendaEvent[];
  readonly allDayLayout: readonly AgendaAllDayLayoutItem[];
  readonly allDayCountPerDay: readonly number[];
  readonly isAllDayExpanded: boolean;
  readonly toggleAllDayExpanded: () => void;
  readonly selectedEventId: string | null;
  readonly selectEvent: (eventId: string | null) => void;
  readonly dragState: AgendaDragState;
  readonly setDragState: React.Dispatch<React.SetStateAction<AgendaDragState>>;
  readonly dropPreview: AgendaDropPreview | null;
  readonly setDropPreview: React.Dispatch<React.SetStateAction<AgendaDropPreview | null>>;
  readonly startHour: number;
  readonly endHour: number;
  readonly slotDuration: number;
  readonly slotHeight: number;
  readonly snapMinutes: number;
  readonly defaultEventDuration: number;
  readonly firstDayOfWeek?: WeekdayName;
  readonly hourCycle?: 12 | 24;
  readonly timeZone: string;
  readonly locale?: string;
  readonly weekDays: number;
  readonly allowsSwipe: boolean;
  readonly isCompact: boolean;
  readonly heading: string;
  readonly visibleDays: readonly CalendarDate[];
  readonly renderedDays: readonly CalendarDate[];
  readonly visibleWeeks: readonly (readonly CalendarDate[])[];
  readonly daysViewportWidth: number;
  readonly setDaysViewportWidth: (width: number) => void;
  readonly labels: AgendaLabels;
  readonly goToNext: () => void;
  readonly goToPrevious: () => void;
  readonly navigate: (dir: -1 | 1) => void;
  readonly goToToday: () => void;
  readonly goToday: () => void;
  readonly getEventsForDay: (day: CalendarDate) => readonly NormalizedAgendaEvent[];
  readonly getAllEventsForDay: (day: CalendarDate) => readonly NormalizedAgendaEvent[];
  readonly getEventLayout: (eventId: string) => AgendaEventLayout;
  readonly getMonthRowLayout: (week: readonly CalendarDate[]) => AgendaMonthRowLayout;
  readonly getPerCellEvents: (
    date: CalendarDate,
    week: readonly CalendarDate[],
  ) => readonly NormalizedAgendaEvent[];
  readonly createEventAt: (date: CalendarDate, hour?: number) => void;
  readonly moveEvent: (eventId: string, deltaMinutes: number) => void;
  readonly resizeEvent: (eventId: string, deltaMinutes: number) => void;
  readonly deleteEvent: (eventId: string) => void;
  readonly onEventCreate?: UseAgendaOptions['onEventCreate'];
  readonly onEventMove?: UseAgendaOptions['onEventMove'];
  readonly onEventResize?: UseAgendaOptions['onEventResize'];
  readonly onEventDelete?: UseAgendaOptions['onEventDelete'];
  readonly onEventCopy?: UseAgendaOptions['onEventCopy'];
  readonly onEventHover?: UseAgendaOptions['onEventHover'];
  readonly onSelectedBoundsChange?: UseAgendaOptions['onSelectedBoundsChange'];
  readonly createOn?: UseAgendaOptions['createOn'];
  readonly views?: UseAgendaOptions['views'];
  readonly focusEventAfterChange?: (eventId: string | null) => void;
  readonly registerEventFocus?: (eventId: string, focusFn: (() => void) | null) => void;
  readonly registerCellMoreFocus?: (dateStr: string, focusFn: (() => void) | null) => void;
  readonly registerTimeGridFocus?: (focusFn: (() => void) | null) => void;
  readonly registerMonthCellBounds?: (dateStr: string, bounds: HostBounds | null) => void;
  readonly hitTestMonthCell?: (clientX: number, clientY: number) => string | null;
  readonly registerSwipeTrack?: (
    handle: HostMotionLayerHandle | null,
    mode?: 'allday',
  ) => () => void;
  readonly swipeHandlers?: {
    readonly attachWheelElement: (node: unknown) => void;
    readonly onPointerDownEvent: (ev: HostSurfacePointerEvent) => void;
    readonly onPointerMoveEvent: (ev: HostSurfacePointerEvent) => void;
    readonly onPointerUpEvent: (ev: HostSurfacePointerEvent) => void;
    readonly onPointerCancel: () => void;
  };
  readonly swipeBuffer?: number;
  readonly swipeTrackWidthPct?: number;
  readonly navDirection?: -1 | 0 | 1;
}

export interface AgendaProps extends UseAgendaOptions {
  readonly id?: string;
  readonly 'aria-label'?: string;
  readonly className?: string;
  readonly style?: UiStyleSpec;
  readonly children?: React.ReactNode;
}

export const AgendaContext = React.createContext<AgendaCtx | null>(null);
export const AgendaNowContext = React.createContext<AgendaNow | null>(null);

export interface AgendaStaticOverlayState {
  readonly referenceDate: CalendarDate;
}

export const AgendaStaticOverlayContext = React.createContext<AgendaStaticOverlayState | null>(
  null,
);

export function useAgendaContext(): AgendaCtx | null {
  return React.useContext(AgendaContext);
}

export function useAgendaNow(): AgendaNow | null {
  return React.useContext(AgendaNowContext);
}

export function useAgendaStaticOverlay(): AgendaStaticOverlayState | null {
  return React.useContext(AgendaStaticOverlayContext);
}
