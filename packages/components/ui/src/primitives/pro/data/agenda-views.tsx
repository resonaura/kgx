/* SPDX-License-Identifier: Apache-2.0. */
import * as React from 'react';
import { colorToken, corners, insets, mixColor, pct, px, SolidMaterial } from '@kgx/ir';
import { Box, Grid, Pressable, Stack, Text } from '../../elements.js';
import {
  buildMonthCells,
  CalendarDate,
  getWeekdayLabels,
  today,
  type WeekdayName,
} from '../../date/model.js';

export type AgendaView = 'day' | '3day' | 'week' | 'month';

export interface AgendaEvent {
  readonly id: string;
  readonly title: string;
  readonly start: Date | string;
  readonly end: Date | string;
  readonly allDay?: boolean;
  readonly color?: string;
  readonly description?: string;
}

export interface AgendaCtx {
  readonly view: AgendaView;
  readonly setView: (v: AgendaView) => void;
  readonly currentDate: CalendarDate;
  readonly setDate: (d: CalendarDate) => void;
  readonly events: readonly AgendaEvent[];
  readonly selectedEventId?: string | null;
  readonly startHour: number;
  readonly endHour: number;
  readonly firstDayOfWeek: WeekdayName;
  readonly hourCycle: 12 | 24;
  readonly locale?: string;
  readonly navigate: (dir: -1 | 1) => void;
  readonly goToday: () => void;
  readonly selectEvent: (ev: AgendaEvent) => void;
  readonly createEventAt: (date: CalendarDate, hour?: number) => void;
  readonly moveEvent: (id: string, deltaMinutes: number) => void;
  readonly resizeEvent: (id: string, deltaMinutes: number) => void;
  readonly deleteEvent: (id: string) => void;
}

export const AgendaContext = React.createContext<AgendaCtx | null>(null);

export function useAgenda(): AgendaCtx | null {
  return React.useContext(AgendaContext);
}

export function toDate(v: Date | string): Date {
  return v instanceof Date ? v : new Date(v);
}

export function sameCalendarDay(d: Date, cal: CalendarDate): boolean {
  return d.getFullYear() === cal.year && d.getMonth() + 1 === cal.month && d.getDate() === cal.day;
}

function visibleDays(ag: AgendaCtx): readonly CalendarDate[] {
  const count = ag.view === 'day' ? 1 : ag.view === '3day' ? 3 : 7;
  const start =
    ag.view === 'week'
      ? ag.currentDate.subtract({
          days: new Date(
            Date.UTC(ag.currentDate.year, ag.currentDate.month - 1, ag.currentDate.day),
          ).getUTCDay(),
        })
      : ag.currentDate;
  return Array.from({ length: count }, (_, i) => start.add({ days: i }));
}

export function AgendaDayColumns(): React.ReactElement {
  const ag = React.useContext(AgendaContext);
  if (!ag) return <></>;
  const days = visibleDays(ag);
  const hours = Array.from(
    { length: Math.max(1, ag.endHour - ag.startHour) },
    (_, i) => ag.startHour + i,
  );

  return (
    <Stack gapPx={4}>
      <Grid columns={days.length + 1} gapPx={4}>
        <Box />
        {days.map((d) => (
          <Box
            key={d.toString()}
            style={{
              layout: {
                padding: insets(4),
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
              },
            }}
          >
            <Text
              size={12}
              weight={d.equals(today()) ? 700 : 600}
              tone={d.equals(today()) ? 'accent' : 'secondary'}
            >
              {d.month}/{d.day}
            </Text>
          </Box>
        ))}
      </Grid>
      {hours.map((hour) => (
        <Grid key={hour} columns={days.length + 1} gapPx={4}>
          <Box style={{ layout: { padding: insets(4, 6) } }}>
            <Text mono size={11} tone="muted">
              {ag.hourCycle === 24
                ? `${String(hour).padStart(2, '0')}:00`
                : `${hour % 12 || 12}${hour >= 12 ? 'p' : 'a'}`}
            </Text>
          </Box>
          {days.map((d) => {
            const slotEvents = ag.events.filter(
              (ev) =>
                !ev.allDay &&
                sameCalendarDay(toDate(ev.start), d) &&
                toDate(ev.start).getHours() === hour,
            );
            return (
              <Box
                key={`${d.toString()}-${hour}`}
                onPress={() => ag.createEventAt(d, hour)}
                style={{
                  layout: { minHeight: px(34), padding: insets(3) },
                  material: new SolidMaterial(colorToken('surfaceSecondary')),
                  corners: corners(6),
                  border: { width: 1, style: 'solid', color: colorToken('borderSubtle') },
                  cursor: 'pointer',
                }}
              >
                <Stack gapPx={3}>
                  {slotEvents.map((ev) => (
                    <AgendaEventCard key={ev.id} event={ev} />
                  ))}
                </Stack>
              </Box>
            );
          })}
        </Grid>
      ))}
    </Stack>
  );
}

