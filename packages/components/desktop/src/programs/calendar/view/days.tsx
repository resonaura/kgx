/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import type { HostBounds } from '@kgx/host';
import { colorToken, corners, pct } from '@kgx/ir';
import { Agenda, Box, ContextMenu, type AgendaEvent } from '@kgx/ui';
import { localizeMenu, useLocalize, useTranslation } from '../../../locale/i18n.js';
import { useSystemTimeLocale } from '../../../locale/system.js';
import { guestId, guestName } from '../guests.js';
import { listOf } from '../library/change.js';
import type { Occurrence } from '../library/occur.js';
import { VIEWS } from '../library/types.js';
import { eventMenu, groundMenu } from '../menus.js';
import { NEW_EVENT, type Quick } from '../quick.js';
import { dateOfWall, nameOf, wallOfDate, type CalendarSession } from '../session.js';
import { DAY, dayOf, readWall } from '../time/zone.js';
import { EventCard } from './card.js';
import { useCalendar, useLook, WEEK_STARTS } from './parts.js';
import { QuickCard } from './quick.js';

/** Two presses within this time open an event. */
const AGAIN_MS = 450;
const AGENDA_VIEWS = ['day', 'week', 'month', 'year'] as const;
const NOWHERE: HostBounds = { x: 0, y: 0, width: 0, height: 0 };
// On a screen a whole day ends within its last one.
const endOn = (end: number, allDay: boolean): number => (allDay ? end - 60_000 : end);

/** The menu of what is under the pointer. Moving over events draws nothing of the days again. */
function DaysMenu({
  session,
  hovered,
  children,
}: {
  readonly session: CalendarSession;
  readonly hovered: React.RefObject<string | null>;
  readonly children: React.ReactNode;
}): React.ReactElement {
  const t = useTranslation();
  const localize = useLocalize();
  const [one, setOne] = React.useState<Occurrence | null>(null);
  return (
    <ContextMenu
      aria-label={t('Calendar')}
      items={localizeMenu(one ? eventMenu(session, one) : groundMenu(session), localize)}
      onOpenChange={(open) => {
        if (open) setOne(session.named(hovered.current));
      }}
      style={{ layout: { width: pct(100), height: pct(100) } }}
    >
      {children}
    </ContextMenu>
  );
}

function useEvents(session: CalendarSession, quick: Quick | null): readonly AgendaEvent[] {
  const t = useTranslation();
  const library = useCalendar(session);
  const around = session.around();
  const guests = React.useSyncExternalStore(
    session.guests.subscribe,
    session.guests.state,
    session.guests.state,
  );
  const kept = React.useMemo(
    () => [
      ...around.map((one): AgendaEvent => {
        const { what } = one;
        return {
          id: nameOf(one),
          title: what.title || t('New Event'),
          start: dateOfWall(one.start),
          end: dateOfWall(endOn(one.end, what.allDay)),
          isAllDay: what.allDay,
          isReadOnly: session.isFixed(one.event),
          color: colorToken(listOf(library, one.event.calendar)?.color ?? 'hueBlue'),
          description: what.place,
          status:
            what.status === 'cancelled'
              ? 'declined'
              : what.status === 'tentative'
                ? 'unconfirmed'
                : 'confirmed',
        };
      }),
      ...guests.map((one): AgendaEvent => ({
        id: guestName(one.id),
        title: `○ ${one.title}`,
        start: dateOfWall(one.start),
        end: dateOfWall(endOn(one.end, one.allDay)),
        isAllDay: one.allDay,
        color: colorToken(one.color),
        status: 'confirmed',
      })),
    ],
    [around, library, guests, session, t],
  );
  const draft = quick?.draft;
  return React.useMemo(() => {
    if (!draft) return kept;
    const end = readWall(draft.end) ?? 0;
    return [
      ...kept,
      {
        id: NEW_EVENT,
        title: draft.title || t('New Event'),
        start: dateOfWall(readWall(draft.start) ?? 0),
        end: dateOfWall(endOn(end, draft.allDay)),
        isAllDay: draft.allDay,
        color: colorToken(listOf(library, draft.calendar)?.color ?? 'hueBlue'),
        description: draft.place,
        status: 'confirmed',
      },
    ];
  }, [draft, kept, library, t]);
}

