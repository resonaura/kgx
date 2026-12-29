/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { colorToken, corners, insets, pct, px, rgba, SolidMaterial } from '@kgx/ir';
import type { HostSurfacePointerEvent } from '@kgx/host';
import { Box, Row, SidebarLayout, Text, WindowControls, WINDOW_LIGHTS_INSET } from '@kgx/ui';
import { useLocalize, useTranslation } from '../../locale/i18n.js';
import { BARE, useBackdrop } from '../files.js';
import type { ProgramWindow } from '../host.js';
import { useWindowKeys } from '../keys.js';
import { placeAt, PullContext, type DropPlace, type Pull } from '../reminders/view/parts.js';
import { column, HEADER, MenuTool, Tool, Tools } from '../tools.js';
import { SIGNS } from './icons.js';
import { mailKeys } from './keys.js';
import { asks } from './library/query.js';
import { filterMenu, flagMenu, messageMenu, moveMenu, viewMenu } from './menus.js';
import { placeName } from './names.js';
import type { MailSession } from './session.js';
import { ComposeWindow } from './view/compose.js';
import { MailDialogs } from './view/dialogs.js';
import { MessageList } from './view/list.js';
import { AttachmentLook, Notices } from './view/notices.js';
import { Hair, Nothing, useLook, useMail, useNow } from './view/parts.js';
import { ReadingPane } from './view/reading.js';
import { Search, Tokens } from './view/search.js';
import { MailSettings } from './view/settings/index.js';
import { MailSidebar } from './view/sidebar.js';

const SIDEBAR = 222;
const LIST = 286;
const LETTER = 360;
/** So far a press goes before it pulls. */
const PULLED = 5;

interface Held {
  readonly ids: readonly string[];
  readonly x: number;
  readonly y: number;
}

