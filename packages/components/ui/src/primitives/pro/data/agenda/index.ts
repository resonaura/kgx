/* SPDX-License-Identifier: Apache-2.0. */
import { AgendaAllDayEvent, AgendaAllDayLabel, AgendaAllDaySection } from './all-day.js';
import { AgendaEventCard } from './event-card.js';
import { AgendaEventTime, AgendaEventTitle } from './event-parts.js';
import {
  AgendaHeader,
  AgendaHeading,
  AgendaNavButton,
  AgendaNavigation,
  AgendaTodayButton,
  AgendaViewSelector,
} from './header.js';
import {
  AgendaMonthCell,
  AgendaMonthGrid,
  AgendaMonthRow,
  AgendaMonthSpanningEvent,
} from './month-grid.js';
import { AgendaMonthEvent } from './month-event.js';
import { AgendaRoot } from './root.js';
import {
  AgendaBody,
  AgendaCurrentTimeIndicator,
  AgendaDayHeader,
  AgendaWeekHeader,
} from './week-header.js';
import { AgendaDayColumn, AgendaDayColumns, AgendaTimeGrid } from './time-grid.js';

export {
  AgendaContext,
  AgendaNowContext,
  useAgendaContext,
  useAgendaNow,
  type AgendaAllDayLayoutItem,
  type AgendaCtx,
  type AgendaDateInput,
  type AgendaDragState,
  type AgendaDropPreview,
  type AgendaEvent,
  type AgendaEventLayout,
  type AgendaEventStatus,
  type AgendaLabels,
  type AgendaMonthRowLayout,
  type AgendaNow,
  type AgendaProps,
  type AgendaView,
  type NormalizedAgendaEvent,
  type UseAgendaOptions,
} from './types.js';
export { useAgenda, useAgendaState } from './use-agenda.js';
export {
  AgendaRoot,
  AgendaHeader,
  AgendaHeading,
  AgendaNavigation,
  AgendaNavButton,
  AgendaTodayButton,
  AgendaViewSelector,
  AgendaBody,
  AgendaWeekHeader,
  AgendaDayHeader,
  AgendaAllDaySection,
  AgendaAllDayLabel,
  AgendaAllDayEvent,
  AgendaTimeGrid,
  AgendaCurrentTimeIndicator,
  AgendaDayColumns,
  AgendaDayColumn,
  AgendaEventCard,
  AgendaEventTitle,
  AgendaEventTime,
  AgendaMonthGrid,
  AgendaMonthRow,
  AgendaMonthSpanningEvent,
  AgendaMonthCell,
  AgendaMonthEvent,
};
export { isSameCalendarDay as sameCalendarDay } from './date.js';

export const Agenda = Object.assign(AgendaRoot, {
  Root: AgendaRoot,
  Header: AgendaHeader,
  Heading: AgendaHeading,
  Navigation: AgendaNavigation,
  NavButton: AgendaNavButton,
  TodayButton: AgendaTodayButton,
  ViewSelector: AgendaViewSelector,
  Body: AgendaBody,
  WeekHeader: AgendaWeekHeader,
  DayHeader: AgendaDayHeader,
  AllDaySection: AgendaAllDaySection,
  AllDayLabel: AgendaAllDayLabel,
  AllDayEvent: AgendaAllDayEvent,
  TimeGrid: AgendaTimeGrid,
  CurrentTimeIndicator: AgendaCurrentTimeIndicator,
  DayColumns: AgendaDayColumns,
  DayColumn: AgendaDayColumn,
  Event: AgendaEventCard,
  EventTitle: AgendaEventTitle,
  EventTime: AgendaEventTime,
  MonthGrid: AgendaMonthGrid,
  MonthRow: AgendaMonthRow,
  MonthSpanningEvent: AgendaMonthSpanningEvent,
  MonthCell: AgendaMonthCell,
  MonthEvent: AgendaMonthEvent,
});
export {
  AgendaMonthGlance,
  AgendaYearGrid,
  busyDays,
  type AgendaMonthGlanceProps,
} from './year-grid.js';
