/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { colorToken, corners, insets, pct } from '@kgx/ir';
import { Agenda, Box, CalendarDateTime, today, type AgendaEvent } from '@kgx/ui';
import type { Value } from '../core/value.js';

const at = (days: number, hour: number, minute = 0): CalendarDateTime => {
  const day = today().add({ days });
  return new CalendarDateTime(day.year, day.month, day.day, hour, minute);
};

/** What a new person finds, around the day of today. */
export function firstEvents(): readonly AgendaEvent[] {
  return [
    {
      id: 'tea',
      title: 'Tea with Mira',
      start: at(0, 10),
      end: at(0, 11),
      color: colorToken('hueGreen'),
    },
    {
      id: 'review',
      title: 'Review',
      start: at(0, 14),
      end: at(0, 15, 30),
      color: colorToken('hueBlue'),
    },
    {
      id: 'garden',
      title: 'Garden',
      start: at(1, 9),
      end: at(1, 12),
      color: colorToken('hueOrange'),
    },
    {
      id: 'trip',
      title: 'Trip',
      start: at(3, 0),
      end: at(4, 23, 59),
      isAllDay: true,
      color: colorToken('hueViolet'),
    },
  ];
}

/** The agenda of the kit as a program. It opens on today, and today moves with the clock. */
export function Calendar({ value }: { readonly value: Value<readonly AgendaEvent[]> }) {
  const events = React.useSyncExternalStore(value.subscribe, value.state, value.state);
  const place = (id: string, start: CalendarDateTime, end: CalendarDateTime): void =>
    value.set((all) => all.map((event) => (event.id === id ? { ...event, start, end } : event)));
  return (
    <Box style={{ layout: { position: 'absolute', inset: insets(0), overflow: 'hidden' } }}>
      <Agenda
        aria-label="Calendar"
        defaultView="week"
        events={events}
        onEventCreate={({ start, end, allDay }) =>
          value.set((all) => [
            ...all,
            {
              id: `event-${start.toString()}-${all.length}`,
              title: 'New Event',
              start,
              end,
              ...(allDay === undefined ? {} : { isAllDay: allDay }),
              color: colorToken('hueBlue'),
            },
          ])
        }
        onEventMove={place}
        onEventResize={place}
        onEventDelete={(id) => value.set((all) => all.filter((event) => event.id !== id))}
        style={{ layout: { width: pct(100), height: pct(100) }, corners: corners(0) }}
      />
    </Box>
  );
}