/** The days with their events, and beside one of them what is known or asked of it. */
export function Days({ session }: { readonly session: CalendarSession }): React.ReactElement {
  const t = useTranslation();
  const system = useSystemTimeLocale();
  const { view } = useCalendar(session).preferences;
  const { day, picked, quick } = useLook(session);
  const events = useEvents(session, quick);
  const date = React.useMemo(() => dateOfWall(day), [day]);
  const [area, setArea] = React.useState(NOWHERE);
  const [bounds, setBounds] = React.useState<HostBounds | null>(null);
  const hovered = React.useRef<string | null>(null);
  const last = React.useRef({ name: '', time: 0 });
  const chosen = session.named(picked);

  const select = (name: string | null): void => {
    if (name === NEW_EVENT) return;
    // What is begun is kept when the person goes on to something else.
    session.quick.leave();
    const guest = name === null ? null : guestId(name);
    if (guest !== null) return session.source?.open(guest);
    const again = name === last.current.name && Date.now() - last.current.time < AGAIN_MS;
    last.current = { name: name ?? '', time: again ? 0 : Date.now() };
    session.set({ picked: name });
    if (name !== null && again) session.open(name);
  };
  const move = (name: string, start: number, end: number): void => {
    const guest = guestId(name);
    if (name === NEW_EVENT) session.quick.put(start, end);
    else if (guest === null) session.place(name, start, end);
    else {
      const one = session.guests.state().find(({ id }) => id === guest);
      if (one) session.source?.move(one.id, start, one.allDay);
    }
  };
  return (
    <Box
      onBoundsChange={setArea}
      style={{ layout: { position: 'relative', width: pct(100), height: pct(100) } }}
    >
      <DaysMenu session={session} hovered={hovered}>
        <Agenda
          aria-label={t('Calendar')}
          timeZone={session.zone}
          hourCycle={system.is24HourTime ? 24 : 12}
          firstDayOfWeek={WEEK_STARTS[system.firstDayOfWeek]}
          views={AGENDA_VIEWS}
          view={view}
          onViewChange={(next) => {
            const known = VIEWS.find((one) => one === next);
            if (known) session.prefer({ view: known });
          }}
          date={date}
          onDateChange={({ year, month, day: of }) =>
            session.set({ day: Date.UTC(year, month - 1, of) })
          }
          snapMinutes={15}
          createOn="double-press"
          events={events}
          selectedEventId={quick ? NEW_EVENT : picked}
          onEventSelect={select}
          onEventHover={(name) => {
            hovered.current = name;
          }}
          onSelectedBoundsChange={setBounds}
          onEventCreate={({ start, end, allDay }) => {
            session.quick.leave();
            const from = wallOfDate(start);
            const to = wallOfDate(end);
            if (allDay) session.create(dayOf(from), dayOf(Math.max(from, to - 1)) + DAY, true);
            else session.create(from, to);
          }}
          onEventMove={(name, start, end) => move(name, wallOfDate(start), wallOfDate(end))}
          onEventCopy={(name, start, end) => {
            const one = session.named(name);
            if (one) session.quick.again(one, wallOfDate(start), wallOfDate(end));
            else move(name, wallOfDate(start), wallOfDate(end));
          }}
          onEventResize={(name, start, end) => move(name, wallOfDate(start), wallOfDate(end))}
          onEventDelete={(name) => session.remove(session.named(name))}
          style={{
            layout: { width: pct(100), height: pct(100) },
            corners: corners(0),
            border: { width: 0, style: 'none', color: colorToken('border') },
          }}
        />
      </DaysMenu>
      {quick ? (
        <QuickCard session={session} quick={quick} area={area} of={bounds} />
      ) : (
        chosen && bounds && <EventCard session={session} one={chosen} area={area} of={bounds} />
      )}
    </Box>
  );
}
