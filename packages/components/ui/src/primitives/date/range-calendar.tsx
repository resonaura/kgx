/* SPDX-License-Identifier: Apache-2.0. */
import * as React from 'react';
import { colorToken, corners, insets, px, SolidMaterial, type UiStyleSpec } from '@kgx/ir';
import { composeStyles } from '../../styles/sheet.js';
import { useKgxUi } from '../context.js';
import { Row, Stack } from '../elements.js';
import { useControllable } from '../kit/controllable.js';
import {
  CalendarCellIndicator,
  CalendarContext,
  CalendarGridHeader,
  CalendarHeader,
  CalendarHeaderCell,
  CalendarHeading,
  CalendarNavButton,
  CalendarYearPickerCell,
  CalendarYearPickerGrid,
  CalendarYearPickerGridBody,
  CalendarYearPickerTrigger,
  CalendarYearPickerTriggerHeading,
  CalendarYearPickerTriggerIndicator,
  type CalendarCtx,
} from './calendar.js';
import {
  CalendarDate,
  enumerateDatesInRange,
  isDateOutOfBounds,
  parseDate,
  today,
  type DateRangeValue,
  type DateValue,
  type NormalizedDateRange,
  type WeekdayName,
} from './model.js';
import {
  RangeCalendarCell,
  RangeCalendarGrid,
  RangeCalendarGridBody,
  RangeContext,
  type RangeCalendarCellRenderProps,
} from './range-calendar-grid.js';
import { useSay, useUiLanguage } from '../provider/language.js';

export {
  RangeCalendarCell,
  RangeCalendarGrid,
  RangeCalendarGridBody,
  type RangeCalendarCellRenderProps,
};

export interface RangeCalendarProps {
  readonly id?: string;
  readonly value?: DateRangeValue | null;
  readonly defaultValue?: DateRangeValue | null;
  readonly onChange?: (range: NormalizedDateRange) => void;
  readonly focusedValue?: DateValue;
  readonly defaultFocusedValue?: DateValue;
  readonly onFocusChange?: (date: CalendarDate) => void;
  readonly minValue?: DateValue;
  readonly maxValue?: DateValue;
  readonly isDateUnavailable?: (date: CalendarDate) => boolean;
  readonly allowsNonContiguousRanges?: boolean;
  readonly firstDayOfWeek?: WeekdayName;
  readonly weeksInMonth?: number;
  readonly visibleDuration?: { readonly months?: number };
  readonly pageBehavior?: 'single' | 'visible';
  readonly locale?: string;
  readonly calendarSystem?: string;
  readonly isDisabled?: boolean;
  readonly isReadOnly?: boolean;
  readonly isInvalid?: boolean;
  readonly isYearPickerOpen?: boolean;
  readonly defaultYearPickerOpen?: boolean;
  readonly onYearPickerOpenChange?: (open: boolean) => void;
  readonly 'aria-label'?: string;
  readonly className?: string;
  readonly style?: UiStyleSpec;
  readonly children?: React.ReactNode;
}

function normalizeRange(input: DateRangeValue | null | undefined): NormalizedDateRange | null {
  if (!input) return null;
  const start = parseDate(input.start);
  const end = parseDate(input.end);
  return start.compare(end) <= 0 ? { start, end } : { start: end, end: start };
}

