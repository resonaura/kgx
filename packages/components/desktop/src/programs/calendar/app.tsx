/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { insets, pct, px } from '@kgx/ir';
import {
  Box,
  SearchField,
  SidebarLayout,
  Text,
  WindowControls,
  WINDOW_LIGHTS_INSET,
} from '@kgx/ui';
import { BARE, useBackdrop } from '../files.js';
import type { ProgramWindow } from '../host.js';
import { column, HEADER, Tool, Tools } from '../tools.js';
import { useWindowKeys } from '../keys.js';
import { calendarKeys, isForText } from './keys.js';
import type { CalendarSession } from './session.js';
import { Days } from './view/days.js';
import { CalendarDialogs } from './view/dialogs.js';
import { Found } from './view/found.js';
import { Lists } from './view/sidebar.js';
import { useCalendar, useLook } from './view/parts.js';
import { useTranslation } from '../../locale/i18n.js';
import { phraseWords } from '../../locale/phrase.js';

const SIDEBAR = 196;
/** What the days and the tools above them need. */
const DAYS = 560;
const space = <Box style={{ layout: { flexGrow: 1 } }} />;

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
  const library = useCalendar(session);
  const { query, searching } = useLook(session);
  const { problem } = session.store;
  const trouble = React.useSyncExternalStore(problem.subscribe, problem.state, problem.state);
  // Where both have no room, the calendars come beside the days only when they are asked for.
  const narrow = window.width < SIDEBAR + DAYS;
  const [aside, setAside] = React.useState(false);
  React.useEffect(() => setAside(false), [narrow]);
  const sidebar = narrow ? aside : library.preferences.sidebar;
  const { controls } = window;
  const ground = useWindowKeys(window);
  useBackdrop(window, sidebar ? SIDEBAR : 0);
  const buttons = controls && <WindowControls {...controls} />;

  const toggle = (
    <Tool
      label={sidebar ? t('Hide Calendars') : t('Show Calendars')}
      icon="panel-left"
      action={() => (narrow ? setAside(!aside) : session.prefer({ sidebar: !sidebar }))}
    />
  );

  return (
    <Box
      dataKind="calendar-app"
      boxRef={ground}
      tabIndex={-1}
      onKeyDown={(event) => {
        if (calendarKeys(session, event)) event.preventDefault();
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
            <Box
              onKeyDown={(event) => {
                if (isForText(event)) event.stopPropagation();
              }}
              style={{ layout: { flexShrink: 1, minWidth: px(90) } }}
            >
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
              <Days session={session} />
            </Box>
          ) : (
            <Found session={session} />
          )}
        </Box>
      </SidebarLayout>
      <CalendarDialogs session={session} height={window.height} />
    </Box>
  );
}
