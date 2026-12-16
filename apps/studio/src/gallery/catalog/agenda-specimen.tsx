/* SPDX-License-Identifier: Apache-2.0. */
import * as React from 'react';
import { Agenda, Box, CalendarDateTime, today, type AgendaEvent } from '@kgx/ui';
import { colorToken, px } from '@kgx/ir';

const PALETTE = [
  colorToken('hueBlue'),
  colorToken('hueGreen'),
  colorToken('hueAmber'),
  colorToken('hueViolet'),
  colorToken('hueCyan'),
  colorToken('hueRed'),
] as const;

function studioSlot(dayOffset: number, hour: number, minute = 0): CalendarDateTime {
  const base = today().add({ days: dayOffset });
  return new CalendarDateTime(base.year, base.month, base.day, hour, minute, 0);
}

function buildInitialAgendaEvents(): readonly AgendaEvent[] {
  return [
    {
      id: 'st-allday-1',
      title: 'Shader Compiler Sprint',
      start: studioSlot(-1, 0),
      end: studioSlot(1, 23, 59),
      isAllDay: true,
      color: colorToken('hueGreen'),
    },
    {
      id: 'st-allday-2',
      title: 'Release Freeze Window',
      start: studioSlot(0, 0),
      end: studioSlot(0, 23, 59),
      isAllDay: true,
      color: colorToken('hueBlue'),
    },
    {
      id: 'st-1',
      title: 'Metal Pipeline Triage',
      start: studioSlot(0, 9, 0),
      end: studioSlot(0, 10, 15),
      color: colorToken('hueBlue'),
    },
    {
      id: 'st-2',
      title: 'Taffy Layout Benchmark',
      start: studioSlot(0, 9, 30),
      end: studioSlot(0, 10, 45),
      color: colorToken('hueAmber'),
    },
    {
      id: 'st-3',
      title: 'Theme Token Check-in',
      start: studioSlot(0, 11, 0),
      end: studioSlot(0, 11, 30),
      color: colorToken('hueCyan'),
    },
    {
      id: 'st-4',
      title: 'Studio Gallery Review',
      start: studioSlot(0, 14, 0),
      end: studioSlot(0, 15, 30),
      status: 'unconfirmed',
      color: colorToken('hueViolet'),
    },
    {
      id: 'st-5',
      title: 'WGSL Shader Lab',
      start: studioSlot(1, 10, 0),
      end: studioSlot(1, 11, 0),
      isReadOnly: true,
      color: colorToken('offline'),
    },
    {
      id: 'st-6',
      title: 'Legacy Bridge Postmortem',
      start: studioSlot(1, 13, 0),
      end: studioSlot(1, 14, 0),
      status: 'declined',
      color: colorToken('hueRed'),
    },
    {
      id: 'st-7',
      title: 'Mobile Reconciler Sync',
      start: studioSlot(-1, 11, 0),
      end: studioSlot(-1, 12, 30),
      color: colorToken('hueGreen'),
    },
    {
      id: 'st-8',
      title: 'N-API Binding Profiling',
      start: studioSlot(2, 15, 0),
      end: studioSlot(2, 16, 15),
      color: colorToken('hueBlue'),
    },
  ];
}

export function AgendaSpecimen(): React.ReactElement {
  const [events, setEvents] = React.useState<readonly AgendaEvent[]>(buildInitialAgendaEvents);
  const nextIdRef = React.useRef(100);

  const handleCreate = React.useCallback(
    (draft: { readonly start: CalendarDateTime; readonly end: CalendarDateTime }) => {
      const idx = nextIdRef.current++;
      setEvents((prev) => [
        ...prev,
        {
          id: `st-new-${idx}`,
          title: 'Focused Work Block',
          start: draft.start,
          end: draft.end,
          color: PALETTE[idx % PALETTE.length],
        },
      ]);
    },
    [],
  );

  const handleMove = React.useCallback(
    (eventId: string, start: CalendarDateTime, end: CalendarDateTime) => {
      setEvents((prev) => prev.map((ev) => (ev.id === eventId ? { ...ev, start, end } : ev)));
    },
    [],
  );

  const handleResize = React.useCallback(
    (eventId: string, start: CalendarDateTime, end: CalendarDateTime) => {
      setEvents((prev) => prev.map((ev) => (ev.id === eventId ? { ...ev, start, end } : ev)));
    },
    [],
  );

  const handleDelete = React.useCallback((eventId: string) => {
    setEvents((prev) => prev.filter((ev) => ev.id !== eventId));
  }, []);

  return (
    <Box style={{ layout: { width: { unit: 'pct', value: 100 }, height: px(580) } }}>
      <Agenda
        defaultView="week"
        allowsSwipe
        snapMinutes={15}
        events={events}
        onEventCreate={handleCreate}
        onEventMove={handleMove}
        onEventResize={handleResize}
        onEventDelete={handleDelete}
      />
    </Box>
  );
}
