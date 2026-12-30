/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { colorToken, corners, insets, pct, px, SolidMaterial } from '@kgx/ir';
import { Box, Row, Stack, Text } from '@kgx/ui';
import {
  formatSystemTime,
  formatSystemDate,
  systemLocale,
  useSystemTimeLocale,
  useSystemNow,
} from '../../locale/system.js';
import { weekdaysFor, buildMonthWeeks } from '../../locale/month.js';
import { TIME_LOCALE, type TimeLocale } from '../../locale/state.js';
import { wallDate } from '../../locale/zones.js';
import { linkTo } from '../../programs/links.js';
import { allOccurrences } from '../../programs/calendar/library/occur.js';
import type { Color } from '../../programs/calendar/library/types.js';
import { nameOf, type CalendarSession } from '../../programs/calendar/session.js';
import { DAY, wallAt } from '../../programs/calendar/time/zone.js';
import type { WidgetConfig, WidgetProvider, WidgetRenderContext } from '../sdk/types.js';
import { WidgetLink } from '../view/controls.js';
import { useLocalize, useTranslation } from '../../locale/i18n.js';
import { SAMPLE_EVENTS } from './samples.js';

export interface CalendarWidgetConfig extends WidgetConfig {
  readonly calendarId: string;
  readonly showAllDay: boolean;
}

export interface UpcomingEventItem {
  readonly key: string;
  readonly title: string;
  readonly timeLabel: string;
  readonly color: Color;
  readonly deepLink: string;
}

interface CalendarWidgetData {
  readonly weekday: string;
  readonly dayNumber: number;
  readonly monthLabel: string;
  readonly year: number;
  readonly monthIndex: number;
  readonly events: readonly UpcomingEventItem[];
}

function buildCalendarData(
  session: CalendarSession | undefined,
  config: CalendarWidgetConfig,
  nowMs: number,
  system: TimeLocale = TIME_LOCALE,
  demo = true,
): CalendarWidgetData {
  const instant = new Date(nowMs);
  const nowDate = wallDate(instant, system.timeZone);
  const weekday = formatSystemDate(system, instant, { weekday: 'long' }).toLocaleUpperCase(
    systemLocale(system),
  );
  const dayNumber = nowDate.getUTCDate();
  const monthLabel = formatSystemDate({ ...system, calendar: 'gregory' }, instant, {
    month: 'long',
  }).toLocaleUpperCase(systemLocale(system));
  const year = nowDate.getUTCFullYear(),
    monthIndex = nowDate.getUTCMonth();
  const formatWallTime = (ms: number) => formatSystemTime(system, new Date(ms), { zone: 'UTC' });
  if (!session) {
    return {
      weekday,
      dayNumber,
      monthLabel,
      year,
      monthIndex,
      events: demo ? SAMPLE_EVENTS : [],
    };
  }

  const lib = session.store.state();
  const listById = new Map(lib.lists.map((l) => [l.id, l]));
  const wallNow = wallAt(nowMs, system.timeZone);
  const upcoming = allOccurrences(
    lib.events,
    wallNow - 3_600_000,
    wallNow + 7 * DAY,
    system.timeZone,
  )
    .filter((occ) => {
      if (occ.end < wallNow) return false;
      if (
        config.calendarId &&
        config.calendarId !== 'all' &&
        occ.event.calendar !== config.calendarId
      ) {
        return false;
      }
      if (!config.showAllDay && occ.what.allDay) return false;
      return true;
    })
    .slice(0, 4);

  const events: UpcomingEventItem[] = upcoming.map((occ) => {
    const cal = listById.get(occ.event.calendar);
    const timeLabel = occ.what.allDay
      ? 'All-day'
      : `${formatWallTime(occ.start)} – ${formatWallTime(occ.end)}`;
    return {
      key: `${occ.event.id}:${occ.at}`,
      title: occ.what.title,
      timeLabel,
      color: cal?.color ?? 'hueBlue',
      deepLink: linkTo('event', `${occ.start}\n${nameOf(occ)}`),
    };
  });

  return { weekday, dayNumber, monthLabel, year, monthIndex, events };
}

