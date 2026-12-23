/* SPDX-License-Identifier: Apache-2.0. */
import * as React from 'react';
import {
  colorToken,
  corners,
  insets,
  mixColor,
  px,
  SolidMaterial,
  transparentColor,
  type UiStyleSpec,
} from '@kgx/ir';
import type { HostKeyEvent } from '@kgx/host';
import { composeStyles } from '../../styles/sheet.js';
import { useKgxUi } from '../context.js';
import { useRetroLook } from '../../tokens/retro.js';
import { Grid, Pressable, Stack, Text } from '../elements.js';
import { CalendarContext } from './calendar-context.js';
import { buildMonthCells, CalendarDate, today, type NormalizedDateRange } from './model.js';

export interface RangeCalendarCellRenderProps {
  readonly date: CalendarDate;
  readonly formattedDate: string;
  readonly isSelected: boolean;
  readonly isSelectionStart: boolean;
  readonly isSelectionEnd: boolean;
  readonly isFocused: boolean;
  readonly isToday: boolean;
  readonly isDisabled: boolean;
  readonly isUnavailable: boolean;
  readonly isOutsideMonth: boolean;
}

export interface RangeCtx {
  readonly range: NormalizedDateRange | null;
  readonly anchor: CalendarDate | null;
  readonly hovered: CalendarDate | null;
  readonly setHovered: (date: CalendarDate | null) => void;
  readonly highlightedRange: NormalizedDateRange | null;
  readonly selectRangeDate: (date: CalendarDate) => void;
}

export const RangeContext = React.createContext<RangeCtx | null>(null);
export const RangeMonthContext = React.createContext<{
  readonly year: number;
  readonly month: number;
} | null>(null);

export function RangeCalendarGrid({
  offsetMonths = 0,
  className,
  style,
  children,
}: {
  readonly offsetMonths?: number;
  readonly className?: string;
  readonly style?: UiStyleSpec;
  readonly children?: React.ReactNode;
}): React.ReactElement {
  const cal = React.useContext(CalendarContext);
  const d = cal
    ? new CalendarDate(cal.visibleYear, cal.visibleMonth, 1).add({ months: offsetMonths })
    : today();
  return (
    <RangeMonthContext.Provider value={{ year: d.year, month: d.month }}>
      <Stack
        role="grid"
        gapPx={4}
        className={className}
        dataKind="range-calendar-grid"
        style={style}
      >
        {children}
      </Stack>
    </RangeMonthContext.Provider>
  );
}

export function RangeCalendarGridBody({
  className,
  style,
  children,
}: {
  readonly className?: string;
  readonly style?: UiStyleSpec;
  readonly children?: React.ReactNode | ((date: CalendarDate) => React.ReactNode);
}): React.ReactElement {
  const cal = React.useContext(CalendarContext);
  const monthCtx = React.useContext(RangeMonthContext);
  const year = monthCtx?.year ?? cal?.visibleYear ?? today().year;
  const month = monthCtx?.month ?? cal?.visibleMonth ?? today().month;
  const cells = React.useMemo(
    () => buildMonthCells(year, month, cal?.firstDayOfWeek, cal?.weeksInMonth),
    [cal?.firstDayOfWeek, cal?.weeksInMonth, month, year],
  );
  return (
    <Grid
      columns={7}
      gapPx={2}
      className={className}
      dataKind="range-calendar-grid-body"
      style={style}
    >
      {typeof children === 'function'
        ? cells.map((date) => (
            <React.Fragment key={date.toString()}>{children(date)}</React.Fragment>
          ))
        : (children ??
          cells.map((date) => <RangeCalendarCell key={date.toString()} date={date} />))}
    </Grid>
  );
}

