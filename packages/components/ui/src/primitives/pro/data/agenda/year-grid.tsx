/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */
import * as React from 'react';
import { colorToken, corners, insets, pct, px, SolidMaterial, type UiStyleSpec } from '@kgx/ir';
import { composeStyles } from '../../../../styles/sheet.js';
import { Box, Pressable, Text } from '../../../elements.js';
import { ScrollView } from '../../../media.js';
import { CalendarDate, type WeekdayName } from '../../../date/model.js';
import { isSameCalendarDay, startOfWeekDate, toCalendarDateOnly } from './date.js';
import { useAgendaContext, useAgendaNow, type NormalizedAgendaEvent } from './types.js';

const MONTHS = Array.from({ length: 12 }, (_, index) => index + 1);
const DAYS = Array.from({ length: 7 }, (_, index) => index);
/** What a month needs for days that can be read and pressed. */
const MONTH_WIDTH = 176;
const DAY_HEIGHT = 24;

const WEEK: UiStyleSpec = { layout: { display: 'flex', direction: 'row', width: pct(100) } };
// Seven sevenths of a width can be more than it, so the days share what there is.
const CELL: UiStyleSpec = {
  layout: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    flexGrow: 1,
    width: px(0),
    height: px(DAY_HEIGHT),
  },
};

/** On which days there is something, each with the number of its events. */
export function busyDays(
  events: readonly Pick<NormalizedAgendaEvent, 'start' | 'end'>[],
  year: number,
): Map<string, number> {
  const busy = new Map<string, number>();
  const first = new CalendarDate(year, 1, 1);
  const last = new CalendarDate(year, 12, 31);
  for (const event of events) {
    const until = toCalendarDateOnly(event.end);
    let day = toCalendarDateOnly(event.start);
    if (day.compare(last) > 0 || until.compare(first) < 0) continue;
    if (day.compare(first) < 0) day = first;
    // An event that ends as a day begins is none of that day.
    const ends = event.end.hour === 0 && event.end.minute === 0 && until.compare(day) > 0;
    const stop = ends ? until.subtract({ days: 1 }) : until;
    for (; day.compare(stop) <= 0 && day.compare(last) <= 0; day = day.add({ days: 1 })) {
      busy.set(day.toString(), (busy.get(day.toString()) ?? 0) + 1);
    }
  }
  return busy;
}

const loadOf = (count: number): number => (count === 0 ? 0 : Math.min(0.42, 0.12 + count * 0.075));

const GlanceDay = React.memo(function GlanceDay({
  day,
  count,
  isToday,
  isChosen,
  onOpen,
}: {
  readonly day: CalendarDate;
  readonly count: number;
  readonly isToday: boolean;
  readonly isChosen: boolean;
  readonly onOpen: (day: CalendarDate) => void;
}): React.ReactElement {
  const ground = isToday ? colorToken('critical') : colorToken('accent', loadOf(count));
  return (
    <Pressable
      ariaLabel={day.toString()}
      ariaSelected={isChosen}
      onActivate={() => onOpen(day)}
      style={{
        layout: {
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          flexGrow: 1,
          width: px(0),
          height: px(DAY_HEIGHT),
        },
        ...(isToday || count > 0 ? { material: new SolidMaterial(ground) } : {}),
        corners: corners(7),
        ...(isChosen && !isToday
          ? { border: { width: 1, style: 'solid' as const, color: colorToken('accent') } }
          : {}),
        states: {
          hover: {
            material: new SolidMaterial(isToday ? ground : colorToken('surfaceHover')),
          },
        },
      }}
    >
      <Text
        size={11}
        weight={isToday ? 700 : 500}
        style={{
          typography: {
            tabularNums: true,
            color: isToday ? colorToken('criticalForeground') : colorToken('textPrimary'),
          },
        }}
      >
        {day.day}
      </Text>
    </Pressable>
  );
});

export interface AgendaMonthGlanceProps {
  readonly year: number;
  readonly month: number;
  readonly locale?: string | undefined;
  readonly firstDayOfWeek?: WeekdayName | undefined;
  /** How many events there are on a day, by its date as `2026-12-30`. */
  readonly busy: ReadonlyMap<string, number>;
  readonly today?: CalendarDate | null;
  readonly chosen?: CalendarDate | null;
  readonly onOpenDay: (day: CalendarDate) => void;
  /** Without it the month has no name above its days. */
  readonly onOpenMonth?: (day: CalendarDate) => void;
}