function EventPill({
  event,
  context,
  mono,
  compact = false,
}: {
  readonly event: UpcomingEventItem;
  readonly context: WidgetRenderContext<CalendarWidgetData, CalendarWidgetConfig>;
  readonly session?: CalendarSession;
  readonly mono: boolean;
  readonly compact?: boolean;
}): React.ReactElement {
  const t = useTranslation();
  const localize = useLocalize();
  const title = event.title || t('Untitled Event');
  return (
    <WidgetLink
      context={context}
      uri={event.deepLink || undefined}
      label={t('Open event {name}', { name: title })}
      style={{
        layout: {
          width: pct(100),
          display: 'flex',
          direction: 'row',
          alignItems: 'center',
          gap: px(7),
          padding: compact ? insets(4, 6) : insets(5, 7),
        },
        corners: corners(7, 'superellipse', 1.4),
        material: new SolidMaterial(
          mono ? colorToken('textPrimary', 0.08) : colorToken(event.color, 0.14),
        ),
      }}
    >
      <Box
        style={{
          layout: { width: px(3), height: px(compact ? 22 : 24), flexShrink: 0 },
          corners: corners(2, 'round'),
          material: new SolidMaterial(mono ? colorToken('textSecondary') : colorToken(event.color)),
        }}
      />
      <Stack gapPx={0} style={{ layout: { flexGrow: 1, minWidth: px(0) } }}>
        <Text
          size={11.5}
          weight={600}
          tone="primary"
          style={{ typography: { truncate: true, lineHeight: 1.2 } }}
        >
          {title}
        </Text>
        <Text
          size={10}
          tone="secondary"
          style={{ typography: { tabularNums: true, truncate: true, lineHeight: 1.2 } }}
        >
          {localize(event.timeLabel)}
        </Text>
      </Stack>
    </WidgetLink>
  );
}

function MiniMonthGrid({
  year,
  monthIndex,
  today,
  monthLabel,
  mono,
}: {
  readonly year: number;
  readonly monthIndex: number;
  readonly today: number;
  readonly monthLabel: string;
  readonly mono: boolean;
}): React.ReactElement {
  const system = useSystemTimeLocale();
  const first = system.firstDayOfWeek % 7;
  const weeks = React.useMemo(
    () => buildMonthWeeks(year, monthIndex, first),
    [year, monthIndex, first],
  );
  const weekdays = React.useMemo(() => weekdaysFor(system, first), [first, system]);
  const calendarRed = mono ? colorToken('textPrimary') : colorToken('hueRed');
  const compactRows = weeks.length >= 6;
  const cellH = compactRows ? 16 : 19;

  return (
    <Stack gapPx={3} align="stretch" style={{ layout: { width: pct(100), height: pct(100) } }}>
      <Text
        size={10.5}
        weight={700}
        style={{ typography: { color: calendarRed, letterSpacing: 0.4 } }}
      >
        {monthLabel}
      </Text>

      <Row justify="between" align="center" style={{ layout: { width: pct(100) } }}>
        {weekdays.map((letter, idx) => (
          <Box
            key={idx}
            style={{
              layout: {
                flexGrow: 1,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
              },
            }}
          >
            <Text size={9} weight={700} tone="muted">
              {letter}
            </Text>
          </Box>
        ))}
      </Row>

      <Stack
        gapPx={1}
        align="stretch"
        style={{ layout: { flexGrow: 1, justifyContent: 'between' } }}
      >
        {weeks.map((week, wIdx) => (
          <Row key={wIdx} justify="between" align="center" style={{ layout: { width: pct(100) } }}>
            {week.map((day, dIdx) => {
              const isToday = day === today;
              const isWeekend = [0, 6].includes((dIdx + first) % 7);
              return (
                <Box
                  key={dIdx}
                  style={{
                    layout: {
                      flexGrow: 1,
                      height: px(cellH),
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                    },
                  }}
                >
                  {day !== null && (
                    <Box
                      style={{
                        layout: {
                          width: px(16),
                          height: px(16),
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                        },
                        ...(isToday
                          ? {
                              corners: corners(8, 'round'),
                              material: new SolidMaterial(calendarRed),
                            }
                          : {}),
                      }}
                    >
                      <Text
                        size={9.5}
                        weight={isToday ? 700 : 500}
                        tone={isToday ? undefined : isWeekend ? 'muted' : 'primary'}
                        style={{
                          typography: {
                            tabularNums: true,
                            ...(isToday
                              ? {
                                  color: mono
                                    ? colorToken('surface')
                                    : colorToken('infoForeground'),
                                }
                              : {}),
                          },
                        }}
                      >
                        {String(day)}
                      </Text>
                    </Box>
                  )}
                </Box>
              );
            })}
          </Row>
        ))}
      </Stack>
    </Stack>
  );
}

