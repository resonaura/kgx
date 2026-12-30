/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { colorToken, corners, insets, pct, px } from '@kgx/ir';
import type { HostKeyEvent } from '@kgx/host';
import {
  Agenda,
  Box,
  SearchField,
  SidebarLayout,
  Text,
  WindowControls,
  type AgendaEvent,
  WINDOW_LIGHTS_INSET,
} from '@kgx/ui';
import { BARE, useBackdrop } from '../files.js';
import type { ProgramWindow } from '../host.js';
import { column, HEADER, Tool, Tools } from '../tools.js';
import { guestId, guestName } from './guests.js';
import { listOf } from './library/change.js';
import { VIEWS } from './library/types.js';
import { startSearch } from './menus.js';
import { DAY, dayOf } from './time/zone.js';
import { dateOfWall, nameOf, wallOfDate, type CalendarSession } from './session.js';
import { EventCard } from './view/card.js';
import { CalendarDialogs } from './view/dialogs.js';
import { Found } from './view/found.js';
import { Lists } from './view/sidebar.js';
import { useCalendar, useLook } from './view/parts.js';
import { useTranslation } from '../../locale/i18n.js';
import { useSystemTimeLocale } from '../../locale/system.js';
import { phraseWords } from '../../locale/phrase.js';

const WEEK_STARTS = { 1: 'mon', 6: 'sat', 7: 'sun' } as const;
const SIDEBAR = 176;
/** What the days and the tools above them need. */
const DAYS = 560;
const space = <Box style={{ layout: { flexGrow: 1 } }} />;

function windowKeys(session: CalendarSession, event: HostKeyEvent): boolean {
  if (event.key === 'Escape' && session.view.state().query !== '') {
    session.set({ query: '' });
    return true;
  }
  if (!(event.metaKey || event.ctrlKey) || event.altKey) return false;
  const key = event.key.toLowerCase();
  const view = ({ 1: 'day', 2: 'week', 3: 'month' } as const)[key];
  if (view) session.prefer({ view });
  else if (key === 'n') {
    if (event.shiftKey) session.set({ dialog: { kind: 'list', list: null } });
    else session.create();
  } else if (key === 'e') session.open();
  else if (key === 'f') startSearch(session);
  else if (key === 't') session.set({ day: session.today() });
  else if (key === 'r' && event.shiftKey) void session.refreshCalendars();
  else if (key === 'z') (event.shiftKey ? session.redo : session.undo)();
  else return false;
  return true;
}

/**
 * Events in calendars, that come once or again, in the zone of the person. The window keeps its
 * state in the session, so another picture of it shows the same.
 */
