/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { colorToken, corners, insets, pct, px, rgba, SolidMaterial } from '@kgx/ir';
import type { HostKeyEvent, HostSurfacePointerEvent } from '@kgx/host';
import { Box, Row, SidebarLayout, Text, WindowControls, WINDOW_LIGHTS_INSET } from '@kgx/ui';
import { useLocalize, useTranslation } from '../../locale/i18n.js';
import { phraseWords } from '../../locale/phrase.js';
import { BARE, useBackdrop } from '../files.js';
import type { ProgramWindow } from '../host.js';
import { useWindowKeys } from '../keys.js';
import { column, HEADER, MenuTool, Tool, Tools } from '../tools.js';
import { SIGNS } from './icons.js';
import { PLACES, placeOf, type Place } from './library/types.js';
import { countIn } from './library/view.js';
import { canAdd, listMenu, startSearch } from './menus.js';
import type { RemindersSession } from './session.js';
import { Columns } from './view/columns.js';
import { RemindersDialogs } from './view/dialogs.js';
import { Inspector } from './view/inspector.js';
import { ReminderListView } from './view/list.js';
import {
  placeAt,
  PullContext,
  useLook,
  useReminders,
  useWall,
  type DropPlace,
  type Pull,
} from './view/parts.js';
import { RemindersSidebar } from './view/sidebar.js';

const SIDEBAR = 232;
/** What the reminders and the tools above them need. */
const BODY = 380;
/** So far a press goes before it pulls. */
const PULLED = 5;
const PLACE_NAMES = {
  today: ['Today', 'hueBlue'],
  scheduled: ['Scheduled', 'hueRed'],
  all: ['All', 'hueViolet'],
  flagged: ['Flagged', 'hueOrange'],
  completed: ['Completed', 'hueTeal'],
} as const satisfies Readonly<Record<Place, readonly [string, string]>>;

function step(session: RemindersSession, by: 1 | -1, more: boolean): void {
  const row = session.parts().flatMap(({ reminders }) => reminders.map(({ id }) => id));
  const { chosen } = session.view.state();
  const last = chosen.at(-1);
  const at = last === undefined ? -1 : row.indexOf(last);
  const next = row[at < 0 ? (by > 0 ? 0 : row.length - 1) : at + by];
  if (next === undefined) return;
  session.set({ chosen: more ? [...chosen.filter((id) => id !== next), next] : [next] });
}

function windowKeys(session: RemindersSession, event: HostKeyEvent): boolean {
  const { query, tags, about, chosen } = session.view.state();
  const last = chosen.at(-1);
  if (event.metaKey || event.ctrlKey) {
    if (event.altKey) return false;
    const key = event.key.toLowerCase();
    const place = PLACES[Number(key) - 1];
    if (place) session.go(place);
    else if (key === 'n' && event.shiftKey)
      session.set({ dialog: { kind: 'list', list: null, smart: false } });
    else if (key === 'n') {
      if (canAdd(session)) session.set({ adding: '' });
    } else if (key === 'f') startSearch(session);
    else if (key === 'z') (event.shiftKey ? session.redo : session.undo)();
    else if (key === 'a')
      session.set({
        chosen: session.parts().flatMap((part) => part.reminders.map(({ id }) => id)),
      });
    else if (key === 'i' && last !== undefined) session.set({ about: last });
    else if ((key === '[' || key === ']') && last !== undefined) session.indent(last, key === ']');
    else return false;
    return true;
  }
  switch (event.key) {
    case 'Escape':
      if (about !== null) session.set({ about: null });
      else if (query !== '' || tags.length > 0) session.set({ query: '', tags: [] });
      else if (chosen.length > 0) session.set({ chosen: [] });
      else return false;
      return true;
    case 'ArrowDown':
    case 'ArrowUp':
      step(session, event.key === 'ArrowDown' ? 1 : -1, event.shiftKey === true);
      return true;
    case 'Enter':
      if (last === undefined) return false;
      session.set({ writing: last });
      return true;
    case ' ':
      if (chosen.length === 0) return false;
      for (const id of chosen) session.toggle(id);
      return true;
    case 'Backspace':
    case 'Delete':
      if (chosen.length === 0) return false;
      session.remove();
      return true;
    default:
      return false;
  }
}

/** What the person holds, and where. */
interface Held {
  readonly ids: readonly string[];
  readonly x: number;
  readonly y: number;
}