function CalendarWidgetView({
  context,
  session,
}: {
  readonly context: WidgetRenderContext<CalendarWidgetData, CalendarWidgetConfig>;
  readonly session?: CalendarSession;
}): React.ReactElement {
  const t = useTranslation();
  const { family, config } = context;
  const system = useSystemTimeLocale();
  const now = useSystemNow().getTime();
  const data = React.useMemo(
    () => buildCalendarData(session, config, now, system),
    [session, config, now, system, context.data],
  );
  const mono = context.renderingMode === 'monochrome';
  const calendarRed = mono ? colorToken('textSecondary') : colorToken('hueRed');

  if (family === 'small') {
    const shown = data.events.slice(0, 2);
    return (
      <Stack
        gapPx={6}
        justify="between"
        align="stretch"
        style={{ layout: { width: pct(100), height: pct(100) } }}
      >
        <WidgetLink
          context={context}
          label={t('Open Calendar ({month} {day})', {
            month: data.monthLabel,
            day: data.dayNumber,
          })}
        >
          <Text
            size={10.5}
            weight={700}
            style={{ typography: { color: calendarRed, letterSpacing: 0.4 } }}
          >
            {data.weekday}
          </Text>
          <Text
            size={30}
            weight={400}
            tone="primary"
            style={{ typography: { lineHeight: 1.0, tabularNums: true } }}
          >
            {String(data.dayNumber)}
          </Text>
        </WidgetLink>

        {shown.length > 0 ? (
          <Stack gapPx={5} align="stretch" style={{ layout: { width: pct(100) } }}>
            {shown.map((evt) => (
              <EventPill key={evt.key} event={evt} context={context} mono={mono} compact />
            ))}
          </Stack>
        ) : (
          <Box
            style={{
              layout: {
                flexGrow: 1,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'start',
              },
            }}
          >
            <Text size={11.5} tone="muted">
              {t('No more events today')}
            </Text>
          </Box>
        )}
      </Stack>
    );
  }

  return (
    <Row gapPx={12} align="stretch" style={{ layout: { width: pct(100), height: pct(100) } }}>
      <WidgetLink
        context={context}
        label={t('Open Calendar ({month} {day})', { month: data.monthLabel, day: data.dayNumber })}
        style={{ layout: { width: px(152), height: pct(100), flexShrink: 0 } }}
      >
        <MiniMonthGrid
          year={data.year}
          monthIndex={data.monthIndex}
          today={data.dayNumber}
          monthLabel={data.monthLabel}
          mono={mono}
        />
      </WidgetLink>

      <Box
        ariaHidden
        style={{
          layout: { width: px(1), height: pct(100), flexShrink: 0 },
          material: new SolidMaterial(colorToken('borderSubtle')),
        }}
      />

      <Stack
        gapPx={5}
        align="stretch"
        style={{ layout: { flexGrow: 1, minWidth: px(0), height: pct(100) } }}
      >
        <Text size={10} weight={700} tone="muted" style={{ typography: { letterSpacing: 0.5 } }}>
          {t('UP NEXT')}
        </Text>
        {data.events.length === 0 ? (
          <Box
            style={{
              layout: {
                flexGrow: 1,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
              },
            }}
          >
            <Text size={12} tone="muted">
              {t('No upcoming events')}
            </Text>
          </Box>
        ) : (
          <Stack gapPx={5} align="stretch" style={{ layout: { flexGrow: 1 } }}>
            {data.events.slice(0, 3).map((evt) => (
              <EventPill key={evt.key} event={evt} context={context} mono={mono} />
            ))}
          </Stack>
        )}
      </Stack>
    </Row>
  );
}

/** Reference built-in Calendar widget with mini month grid and upcoming event list. */
export function createCalendarWidgetProvider(
  session?: CalendarSession,
  options?: { readonly demo?: boolean },
): WidgetProvider<CalendarWidgetData, CalendarWidgetConfig> {
  const demo = options?.demo !== false;
  return {
    manifest: {
      id: 'com.kazumigx.yuzuos.calendar.upcoming',
      appId: 'calendar',
      appName: 'Calendar',
      displayName: 'Up Next',
      description: 'Mini month calendar with upcoming events and direct event deep links.',
      supportedFamilies: ['small', 'medium'],
      refreshPolicy: { intervalSeconds: 300, pushEnabled: true, throttleWhenHidden: true },
      configurationSchema: {
        fields: [
          {
            key: 'calendarId',
            label: 'Calendar',
            type: 'dynamicOptions',
            defaultValue: 'all',
            queryKey: 'calendars',
            emptyLabel: 'All Calendars',
          },
          {
            key: 'showAllDay',
            label: 'Show All-Day Events',
            type: 'boolean',
            defaultValue: true,
          },
        ],
      },
    },
    placeholder: (_family, config) =>
      buildCalendarData(session, config, Date.now(), TIME_LOCALE, demo),
    getTimeline: ({ config, now }) => ({
      entries: [{ date: now, data: buildCalendarData(session, config, now, TIME_LOCALE, demo) }],
      policy: 'after',
      reloadAfter: now + 300_000,
    }),
    subscribe: session ? (onInvalidate) => session.store.subscribe(onInvalidate) : undefined,
    loadOptions: async (queryKey) => {
      if (queryKey !== 'calendars' || !session) {
        return [{ value: 'all', label: 'All Calendars' }];
      }
      const lists = session.store.state().lists.filter((l) => !l.hidden);
      return [
        { value: 'all', label: 'All Calendars' },
        ...lists.map((l) => ({ value: l.id, label: l.name })),
      ];
    },
    render: (context) => <CalendarWidgetView session={session} context={context} />,
  };
}