export function CalendarApp({
  window,
  session,
}: {
  readonly window: ProgramWindow;
  readonly session: CalendarSession;
}): React.ReactElement {
  const t = useTranslation();
  const system = useSystemTimeLocale();
  const library = useCalendar(session);
  const { day, picked, query, searching } = useLook(session);
  const { problem } = session.store;
  const trouble = React.useSyncExternalStore(problem.subscribe, problem.state, problem.state);
  const { view } = library.preferences;
  // Where both have no room, the calendars come beside the days only when they are asked for.
  const narrow = window.width < SIDEBAR + DAYS;
  const [aside, setAside] = React.useState(false);
  React.useEffect(() => setAside(false), [narrow]);
  const sidebar = narrow ? aside : library.preferences.sidebar;
  const { controls } = window;
  useBackdrop(window, sidebar ? SIDEBAR : 0);
  const buttons = controls && <WindowControls {...controls} />;

  const around = session.around();
  const guests = React.useSyncExternalStore(
    session.guests.subscribe,
    session.guests.state,
    session.guests.state,
  );
  const events = React.useMemo(
    () => [
      ...around.map((one): AgendaEvent => {
        const { what } = one;
        const color = listOf(library, one.event.calendar)?.color ?? 'hueBlue';
        return {
          id: nameOf(one),
          title: what.title || t('New Event'),
          start: dateOfWall(one.start),
          // The last day of whole ones, within which they end on a screen.
          end: dateOfWall(what.allDay ? one.end - 60_000 : one.end),
          isAllDay: what.allDay,
          color: colorToken(color),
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
        end: dateOfWall(one.allDay ? one.end - 60_000 : one.end),
        isAllDay: one.allDay,
        color: colorToken(one.color),
        status: 'confirmed',
      })),
    ],
    [around, library, guests],
  );
  const chosen = session.named(picked);
  const date = React.useMemo(() => dateOfWall(day), [day]);
  const toggle = (
    <Tool
      label={sidebar ? t('Hide Calendars') : t('Show Calendars')}
      icon="panel-left"
      action={() => (narrow ? setAside(!aside) : session.prefer({ sidebar: !sidebar }))}
    />
  );
  const middle = new Date(chosen?.start ?? 0).getUTCDay() >= 3;

  return (
    <Box
      dataKind="calendar-app"
      onKeyDown={(event) => {
        if (windowKeys(session, event)) event.preventDefault();
      }}
      style={{ layout: { width: pct(100), height: pct(100) } }}
    >
      <SidebarLayout
        collapses={false}
        style={BARE}
        {...(sidebar
          ? {
              sidebar: {
                width: SIDEBAR,
                ariaLabel: 'Calendars',
                backdrop: window.backdrop !== undefined,
                header: (
                  <Box
                    style={{
                      layout: {
                        display: 'flex',
                        direction: 'row',
                        alignItems: 'center',
                        width: pct(100),
                        height: px(36),
                      },
                    }}
                  >
                    {buttons}
                    {space}
                    <Tools>{toggle}</Tools>
                  </Box>
                ),
                children: <Lists session={session} />,
              },
            }
          : {})}
      >
        <Box
          style={{
            layout: { ...column.layout, position: 'relative', flexGrow: 1, width: pct(100) },
          }}
        >
          <Box
            style={{
              layout: {
                display: 'flex',
                direction: 'row',
                alignItems: 'center',
                gap: px(8),
                width: pct(100),
                height: px(HEADER),
                flexShrink: 0,
                padding: insets(0, 14, 0, sidebar ? 12 : WINDOW_LIGHTS_INSET),
              },
            }}
          >
            {!sidebar && buttons}
            {!sidebar && <Tools>{toggle}</Tools>}
            <Tools>
              <Tool
                label={t('New Event')}
                icon="plus"
                keys="Meta+N"
                action={() => session.create()}
              />
              <Tool
                label={t('Calendar Accounts')}
                icon="globe"
                action={() => session.openAccounts('google', 'add')}
              />
              <Tool
                label={t('Refresh Calendars')}
                icon="refresh"
                keys="Meta+Shift+R"
                action={() => void session.refreshCalendars()}
              />
            </Tools>
            {space}
            <SearchField
              key={searching}
              autoFocus={searching > 0}
              aria-label={t('Search Events')}
              placeholder={t('Search')}
              value={query}
              onChange={(next) => session.set({ query: next })}
              style={{ layout: { width: px(170), flexShrink: 1, minWidth: px(90) } }}
            />
          </Box>
          {trouble !== null && (
            <Box role="alert" style={{ layout: { padding: insets(4, 16) } }}>
              <Text size={12} tone="critical">
                {phraseWords(trouble, t)}
              </Text>
            </Box>
          )}
          {query.trim() === '' ? (
            <Box style={{ layout: { flexGrow: 1, minHeight: px(0), width: pct(100) } }}>
              <Agenda
                aria-label={t('Calendar')}
                timeZone={session.zone}
                hourCycle={system.is24HourTime ? 24 : 12}
                firstDayOfWeek={WEEK_STARTS[system.firstDayOfWeek]}
                view={view}
                onViewChange={(next) => {
                  const known = VIEWS.find((one) => one === next);
                  if (known) session.prefer({ view: known });
                }}
                date={date}
                onDateChange={({ year, month, day: of }) =>
                  session.set({ day: Date.UTC(year, month - 1, of) })
                }
                events={events}
                selectedEventId={picked}
                onEventSelect={(name) => {
                  const guest = name === null ? null : guestId(name);
                  if (guest === null) session.set({ picked: name });
                  else session.source?.open(guest);
                }}
                onEventCreate={({ start, end, allDay }) => {
                  const from = wallOfDate(start);
                  const to = wallOfDate(end);
                  if (allDay)
                    session.create(dayOf(from), dayOf(Math.max(from, to - 1)) + DAY, true);
                  else session.create(from, to);
                }}
                onEventMove={(name, start, end) => {
                  const guest = guests.find(({ id }) => guestName(id) === name);
                  if (guest) session.source?.move(guest.id, wallOfDate(start), guest.allDay);
                  else session.place(name, wallOfDate(start), wallOfDate(end));
                }}
                onEventResize={(name, start, end) =>
                  session.place(name, wallOfDate(start), wallOfDate(end))
                }
                onEventDelete={(name) => session.remove(session.named(name))}
                style={{
                  layout: { width: pct(100), height: pct(100) },
                  corners: corners(0),
                  border: { width: 0, style: 'none', color: colorToken('border') },
                }}
              />
            </Box>
          ) : (
            <Found session={session} />
          )}
          {chosen && query.trim() === '' && (
            <EventCard session={session} one={chosen} side={middle ? 'left' : 'right'} />
          )}
        </Box>
      </SidebarLayout>
      <CalendarDialogs session={session} height={window.height} />
    </Box>
  );
}