function RangeCalendarRoot({
  id,
  value: controlledValue,
  defaultValue,
  onChange,
  focusedValue: controlledFocused,
  defaultFocusedValue,
  onFocusChange,
  minValue,
  maxValue,
  isDateUnavailable: unavailableProp,
  allowsNonContiguousRanges = false,
  firstDayOfWeek = 'sun',
  weeksInMonth,
  visibleDuration,
  pageBehavior = 'visible',
  locale: ownLocale,
  calendarSystem,
  isDisabled = false,
  isReadOnly = false,
  isInvalid = false,
  isYearPickerOpen: controlledYearOpen,
  defaultYearPickerOpen = false,
  onYearPickerOpenChange,
  'aria-label': ownAriaLabel,
  className,
  style,
  children,
}: RangeCalendarProps): React.ReactElement {
  const spokenLocale = useUiLanguage().locale;
  const locale = ownLocale ?? spokenLocale;
  const t = useSay();
  const ariaLabel = ownAriaLabel ?? t('Date range calendar');
  const { theme } = useKgxUi();
  const [uncontrolledRange, setUncontrolledRange] = React.useState<NormalizedDateRange | null>(() =>
    normalizeRange(defaultValue),
  );
  const range = React.useMemo(
    () => (controlledValue !== undefined ? normalizeRange(controlledValue) : uncontrolledRange),
    [controlledValue, uncontrolledRange],
  );
  const [anchor, setAnchor] = React.useState<CalendarDate | null>(null);
  const [hovered, setHovered] = React.useState<CalendarDate | null>(null);

  const initialFocus = defaultFocusedValue
    ? parseDate(defaultFocusedValue)
    : (range?.start ?? today());
  const [internalFocused, setInternalFocused] = React.useState<CalendarDate>(initialFocus);
  const focusedDate =
    controlledFocused !== undefined ? parseDate(controlledFocused) : internalFocused;
  const [yearPickerOpen, setYearPickerOpen] = useControllable(
    controlledYearOpen,
    defaultYearPickerOpen,
    onYearPickerOpenChange,
  );
  const visibleMonths = Math.max(1, visibleDuration?.months ?? 1);

  const focusDate = React.useCallback(
    (next: CalendarDate) => {
      if (controlledFocused === undefined) setInternalFocused(next);
      onFocusChange?.(next);
    },
    [controlledFocused, onFocusChange],
  );

  const checkUnavailable = React.useCallback(
    (date: CalendarDate) => Boolean(unavailableProp?.(date)),
    [unavailableProp],
  );

  const checkDisabled = React.useCallback(
    (date: CalendarDate) => isDisabled || isDateOutOfBounds(date, minValue, maxValue),
    [isDisabled, maxValue, minValue],
  );

  const rangeValid = React.useCallback(
    (start: CalendarDate, end: CalendarDate) => {
      if (allowsNonContiguousRanges) return true;
      return !enumerateDatesInRange(start, end).some((d) => checkUnavailable(d));
    },
    [allowsNonContiguousRanges, checkUnavailable],
  );

  const selectRangeDate = React.useCallback(
    (date: CalendarDate) => {
      if (isReadOnly || checkDisabled(date) || checkUnavailable(date)) return;
      focusDate(date);
      if (!anchor) {
        setAnchor(date);
        setHovered(date);
        return;
      }
      const [start, end] = anchor.compare(date) <= 0 ? [anchor, date] : [date, anchor];
      if (!rangeValid(start, end)) {
        setAnchor(date);
        return;
      }
      const next: NormalizedDateRange = { start, end };
      setAnchor(null);
      setHovered(null);
      if (controlledValue === undefined) setUncontrolledRange(next);
      onChange?.(next);
    },
    [
      anchor,
      checkDisabled,
      checkUnavailable,
      controlledValue,
      focusDate,
      isReadOnly,
      onChange,
      rangeValid,
    ],
  );

  const highlightedRange: NormalizedDateRange | null = React.useMemo(() => {
    if (anchor) {
      const target = hovered ?? anchor;
      const [s, e] = anchor.compare(target) <= 0 ? [anchor, target] : [target, anchor];
      return { start: s, end: e };
    }
    return range;
  }, [anchor, hovered, range]);

  const navigateMonth = React.useCallback(
    (delta: number) => {
      const step = pageBehavior === 'visible' ? delta * visibleMonths : delta;
      focusDate(focusedDate.add({ months: step }));
    },
    [focusDate, focusedDate, pageBehavior, visibleMonths],
  );

  const calCtx: CalendarCtx = {
    selectionMode: 'single',
    selectedDates: highlightedRange ? [highlightedRange.start, highlightedRange.end] : [],
    focusedDate,
    visibleYear: focusedDate.year,
    visibleMonth: focusedDate.month,
    visibleMonths,
    firstDayOfWeek,
    weeksInMonth,
    locale,
    calendarSystem,
    isDisabled,
    isReadOnly,
    isInvalid,
    yearPickerOpen,
    setYearPickerOpen,
    isDateDisabled: checkDisabled,
    isDateUnavailable: checkUnavailable,
    isDateSelected: (d) =>
      highlightedRange != null &&
      d.compare(highlightedRange.start) >= 0 &&
      d.compare(highlightedRange.end) <= 0,
    selectDate: selectRangeDate,
    focusDate,
    navigateMonth,
    selectYear: (year) => {
      focusDate(focusedDate.set({ year }));
      setYearPickerOpen(false);
    },
  };

  return (
    <CalendarContext.Provider value={calCtx}>
      <RangeContext.Provider
        value={{ range, anchor, hovered, setHovered, highlightedRange, selectRangeDate }}
      >
        <Stack
          id={id}
          role="application"
          ariaLabel={ariaLabel}
          gapPx={10}
          className={className}
          dataKind="range-calendar"
          style={composeStyles(
            {
              layout: { padding: insets(12), minWidth: px(252) },
              material: new SolidMaterial(colorToken('card')),
              corners: corners(theme.palette.radii.card),
              border: {
                width: 1,
                style: 'solid',
                color: isInvalid ? colorToken('critical') : colorToken('border'),
              },
              opacity: isDisabled ? 0.55 : 1,
            },
            style,
          )}
        >
          {children ?? (
            <>
              <CalendarHeader>
                <CalendarNavButton slot="previous" />
                <CalendarYearPickerTrigger>
                  <CalendarYearPickerTriggerHeading />
                  <CalendarYearPickerTriggerIndicator />
                </CalendarYearPickerTrigger>
                <CalendarNavButton slot="next" />
              </CalendarHeader>
              {yearPickerOpen ? (
                <CalendarYearPickerGrid>
                  <CalendarYearPickerGridBody />
                </CalendarYearPickerGrid>
              ) : (
                <Row gapPx={16} align="start">
                  {Array.from({ length: visibleMonths }, (_, offset) => (
                    <RangeCalendarGrid key={offset} offsetMonths={offset}>
                      <CalendarGridHeader />
                      <RangeCalendarGridBody />
                    </RangeCalendarGrid>
                  ))}
                </Row>
              )}
            </>
          )}
        </Stack>
      </RangeContext.Provider>
    </CalendarContext.Provider>
  );
}

export const RangeCalendar = Object.assign(RangeCalendarRoot, {
  Header: CalendarHeader,
  Heading: CalendarHeading,
  NavButton: CalendarNavButton,
  Grid: RangeCalendarGrid,
  GridHeader: CalendarGridHeader,
  GridBody: RangeCalendarGridBody,
  HeaderCell: CalendarHeaderCell,
  Cell: RangeCalendarCell,
  CellIndicator: CalendarCellIndicator,
  YearPickerTrigger: CalendarYearPickerTrigger,
  YearPickerTriggerHeading: CalendarYearPickerTriggerHeading,
  YearPickerTriggerIndicator: CalendarYearPickerTriggerIndicator,
  YearPickerGrid: CalendarYearPickerGrid,
  YearPickerGridBody: CalendarYearPickerGridBody,
  YearPickerCell: CalendarYearPickerCell,
});