export function AgendaEventCard({ event }: { readonly event: AgendaEvent }): React.ReactElement {
  const ag = React.useContext(AgendaContext);
  const selected = ag?.selectedEventId === event.id;
  return (
    <Box stopPropagation>
      <Pressable
        ariaSelected={selected}
        onActivate={() => ag?.selectEvent(event)}
        style={{
          layout: { width: pct(100), padding: insets(4, 6) },
          material: new SolidMaterial(
            selected
              ? colorToken('accent')
              : mixColor(colorToken('surface'), colorToken('accent'), 0.18),
          ),
          corners: corners(5),
          border: { width: 1, style: 'solid', color: colorToken('accent') },
          cursor: 'pointer',
        }}
      >
        <Text
          size={11.5}
          weight={600}
          style={{
            typography: {
              color: selected ? colorToken('accentForeground') : colorToken('textPrimary'),
              truncate: true,
            },
          }}
        >
          {event.title}
        </Text>
      </Pressable>
    </Box>
  );
}

export function AgendaMonthGrid(): React.ReactElement {
  const ag = React.useContext(AgendaContext);
  if (!ag) return <></>;
  const labels = getWeekdayLabels(ag.firstDayOfWeek, ag.locale);
  const cells = buildMonthCells(ag.currentDate.year, ag.currentDate.month, ag.firstDayOfWeek);
  return (
    <Stack gapPx={4}>
      <Grid columns={7} gapPx={4}>
        {labels.map((l, i) => (
          <Box
            key={i}
            style={{
              layout: {
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                padding: insets(4),
              },
            }}
          >
            <Text size={11.5} weight={600} tone="muted">
              {l}
            </Text>
          </Box>
        ))}
      </Grid>
      <Grid columns={7} gapPx={4}>
        {cells.map((d) => {
          const dayEvents = ag.events.filter((ev) => sameCalendarDay(toDate(ev.start), d));
          return (
            <AgendaMonthCell key={d.toString()} date={d}>
              {dayEvents.map((ev) => (
                <AgendaMonthEvent key={ev.id} event={ev} />
              ))}
            </AgendaMonthCell>
          );
        })}
      </Grid>
    </Stack>
  );
}

export function AgendaMonthCell({
  date,
  children,
}: {
  readonly date: CalendarDate;
  readonly maxEvents?: number;
  readonly children?: React.ReactNode;
}): React.ReactElement {
  const ag = React.useContext(AgendaContext);
  const outside = ag ? date.month !== ag.currentDate.month : false;
  return (
    <Box
      onPress={() => ag?.createEventAt(date)}
      style={{
        layout: {
          minHeight: px(64),
          padding: insets(4),
          display: 'flex',
          direction: 'column',
          gap: px(3),
        },
        material: new SolidMaterial(colorToken('surfaceSecondary')),
        corners: corners(6),
        border: {
          width: 1,
          style: 'solid',
          color: date.equals(today()) ? colorToken('accent') : colorToken('borderSubtle'),
        },
        opacity: outside ? 0.5 : 1,
        cursor: 'pointer',
      }}
    >
      <Text size={11.5} weight={600} tone={date.equals(today()) ? 'accent' : 'secondary'}>
        {date.day}
      </Text>
      {children}
    </Box>
  );
}

export function AgendaMonthEvent({ event }: { readonly event: AgendaEvent }): React.ReactElement {
  return <AgendaEventCard event={event} />;
}
