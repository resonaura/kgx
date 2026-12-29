/* SPDX-License-Identifier: Apache-2.0. */
import * as React from 'react';
import { colorToken, corners, insets, px, SolidMaterial, type UiStyleSpec } from '@kgx/ir';
import { composeStyles } from '../../styles/sheet.js';
import { useKgxUi } from '../context.js';
import { useRetroLook } from '../../tokens/retro.js';
import { Row, Stack } from '../elements.js';
import { useControllable } from '../kit/controllable.js';
import {
  CalendarContext,
  type CalendarCellRenderProps,
  type CalendarCtx,
} from './calendar-context.js';
import {
  CalendarCell,
  CalendarCellIndicator,
  CalendarGrid,
  CalendarGridBody,
  CalendarGridHeader,
  CalendarHeader,
  CalendarHeaderCell,
  CalendarHeading,
  CalendarNavButton,
} from './calendar-parts.js';
import {
  CalendarYearPickerCell,
  CalendarYearPickerGrid,
  CalendarYearPickerGridBody,
  CalendarYearPickerTrigger,
  CalendarYearPickerTriggerHeading,
  CalendarYearPickerTriggerIndicator,
} from './calendar-year-picker.js';
import {
  CalendarDate,
  isDateOutOfBounds,
  parseDate,
  parseDateOptional,
  today,
  type DateValue,
  type WeekdayName,
} from './model.js';
import { useSay, useUiLanguage } from '../provider/language.js';

export {
  CalendarContext,
  CalendarHeader,
  CalendarHeading,
  CalendarNavButton,
  CalendarGrid,
  CalendarGridHeader,
  CalendarGridBody,
  CalendarHeaderCell,
  CalendarCell,
  CalendarCellIndicator,
  CalendarYearPickerTrigger,
  CalendarYearPickerTriggerHeading,
  CalendarYearPickerTriggerIndicator,
  CalendarYearPickerGrid,
  CalendarYearPickerGridBody,
  CalendarYearPickerCell,
  type CalendarCellRenderProps,
  type CalendarCtx,
};

export interface CalendarProps {
  readonly id?: string;
  readonly selectionMode?: 'single' | 'multiple';
  readonly value?: DateValue | readonly DateValue[] | null;
  readonly defaultValue?: DateValue | readonly DateValue[] | null;
  readonly onChange?: (value: CalendarDate | readonly CalendarDate[]) => void;
  readonly focusedValue?: DateValue;
  readonly defaultFocusedValue?: DateValue;
  readonly onFocusChange?: (date: CalendarDate) => void;
  readonly minValue?: DateValue;
  readonly maxValue?: DateValue;
  readonly isDateUnavailable?: (date: CalendarDate) => boolean;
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

function normalizeSelection(
  val: DateValue | readonly DateValue[] | null | undefined,
): readonly CalendarDate[] {
  if (val == null) return [];
  if (Array.isArray(val)) return val.map(parseDate);
  const parsed = parseDateOptional(val as DateValue);
  return parsed ? [parsed] : [];
}

function CalendarRoot({
  id,
  selectionMode = 'single',
  value: controlledValue,
  defaultValue,
  onChange,
  focusedValue: controlledFocused,
  defaultFocusedValue,
  onFocusChange,
  minValue,
  maxValue,
  isDateUnavailable: unavailableProp,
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
}: CalendarProps): React.ReactElement {
  const spokenLocale = useUiLanguage().locale;
  const locale = ownLocale ?? spokenLocale;
  const t = useSay();
  const ariaLabel = ownAriaLabel ?? t('Calendar');
  const { theme } = useKgxUi();
  const retro = useRetroLook();
  const [uncontrolledDates, setUncontrolledDates] = React.useState<readonly CalendarDate[]>(() =>
    normalizeSelection(defaultValue),
  );
  const selectedDates = React.useMemo(
    () => (controlledValue !== undefined ? normalizeSelection(controlledValue) : uncontrolledDates),
    [controlledValue, uncontrolledDates],
  );
  const initialFocus = defaultFocusedValue
    ? parseDate(defaultFocusedValue)
    : (selectedDates[0] ?? today());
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

  const selectDate = React.useCallback(
    (date: CalendarDate) => {
      if (isReadOnly || checkDisabled(date) || checkUnavailable(date)) return;
      focusDate(date);
      if (selectionMode === 'multiple') {
        const exists = selectedDates.some((d) => d.equals(date));
        const next = exists
          ? selectedDates.filter((d) => !d.equals(date))
          : [...selectedDates, date];
        if (controlledValue === undefined) setUncontrolledDates(next);
        onChange?.(next);
      } else {
        if (controlledValue === undefined) setUncontrolledDates([date]);
        onChange?.(date);
      }
    },
    [
      checkDisabled,
      checkUnavailable,
      controlledValue,
      focusDate,
      isReadOnly,
      onChange,
      selectedDates,
      selectionMode,
    ],
  );

  const ctxValue: CalendarCtx = {
    selectionMode,
    selectedDates,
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
    isDateSelected: (date) => selectedDates.some((d) => d.equals(date)),
    selectDate,
    focusDate,
    navigateMonth: (delta) =>
      focusDate(
        focusedDate.add({ months: pageBehavior === 'visible' ? delta * visibleMonths : delta }),
      ),
    selectYear: (year) => {
      focusDate(focusedDate.set({ year }));
      setYearPickerOpen(false);
    },
  };

  return (
    <CalendarContext.Provider value={ctxValue}>
      <Stack
        id={id}
        role="application"
        ariaLabel={ariaLabel}
        gapPx={10}
        className={className}
        dataKind="calendar"
        style={composeStyles(
          retro
            ? {
                layout: { padding: insets(retro.kind === 'classic' ? 6 : 10), minWidth: px(252) },
                ...retro.panelSurface,
                ...(isInvalid
                  ? { border: { width: 1, style: 'solid', color: colorToken('critical') } }
                  : {}),
                opacity: isDisabled ? 0.55 : 1,
              }
            : {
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
                  <CalendarGrid key={offset} offsetMonths={offset}>
                    <CalendarGridHeader />
                    <CalendarGridBody />
                  </CalendarGrid>
                ))}
              </Row>
            )}
          </>
        )}
      </Stack>
    </CalendarContext.Provider>
  );
}

export const Calendar = Object.assign(CalendarRoot, {
  Header: CalendarHeader,
  Heading: CalendarHeading,
  NavButton: CalendarNavButton,
  Grid: CalendarGrid,
  GridHeader: CalendarGridHeader,
  GridBody: CalendarGridBody,
  HeaderCell: CalendarHeaderCell,
  Cell: CalendarCell,
  CellIndicator: CalendarCellIndicator,
  YearPickerTrigger: CalendarYearPickerTrigger,
  YearPickerTriggerHeading: CalendarYearPickerTriggerHeading,
  YearPickerTriggerIndicator: CalendarYearPickerTriggerIndicator,
  YearPickerGrid: CalendarYearPickerGrid,
  YearPickerGridBody: CalendarYearPickerGridBody,
  YearPickerCell: CalendarYearPickerCell,
});
