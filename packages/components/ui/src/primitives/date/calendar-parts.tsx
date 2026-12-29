/* SPDX-License-Identifier: Apache-2.0. */
import * as React from 'react';
import {
  colorToken,
  corners,
  insets,
  px,
  SolidMaterial,
  transparentColor,
  type UiStyleSpec,
} from '@kgx/ir';
import type { HostKeyEvent } from '@kgx/host';
import { readingKey, useRtl } from '../../adaptive/direction.js';
import { composeStyles } from '../../styles/sheet.js';
import { useKgxUi } from '../context.js';
import { useRetroLook } from '../../tokens/retro.js';
import { Box, Grid, Pressable, Row, Stack, Text } from '../elements.js';
import { KgxIcon } from '../icons/lucide.js';
import {
  CalendarContext,
  GridMonthContext,
  type CalendarCellRenderProps,
} from './calendar-context.js';
import {
  buildMonthCells,
  CalendarDate,
  formatMonthHeading,
  getWeekdayLabels,
  today,
} from './model.js';
import { useSay } from '../provider/language.js';

export function CalendarHeader({
  className,
  style,
  children,
}: {
  readonly className?: string;
  readonly style?: UiStyleSpec;
  readonly children?: React.ReactNode;
}): React.ReactElement {
  const retro = useRetroLook();
  return (
    <Row
      justify="between"
      align="center"
      gapPx={8}
      className={className}
      dataKind="calendar-header"
      style={composeStyles(
        retro
          ? {
              layout: {
                padding: insets(retro.kind === 'classic' ? 3 : 5, 6),
                minHeight: px(retro.kind === 'classic' ? 24 : 30),
              },
              ...retro.headerBar,
              typography: { color: retro.headerTextColor },
            }
          : undefined,
        style,
      )}
    >
      {children}
    </Row>
  );
}

