/* SPDX-License-Identifier: Apache-2.0. */
import * as React from 'react';
import type { CalendarDate, WeekdayName } from './model.js';

export interface CalendarCellRenderProps {
  readonly date: CalendarDate;
  readonly formattedDate: string;
  readonly isSelected: boolean;
  readonly isFocused: boolean;
  readonly isToday: boolean;
  readonly isDisabled: boolean;
  readonly isUnavailable: boolean;
  readonly isOutsideMonth: boolean;
}

export interface CalendarCtx {
  readonly selectionMode: 'single' | 'multiple';
  readonly selectedDates: readonly CalendarDate[];
  readonly focusedDate: CalendarDate;
  readonly visibleYear: number;
  readonly visibleMonth: number;
  readonly visibleMonths: number;
  readonly firstDayOfWeek: WeekdayName;
  readonly weeksInMonth?: number;
  readonly locale?: string;
  readonly calendarSystem?: string;
  readonly isDisabled: boolean;
  readonly isReadOnly: boolean;
  readonly isInvalid: boolean;
  readonly yearPickerOpen: boolean;
  readonly setYearPickerOpen: (open: boolean) => void;
  readonly isDateDisabled: (date: CalendarDate) => boolean;
  readonly isDateUnavailable: (date: CalendarDate) => boolean;
  readonly isDateSelected: (date: CalendarDate) => boolean;
  readonly selectDate: (date: CalendarDate) => void;
  readonly focusDate: (date: CalendarDate) => void;
  readonly navigateMonth: (delta: number) => void;
  readonly selectYear: (year: number) => void;
}

export const CalendarContext = React.createContext<CalendarCtx | null>(null);
export const GridMonthContext = React.createContext<{
  readonly year: number;
  readonly month: number;
} | null>(null);