export function RangeCalendarCell({
  date,
  className,
  style,
  children,
}: {
  readonly date: CalendarDate;
  readonly className?: string;
  readonly style?: UiStyleSpec;
  readonly children?: React.ReactNode | ((state: RangeCalendarCellRenderProps) => React.ReactNode);
}): React.ReactElement {
  const { theme } = useKgxUi();
  const retro = useRetroLook();
  const cal = React.useContext(CalendarContext);
  const rangeCtx = React.useContext(RangeContext);
  const monthCtx = React.useContext(RangeMonthContext);
  const targetMonth = monthCtx?.month ?? cal?.visibleMonth ?? date.month;
  const isOutsideMonth = date.month !== targetMonth;
  const isToday = date.equals(today());
  const isUnavailable = Boolean(cal?.isDateUnavailable(date));
  const isDisabled = Boolean(cal?.isDateDisabled(date) || isUnavailable);
  const hl = rangeCtx?.highlightedRange;
  const isSelectionStart = Boolean(hl && date.equals(hl.start));
  const isSelectionEnd = Boolean(hl && date.equals(hl.end));
  const isSelected = Boolean(hl && date.compare(hl.start) >= 0 && date.compare(hl.end) <= 0);
  const isFocused = Boolean(cal?.focusedDate.equals(date));
  const isEndpoint = isSelectionStart || isSelectionEnd;

  const state: RangeCalendarCellRenderProps = {
    date,
    formattedDate: String(date.day),
    isSelected,
    isSelectionStart,
    isSelectionEnd,
    isFocused,
    isToday,
    isDisabled,
    isUnavailable,
    isOutsideMonth,
  };

  const handleKeyDown = (event: HostKeyEvent) => {
    if (!cal) return;
    const moves: Readonly<Record<string, number>> = {
      ArrowRight: 1,
      ArrowLeft: -1,
      ArrowDown: 7,
      ArrowUp: -7,
    };
    const delta = moves[event.key];
    if (delta !== undefined) {
      event.preventDefault();
      cal.focusDate(date.add({ days: delta }));
    } else if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      rangeCtx?.selectRangeDate(date);
    }
  };

  return (
    <Pressable
      role="gridcell"
      ariaSelected={isSelected}
      ariaLabel={date.toString()}
      tabIndex={isFocused ? 0 : -1}
      disabled={isDisabled}
      className={className}
      dataKind="range-calendar-cell"
      dataAttrs={{
        selected: isSelected ? 'true' : undefined,
        start: isSelectionStart ? 'true' : undefined,
        end: isSelectionEnd ? 'true' : undefined,
      }}
      onPointerEnter={() => {
        if (rangeCtx?.anchor) rangeCtx.setHovered(date);
      }}
      onActivate={() => rangeCtx?.selectRangeDate(date)}
      onKeyDown={handleKeyDown}
      style={composeStyles(
        {
          layout: {
            display: 'flex',
            direction: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            width: px(32),
            height: px(32),
            padding: insets(0),
          },
          material: new SolidMaterial(
            isEndpoint
              ? colorToken('accent')
              : isSelected
                ? mixColor(transparentColor, colorToken('accent'), 0.2)
                : transparentColor,
          ),
          corners: corners(
            retro
              ? retro.radii.control
              : isEndpoint
                ? theme.palette.radii.control
                : isSelected
                  ? 4
                  : theme.palette.radii.control,
          ),
          border:
            isToday && !isEndpoint
              ? {
                  width: retro?.kind === 'metro' ? 2 : 1,
                  style: 'solid',
                  color: colorToken('accent'),
                }
              : { width: 0, style: 'none', color: transparentColor },
          opacity: isDisabled ? 0.32 : isOutsideMonth ? 0.45 : 1,
          cursor: isDisabled ? 'default' : 'pointer',
        },
        style,
      )}
    >
      {typeof children === 'function'
        ? children(state)
        : (children ?? (
            <Text
              size={13}
              weight={isEndpoint || isToday ? 600 : 400}
              style={{
                typography: {
                  color: isEndpoint ? colorToken('accentForeground') : colorToken('textPrimary'),
                  tabularNums: true,
                },
              }}
            >
              {state.formattedDate}
            </Text>
          ))}
    </Pressable>
  );
}