/** Reminders in lists: with days and places, steps, tags and lists that fill themselves. */
export function RemindersApp({
  window,
  session,
}: {
  readonly window: ProgramWindow;
  readonly session: RemindersSession;
}): React.ReactElement {
  const t = useTranslation();
  const localize = useLocalize();
  const library = useReminders(session);
  const look = useLook(session);
  const now = useWall(session);
  const { problem } = session.store;
  const trouble = React.useSyncExternalStore(problem.subscribe, problem.state, problem.state);
  const { place } = library.preferences;
  const { query, tags, writing, adding, dialog, about } = look;

  const narrow = window.width < SIDEBAR + BODY;
  const [aside, setAside] = React.useState(false);
  React.useEffect(() => setAside(false), [narrow]);
  const sidebar = narrow ? aside : library.preferences.sidebar;
  useBackdrop(window, sidebar ? SIDEBAR : 0);
  // A field that is gone leaves the keys to the window; one that comes takes them itself.
  const field = writing !== null || adding !== null || dialog !== null;
  const fields = React.useRef({ open: field, ended: 0 });
  if (fields.current.open !== field)
    fields.current = { open: field, ended: fields.current.ended + (field ? 0 : 1) };
  const ground = useWindowKeys(window, `${place} ${fields.current.ended} ${about ?? ''}`);

  const taken = React.useRef<Held | null>(null);
  const [held, setHeld] = React.useState<Held | null>(null);
  const [over, setOver] = React.useState<string | null>(null);
  const [places] = React.useState(() => new Map<string, DropPlace>());
  const letGo = (): void => {
    taken.current = null;
    setHeld(null);
    setOver(null);
  };
  const move = (event: HostSurfacePointerEvent): void => {
    const { current } = taken;
    if (!current) return;
    // The button was let go somewhere else.
    if (event.buttons === 0) return letGo();
    const { clientX, clientY, rect } = event;
    if (!held && Math.hypot(clientX - current.x, clientY - current.y) < PULLED) return;
    setHeld({ ids: current.ids, x: clientX - rect.left, y: clientY - rect.top });
    setOver(placeAt(places, clientX, clientY));
  };
  const drop = ({ clientX, clientY }: HostSurfacePointerEvent): void => {
    const id = held && placeAt(places, clientX, clientY);
    if (held && id) places.get(id)?.drop(held.ids);
    letGo();
  };
  // A press keeps the handlers it began with, and they have to see what is held now.
  const hand = React.useRef({ move, drop, letGo });
  hand.current = { move, drop, letGo };
  const ids = held?.ids;
  const pull = React.useMemo<Pull>(
    () => ({
      ids: ids ?? [],
      over,
      take: (some, { clientX: x, clientY: y }) => {
        taken.current = { ids: some, x, y };
      },
      places,
    }),
    [ids, over, places],
  );

  const parts = React.useMemo(
    () => session.parts(),
    // What the session reads: the library, the look and the time.
    [session, library, query, tags, look.leaving, now],
  );
  const list = session.open();
  const known = placeOf(place);
  const free = query.trim() === '' && tags.length === 0;
  const title =
    query.trim() !== ''
      ? t('Results for “{query}”', { query: query.trim() })
      : tags.length > 0
        ? tags.map((tag) => `#${tag}`).join(' ')
        : known
          ? t(PLACE_NAMES[known][0])
          : localize(list?.name ?? '');
  const color = free ? (known ? PLACE_NAMES[known][1] : list?.color) : undefined;
  const count = free
    ? countIn(library, place, now)
    : parts.reduce((sum, { reminders }) => sum + reminders.length, 0);
  const reminder = session.about();
  const columns = free && list !== undefined && !list.rules && list.look === 'columns';

  const { controls } = window;
  const buttons = controls && <WindowControls {...controls} />;
  const toggle = (
    <Tool
      label={t(sidebar ? 'Hide Sidebar' : 'Show Sidebar')}
      icon="panel-left"
      action={() => (narrow ? setAside(!aside) : session.prefer({ sidebar: !sidebar }))}
    />
  );
  const row = (padding: ReturnType<typeof insets>, height: number) =>
    ({
      layout: {
        display: 'flex',
        direction: 'row',
        alignItems: 'center',
        gap: px(8),
        width: pct(100),
        height: px(height),
        flexShrink: 0,
        padding,
      },
    }) as const;

  return (
    <PullContext.Provider value={pull}>
      <Box
        boxRef={ground}
        dataKind="reminders-app"
        tabIndex={0}
        onKeyDown={(event) => {
          if (!windowKeys(session, event)) return;
          event.preventDefault();
          event.stopPropagation();
        }}
        // Only what has heard the press is told of the moves that follow.
        onPointerDownEvent={() => undefined}
        onPointerMoveEvent={(event) => hand.current.move(event)}
        onPointerUpEvent={(event) => hand.current.drop(event)}
        onPointerCancel={() => hand.current.letGo()}
        style={{
          layout: { position: 'relative', width: pct(100), height: pct(100), overflow: 'hidden' },
        }}
      >
        <SidebarLayout
          collapses={false}
          style={BARE}
          height={window.height}
          {...(sidebar
            ? {
                sidebar: {
                  width: SIDEBAR,
                  ariaLabel: t('Lists'),
                  backdrop: window.backdrop !== undefined,
                  header: (
                    <Row justify="between" align="center" style={{ layout: { height: px(36) } }}>
                      {buttons}
                      <Tools>{toggle}</Tools>
                    </Row>
                  ),
                  children: <RemindersSidebar session={session} width={SIDEBAR} now={now} />,
                },
              }
            : {})}
        >
          <Box
            style={{
              layout: { ...column.layout, position: 'relative', flexGrow: 1, width: pct(100) },
            }}
          >
            <Box style={row(insets(0, 14, 0, sidebar ? 18 : WINDOW_LIGHTS_INSET), HEADER)}>
              {!sidebar && buttons}
              {!sidebar && <Tools>{toggle}</Tools>}
              <Box style={{ layout: { flexGrow: 1 } }} />
              <Tools>
                {list && free && (
                  <MenuTool
                    label={t('List')}
                    icon={columns ? SIGNS.columns : 'more-horizontal'}
                    items={listMenu(session, list, true)}
                  />
                )}
                <Tool
                  label={t('New Reminder')}
                  icon="plus"
                  keys="Meta+N"
                  action={canAdd(session) ? () => session.set({ adding: '' }) : undefined}
                />
              </Tools>
            </Box>
            <Box style={row(insets(0, 18, 6, 18), 44)}>
              <Text
                size={26}
                weight={700}
                role="heading"
                style={{
                  layout: { flexGrow: 1, minWidth: px(0) },
                  typography: {
                    truncate: true,
                    color: color ? colorToken(color) : colorToken('textPrimary'),
                  },
                }}
              >
                {title}
              </Text>
              <Text
                size={26}
                weight={600}
                style={{
                  typography: {
                    tabularNums: true,
                    color: color ? colorToken(color) : colorToken('textPrimary'),
                  },
                }}
              >
                {String(count)}
              </Text>
            </Box>
            {trouble !== null && (
              <Box role="alert" style={{ layout: { padding: insets(4, 18) } }}>
                <Text size={12} tone="critical">
                  {phraseWords(trouble, t)}
                </Text>
              </Box>
            )}
            {columns ? (
              <Columns key={place} session={session} parts={parts} list={list} now={now} />
            ) : (
              <ReminderListView key={place} session={session} parts={parts} list={list} now={now} />
            )}
            {reminder && (
              <Inspector
                key={reminder.id}
                session={session}
                reminder={reminder}
                height={window.height}
              />
            )}
          </Box>
        </SidebarLayout>
        {held && (
          <Box
            style={{
              layout: {
                position: 'absolute',
                inset: { left: px(held.x + 12), top: px(held.y + 10) },
                padding: insets(4, 11),
                zIndex: 50,
              },
              corners: corners(99, 'round'),
              material: new SolidMaterial(colorToken('accent')),
              shadows: [{ offsetX: 0, offsetY: 5, blurRadius: 16, color: rgba(0, 0, 0, 0.28) }],
              pointerEvents: 'none',
            }}
          >
            <Text
              size={12}
              weight={600}
              style={{ typography: { color: colorToken('accentForeground') } }}
            >
              {t('Reminders: {count}', { count: held.ids.length })}
            </Text>
          </Box>
        )}
        <RemindersDialogs session={session} height={window.height} />
      </Box>
    </PullContext.Provider>
  );
}