export function CalendarHeading({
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
  const retro = useRetroLook();
  const d = cal
    ? new CalendarDate(cal.visibleYear, cal.visibleMonth, 1).add({ months: offsetMonths })
    : today();
  return (
    <Text
      size={
        retro?.kind === 'metro' || retro?.kind === 'acryl'
          ? 16
          : retro?.kind === 'classic'
            ? 11.5
            : 14
      }
      weight={retro?.kind === 'metro' || retro?.kind === 'acryl' ? 400 : 600}
      className={className}
      style={composeStyles(
        retro
          ? {
              typography: {
                color: retro.headerTextColor,
                ...(retro.kind === 'metro' || retro.kind === 'acryl' || retro.kind === 'fluent'
                  ? { fontFamily: 'display' }
                  : {}),
              },
            }
          : undefined,
        style,
      )}
    >
      {children ?? formatMonthHeading(d.year, d.month, cal?.locale, cal?.calendarSystem)}
    </Text>
  );
}

export function CalendarNavButton({
  slot = 'previous',
  'aria-label': ariaLabel,
  className,
  style,
  children,
}: {
  readonly slot?: 'previous' | 'next';
  readonly 'aria-label'?: string;
  readonly className?: string;
  readonly style?: UiStyleSpec;
  readonly children?: React.ReactNode;
}): React.ReactElement {
  const t = useSay();
  const cal = React.useContext(CalendarContext);
  const retro = useRetroLook();
  const dir = slot === 'next' ? 1 : -1;
  return (
    <Pressable
      ariaLabel={ariaLabel ?? (slot === 'next' ? t('Next month') : t('Previous month'))}
      disabled={cal?.isDisabled}
      className={className}
      dataKind={`calendar-nav-${slot}`}
      onActivate={() => cal?.navigateMonth(dir)}
      style={composeStyles(
        retro
          ? {
              layout: {
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                width: px(retro.kind === 'classic' ? 20 : 24),
                height: px(retro.kind === 'classic' ? 18 : 22),
              },
              ...(retro.kind === 'classic'
                ? {
                    material: new SolidMaterial(colorToken('surface')),
                    corners: corners(0),
                    shadows: retro.raised.slice(0, 2),
                    typography: { color: colorToken('textPrimary') },
                    states: { pressed: { shadows: retro.sunken.slice(0, 2) } },
                  }
                : {
                    material: new SolidMaterial(transparentColor),
                    corners: corners(retro.radii.control),
                    border: { width: 0, style: 'none', color: transparentColor },
                    typography: { color: retro.headerTextColor },
                    states: {
                      hover: { material: new SolidMaterial(colorToken('selectionHighlight')) },
                    },
                  }),
              cursor: cal?.isDisabled ? 'default' : 'pointer',
            }
          : {
              layout: {
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                width: px(28),
                height: px(28),
              },
              material: new SolidMaterial(transparentColor),
              corners: corners(999, 'round'),
              border: { width: 0, style: 'none', color: transparentColor },
              typography: { color: colorToken('textPrimary') },
              cursor: cal?.isDisabled ? 'default' : 'pointer',
              states: { hover: { material: new SolidMaterial(colorToken('surfaceHover')) } },
            },
        style,
      )}
    >
      {children ?? (
        <KgxIcon
          name={slot === 'next' ? 'chevron-right' : 'chevron-left'}
          size={14}
          strokeWidth={1.8}
          color={
            retro?.kind === 'classic'
              ? colorToken('textPrimary')
              : retro
                ? retro.headerTextColor
                : undefined
          }
        />
      )}
    </Pressable>
  );
}

export function CalendarGrid({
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
    <GridMonthContext.Provider value={{ year: d.year, month: d.month }}>
      <Stack role="grid" gapPx={4} className={className} dataKind="calendar-grid" style={style}>
        {children}
      </Stack>
    </GridMonthContext.Provider>
  );
}

export function CalendarGridHeader({
  className,
  style,
  children,
}: {
  readonly className?: string;
  readonly style?: UiStyleSpec;
  readonly children?: React.ReactNode | ((day: string) => React.ReactNode);
}): React.ReactElement {
  const cal = React.useContext(CalendarContext);
  const weekdays = React.useMemo(
    () => getWeekdayLabels(cal?.firstDayOfWeek, cal?.locale),
    [cal?.firstDayOfWeek, cal?.locale],
  );
  return (
    <Grid columns={7} gapPx={2} className={className} dataKind="calendar-grid-header" style={style}>
      {typeof children === 'function'
        ? weekdays.map((day, i) => <React.Fragment key={i}>{children(day)}</React.Fragment>)
        : (children ??
          weekdays.map((day, i) => <CalendarHeaderCell key={i}>{day}</CalendarHeaderCell>))}
    </Grid>
  );
}

export function CalendarHeaderCell({
  className,
  style,
  children,
}: {
  readonly className?: string;
  readonly style?: UiStyleSpec;
  readonly children?: React.ReactNode;
}): React.ReactElement {
  return (
    <Box
      role="columnheader"
      className={className}
      style={composeStyles(
        {
          layout: {
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            height: px(26),
          },
        },
        style,
      )}
    >
      <Text size={11.5} weight={600} tone="muted">
        {children}
      </Text>
    </Box>
  );
}

export function CalendarGridBody({
  className,
  style,
  children,
}: {
  readonly className?: string;
  readonly style?: UiStyleSpec;
  readonly children?: React.ReactNode | ((date: CalendarDate) => React.ReactNode);
}): React.ReactElement {
  const cal = React.useContext(CalendarContext);
  const monthCtx = React.useContext(GridMonthContext);
  const year = monthCtx?.year ?? cal?.visibleYear ?? today().year;
  const month = monthCtx?.month ?? cal?.visibleMonth ?? today().month;
  const cells = React.useMemo(
    () => buildMonthCells(year, month, cal?.firstDayOfWeek, cal?.weeksInMonth),
    [cal?.firstDayOfWeek, cal?.weeksInMonth, month, year],
  );
  return (
    <Grid columns={7} gapPx={2} className={className} dataKind="calendar-grid-body" style={style}>
      {typeof children === 'function'
        ? cells.map((date) => (
            <React.Fragment key={date.toString()}>{children(date)}</React.Fragment>
          ))
        : (children ?? cells.map((date) => <CalendarCell key={date.toString()} date={date} />))}
    </Grid>
  );
}

export function CalendarCell({
  date,
  className,
  style,
  children,
}: {
  readonly date: CalendarDate;
  readonly className?: string;
  readonly style?: UiStyleSpec;
  readonly children?: React.ReactNode | ((state: CalendarCellRenderProps) => React.ReactNode);
}): React.ReactElement {
  const { theme } = useKgxUi();
  const retro = useRetroLook();
  const cal = React.useContext(CalendarContext);
  const monthCtx = React.useContext(GridMonthContext);
  const rtl = useRtl();
  const targetMonth = monthCtx?.month ?? cal?.visibleMonth ?? date.month;
  const isOutsideMonth = date.month !== targetMonth;
  const isToday = date.equals(today());
  const isSelected = Boolean(cal?.isDateSelected(date));
  const isFocused = Boolean(cal?.focusedDate.equals(date));
  const isUnavailable = Boolean(cal?.isDateUnavailable(date));
  const isDisabled = Boolean(cal?.isDateDisabled(date) || isUnavailable);
  const state: CalendarCellRenderProps = {
    date,
    formattedDate: String(date.day),
    isSelected,
    isFocused,
    isToday,
    isDisabled,
    isUnavailable,
    isOutsideMonth,
  };

  const handleKeyDown = (event: HostKeyEvent) => {
    if (!cal) return;
    const key = readingKey(event.key, rtl);
    if (key === 'ArrowRight') {
      event.preventDefault();
      cal.focusDate(date.add({ days: 1 }));
    } else if (key === 'ArrowLeft') {
      event.preventDefault();
      cal.focusDate(date.subtract({ days: 1 }));
    } else if (event.key === 'ArrowDown') {
      event.preventDefault();
      cal.focusDate(date.add({ days: 7 }));
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      cal.focusDate(date.subtract({ days: 7 }));
    } else if (event.key === 'PageDown') {
      event.preventDefault();
      cal.focusDate(date.add({ months: 1 }));
    } else if (event.key === 'PageUp') {
      event.preventDefault();
      cal.focusDate(date.subtract({ months: 1 }));
    } else if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      cal.selectDate(date);
    }
  };

  const cellInk = retro
    ? (retro.calendarSelectionInk ?? retro.selectionInk)(isSelected)
    : isSelected
      ? colorToken('accentForeground')
      : colorToken('textPrimary');
  const cellSelectedStyle = retro
    ? (retro.calendarSelection ?? retro.selectionStyle)(isSelected)
    : {
        material: new SolidMaterial(isSelected ? colorToken('accent') : transparentColor),
        corners: corners(theme.palette.radii.control),
      };
  return (
    <Pressable
      role="gridcell"
      ariaSelected={isSelected}
      ariaLabel={date.toString()}
      tabIndex={isFocused ? 0 : -1}
      disabled={isDisabled}
      className={className}
      dataKind="calendar-cell"
      onActivate={() => cal?.selectDate(date)}
      onKeyDown={handleKeyDown}
      style={composeStyles(
        {
          layout: {
            display: 'flex',
            direction: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            width: px(32),
            height: px(retro?.kind === 'classic' ? 24 : 32),
            padding: insets(0),
          },
          ...cellSelectedStyle,
          border:
            isToday && !isSelected
              ? {
                  width: retro?.kind === 'metro' || retro?.kind === 'acryl' ? 2 : 1,
                  style: 'solid',
                  color: colorToken('accent'),
                }
              : retro?.kind === 'aero' && isSelected
                ? cellSelectedStyle.border
                : { width: 0, style: 'none', color: transparentColor },
          opacity: isDisabled ? 0.32 : isOutsideMonth ? 0.45 : 1,
          cursor: isDisabled ? 'default' : 'pointer',
          states: isDisabled
            ? undefined
            : {
                hover: {
                  material: new SolidMaterial(
                    isSelected ? colorToken('accentHover') : colorToken('surfaceHover'),
                  ),
                },
              },
        },
        style,
      )}
    >
      {typeof children === 'function'
        ? children(state)
        : (children ?? (
            <Text
              size={retro?.kind === 'classic' ? 11.5 : 13}
              weight={isSelected || isToday ? 600 : 400}
              style={{
                typography: {
                  color: cellInk,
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

export function CalendarCellIndicator({
  className,
  style,
}: {
  readonly className?: string;
  readonly style?: UiStyleSpec;
}): React.ReactElement {
  return (
    <Box
      ariaHidden
      className={className}
      dataKind="calendar-cell-indicator"
      style={composeStyles(
        {
          layout: { width: px(4), height: px(4) },
          material: new SolidMaterial(colorToken('accent')),
          corners: corners(999, 'round'),
        },
        style,
      )}
    />
  );
}