/** Messages that are pulled onto a mailbox. */
function usePull() {
  const taken = React.useRef<Held | null>(null);
  const [held, setHeld] = React.useState<Held | null>(null);
  const [over, setOver] = React.useState<string | null>(null);
  const [places] = React.useState(() => new Map<string, DropPlace>());
  const letGo = (): void => {
    taken.current = null;
    setHeld(null);
    setOver(null);
  };
  const move = ({ buttons, clientX, clientY, rect }: HostSurfacePointerEvent): void => {
    const { current } = taken;
    if (!current) return;
    // The button was let go somewhere else.
    if (buttons === 0) return letGo();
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
  return { held, hand, pull };
}

const bar = (padding: ReturnType<typeof insets>) =>
  ({
    layout: {
      display: 'flex',
      direction: 'row',
      alignItems: 'center',
      gap: px(8),
      width: pct(100),
      height: px(HEADER),
      flexShrink: 0,
      padding,
    },
  }) as const;

/** Mail: accounts and their mailboxes, the messages of one, and the conversation that is read. */
export function MailApp({
  window,
  session,
}: {
  readonly window: ProgramWindow;
  readonly session: MailSession;
}): React.ReactElement {
  const t = useTranslation();
  const localize = useLocalize();
  const library = useMail(session);
  const look = useLook(session);
  const now = useNow(session);
  const { preferences, accounts } = library;
  const { chosen, query, within, dialog, settings, searching } = look;
  const { width, height, controls } = window;

  const single = width < LIST + LETTER;
  const narrow = width < SIDEBAR + LIST + LETTER;
  const [aside, setAside] = React.useState(false);
  React.useEffect(() => setAside(false), [narrow, preferences.place]);
  const sidebar = narrow ? aside : preferences.sidebar;
  useBackdrop(window, sidebar ? SIDEBAR : 0);
  const field = dialog !== null || settings !== null || look.look !== null;
  const fields = React.useRef({ open: field, ended: 0 });
  if (fields.current.open !== field)
    fields.current = { open: field, ended: fields.current.ended + (field ? 0 : 1) };
  const ground = useWindowKeys(
    window,
    `${preferences.place} ${fields.current.ended} ${Object.keys(look.folds).length}`,
  );
  const { held, hand, pull } = usePull();

  const rows = React.useMemo(
    () => session.rows(),
    // What the session reads: the library, the search and the time.
    [session, library, query, within, now],
  );
  const picked = session.picked();
  const ids = picked.map(({ id }) => id);
  const current = session.current();
  const some = picked.length > 0;
  const drafts = current !== undefined && session.role(current) === 'drafts';
  const answers = some && current !== undefined && !drafts;
  const reads = single && chosen.length === 1;
  const body = width - (sidebar && !narrow ? SIDEBAR : 0);
  const list = single ? body : Math.round(Math.min(380, Math.max(LIST, body * 0.36)));
  const unread = rows.reduce((sum, row) => sum + (row.unread ? 1 : 0), 0);
  const total = rows.length;

  const buttons = controls && <WindowControls {...controls} />;
  const toggle = (
    <Tool
      label={t(sidebar ? 'Hide Sidebar' : 'Show Sidebar')}
      icon="panel-left"
      action={() => (narrow ? setAside(!aside) : session.prefer({ sidebar: !sidebar }))}
    />
  );
  const start = sidebar ? 14 : WINDOW_LIGHTS_INSET;
  const answer = (way: 'answer' | 'all' | 'forward') =>
    answers ? () => void session.desk.answer(current, way) : undefined;

  const listHead = (
    <Box style={bar(insets(0, 10, 0, start))}>
      {!sidebar && buttons}
      {!sidebar && <Tools>{toggle}</Tools>}
      <Box
        style={{
          layout: {
            display: 'flex',
            direction: 'column',
            flexGrow: 1,
            width: px(0),
            minWidth: px(0),
          },
        }}
      >
        <Text size={14} weight={700} role="heading" style={{ typography: { truncate: true } }}>
          {asks(query) ? t('Search') : localize(placeName(library, preferences.place))}
        </Text>
        <Text size={11} tone="muted" style={{ typography: { truncate: true } }}>
          {unread > 0
            ? t('{count} messages, {unread} unread', { count: total, unread })
            : t(total === 1 ? '1 message' : '{count} messages', { count: total })}
        </Text>
      </Box>
      <Tools>
        <MenuTool label={t('Filter')} icon={SIGNS.filter} items={filterMenu(session)} />
        <MenuTool label={t('View')} icon="more-horizontal" items={viewMenu(session)} />
      </Tools>
      {single && (
        <Tools>
          <Tool
            label={t('New Message')}
            icon={SIGNS.write}
            keys="Meta+N"
            action={() => void session.desk.write()}
          />
        </Tools>
      )}
    </Box>
  );
  const room = single ? body : body - list;
  const roomy = room > 640;
  const readHead = (
    <Box style={bar(insets(0, 14, 0, single && !sidebar ? WINDOW_LIGHTS_INSET : 10))}>
      {single && !sidebar && buttons}
      <Tools>
        {single && (
          <Tool label={t('Back')} icon="chevron-left" action={() => session.set({ chosen: [] })} />
        )}
        {!single && (
          <Tool
            label={t('New Message')}
            icon={SIGNS.write}
            keys="Meta+N"
            action={() => void session.desk.write()}
          />
        )}
      </Tools>
      <Tools>
        <Tool
          label={t('Archive')}
          icon={SIGNS.archive}
          action={some ? () => session.move(ids, 'archive') : undefined}
        />
        <Tool
          label={t('Trash')}
          icon={SIGNS.trash}
          action={some ? () => session.trash(ids) : undefined}
        />
        {roomy && (
          <Tool
            label={t('Junk')}
            icon={SIGNS.junk}
            action={some ? () => session.junk(ids, true) : undefined}
          />
        )}
      </Tools>
      <Tools>
        <Tool label={t('Reply')} icon={SIGNS.answer} keys="Meta+R" action={answer('answer')} />
        {roomy && (
          <Tool
            label={t('Reply All')}
            icon={SIGNS.all}
            keys="Meta+Shift+R"
            action={answer('all')}
          />
        )}
        <Tool
          label={t('Forward')}
          icon={SIGNS.forward}
          keys="Meta+Shift+F"
          action={answer('forward')}
        />
      </Tools>
      <Tools>
        {roomy && some && (
          <MenuTool label={t('Flag')} icon={SIGNS.flag} items={flagMenu(session, picked)} />
        )}
        {roomy && some && (
          <MenuTool label={t('Move to')} icon={SIGNS.move} items={moveMenu(session, ids)} />
        )}
        <MenuTool
          label={t('More')}
          icon="more-horizontal"
          items={[
            ...messageMenu(session, picked),
            ...(current && session.host.print
              ? ([
                  'separator',
                  { label: 'Print…', onSelect: () => session.print(current) },
                ] as const)
              : []),
          ]}
        />
      </Tools>
      <Box style={{ layout: { flexGrow: 1 } }} />
      {(!single || searching > 0) && (
        <Search
          session={session}
          width={Math.max(120, Math.min(230, room - (roomy ? 480 : 330)))}
        />
      )}
    </Box>
  );

  return (
    <PullContext.Provider value={pull}>
      <Box
        boxRef={ground}
        dataKind="mail-app"
        tabIndex={0}
        onKeyDown={(event) => {
          if (field || !mailKeys(session, event)) return;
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
          height={height}
          {...(sidebar
            ? {
                sidebar: {
                  width: SIDEBAR,
                  ariaLabel: t('Mailboxes'),
                  backdrop: window.backdrop !== undefined,
                  header: (
                    <Row justify="between" align="center" style={{ layout: { height: px(36) } }}>
                      {buttons}
                      <Tools>
                        <Tool
                          label={t('Get All New Mail')}
                          icon={SIGNS.get}
                          action={() => void session.fetcher.all()}
                        />
                        {toggle}
                      </Tools>
                    </Row>
                  ),
                  children: <MailSidebar session={session} now={now} />,
                },
              }
            : {})}
        >
          <Box
            style={{
              layout: {
                display: 'flex',
                direction: 'row',
                flexGrow: 1,
                minHeight: px(0),
                width: pct(100),
                height: pct(100),
              },
            }}
          >
            {!reads && (
              <Box
                style={{
                  layout: {
                    position: 'relative',
                    ...column.layout,
                    width: single ? pct(100) : px(list),
                    height: pct(100),
                    flexShrink: 0,
                  },
                }}
              >
                {!single && <Hair side="right" />}
                {listHead}
                {single && (
                  <Box style={{ layout: { padding: insets(0, 12, 8, 12), flexShrink: 0 } }}>
                    <Search session={session} width={list - 24} />
                  </Box>
                )}
                <Tokens session={session} />
                {accounts.length === 0 ? (
                  <Nothing>{t('No Accounts')}</Nothing>
                ) : (
                  <MessageList
                    session={session}
                    rows={rows}
                    now={now}
                    here={controls?.active !== false}
                    width={list}
                  />
                )}
              </Box>
            )}
            {(!single || reads) && (
              <Box
                style={{
                  layout: { ...column.layout, flexGrow: 1, width: px(0), height: pct(100) },
                }}
              >
                {readHead}
                <ReadingPane session={session} now={now} width={room} />
              </Box>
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
              {t('{count} messages', { count: held.ids.length })}
            </Text>
          </Box>
        )}
        <Notices session={session} />
        <AttachmentLook session={session} />
        {settings && <MailSettings session={session} page={settings} height={height} />}
        <MailDialogs session={session} height={height} />
      </Box>
    </PullContext.Provider>
  );
}

/** The window of one letter. */
export function ComposeApp({
  window,
  session,
  draft,
}: {
  readonly window: ProgramWindow;
  readonly session: MailSession;
  readonly draft: string;
}): React.ReactElement | null {
  const [composer] = React.useState(() => session.composers.get(draft));
  if (!composer) return null;
  return <ComposeWindow window={window} session={session} composer={composer} />;
}