/** A small month. The more there is on a day, the stronger its colour. */
export const AgendaMonthGlance = React.memo(function AgendaMonthGlance({
  year,
  month,
  locale,
  firstDayOfWeek,
  busy,
  today = null,
  chosen = null,
  onOpenDay,
  onOpenMonth,
}: AgendaMonthGlanceProps): React.ReactElement {
  const { names, weeks } = React.useMemo(() => {
    const first = new CalendarDate(year, month, 1);
    const start = startOfWeekDate(first, locale, firstDayOfWeek);
    const lead = DAYS.filter((at) => start.add({ days: at }).compare(first) < 0).length;
    const weekday = new Intl.DateTimeFormat(locale, { weekday: 'narrow', timeZone: 'UTC' });
    const title = new Intl.DateTimeFormat(locale, { month: 'long', timeZone: 'UTC' }).format(
      first.toDate('UTC'),
    );
    const count = Math.round(
      (Date.UTC(year, month, 1) - Date.UTC(year, month - 1, 1)) / 86_400_000,
    );
    return {
      names: {
        title: title.slice(0, 1).toLocaleUpperCase(locale) + title.slice(1),
        days: DAYS.map((at) => weekday.format(start.add({ days: at }).toDate('UTC'))),
      },
      weeks: Array.from({ length: Math.ceil((lead + count) / 7) }, (_, row) =>
        DAYS.map((at) => {
          const day = row * 7 + at - lead;
          return day >= 0 && day < count ? first.add({ days: day }) : null;
        }),
      ),
    };
  }, [firstDayOfWeek, locale, month, year]);
  const isIn = (day: CalendarDate | null): boolean => day?.year === year && day.month === month;
  const now = isIn(today);
  return (
    <Box
      role="group"
      ariaLabel={names.title}
      dataAttrs={{ slot: 'agenda-month-glance' }}
      style={{ layout: { width: pct(100) } }}
    >
      {onOpenMonth && (
        <Pressable
          ariaLabel={names.title}
          onActivate={() => onOpenMonth(new CalendarDate(year, month, 1))}
          style={{
            layout: { alignSelf: 'start', padding: insets(3, 6) },
            corners: corners(7),
            states: { hover: { material: new SolidMaterial(colorToken('surfaceHover')) } },
          }}
        >
          <Text
            size={14}
            weight={600}
            tone={now ? undefined : 'primary'}
            style={now ? { typography: { color: colorToken('critical') } } : {}}
          >
            {names.title}
          </Text>
        </Pressable>
      )}
      <Box style={WEEK}>
        {names.days.map((name, at) => (
          <Box key={DAYS[at]} style={CELL}>
            <Text size={10} weight={600} tone="muted">
              {name}
            </Text>
          </Box>
        ))}
      </Box>
      {weeks.map((week, row) => (
        <Box key={week.find(Boolean)?.day ?? row} style={WEEK}>
          {week.map((day, at) =>
            day ? (
              <GlanceDay
                key={DAYS[at]}
                day={day}
                count={busy.get(day.toString()) ?? 0}
                isToday={today !== null && isSameCalendarDay(day, today)}
                isChosen={chosen !== null && isSameCalendarDay(day, chosen)}
                onOpen={onOpenDay}
              />
            ) : (
              <Box key={DAYS[at]} style={CELL} />
            ),
          )}
        </Box>
      ))}
    </Box>
  );
});

/** The months of a year. The more there is on a day, the stronger its colour. */
export function AgendaYearGrid({ style }: { readonly style?: UiStyleSpec }): React.ReactElement {
  const ag = useAgendaContext();
  const now = useAgendaNow();
  const [width, setWidth] = React.useState(0);
  const year = ag?.date.year ?? now?.today.year ?? 1970;
  const events = ag?.events;
  const busy = React.useMemo(() => busyDays(events ?? [], year), [events, year]);
  const { setDate, setView } = ag ?? {};
  const open = React.useCallback(
    (day: CalendarDate, view: 'day' | 'month') => {
      setDate?.(day);
      setView?.(view);
    },
    [setDate, setView],
  );
  const openDay = React.useCallback((day: CalendarDate) => open(day, 'day'), [open]);
  const openMonth = React.useCallback((day: CalendarDate) => open(day, 'month'), [open]);
  // Only the month that has it is drawn again when the day changes.
  const within = (day: CalendarDate | undefined, month: number): CalendarDate | null =>
    day?.year === year && day.month === month ? day : null;
  // Only numbers that make whole rows of twelve.
  const columns = [4, 3, 2].find((count) => width >= count * MONTH_WIDTH) ?? (width > 0 ? 1 : 4);
  return (
    <ScrollView
      orientation="vertical"
      style={composeStyles({ layout: { width: pct(100), flexGrow: 1, minHeight: px(0) } }, style)}
    >
      <Box
        dataAttrs={{ slot: 'agenda-year-grid' }}
        onLayout={(size) => setWidth(size.width)}
        style={{
          layout: {
            width: pct(100),
            padding: insets(8, 6, 20, 6),
          },
        }}
      >
        {MONTHS.filter((month) => (month - 1) % columns === 0).map((first) => (
          <Box
            key={first}
            style={{ layout: { display: 'flex', direction: 'row', width: pct(100) } }}
          >
            {MONTHS.slice(first - 1, first - 1 + columns).map((month) => (
              <Box
                key={month}
                style={{ layout: { flexGrow: 1, width: px(0), padding: insets(10, 10) } }}
              >
                <AgendaMonthGlance
                  year={year}
                  month={month}
                  locale={ag?.locale}
                  firstDayOfWeek={ag?.firstDayOfWeek}
                  busy={busy}
                  today={within(now?.today, month)}
                  chosen={within(ag?.date, month)}
                  onOpenDay={openDay}
                  onOpenMonth={openMonth}
                />
              </Box>
            ))}
          </Box>
        ))}
      </Box>
    </ScrollView>
  );
}
