/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import type { HostKeyEvent } from '@kgx/host';
import { insets, pct, px } from '@kgx/ir';
import {
  Box,
  Row,
  SearchField,
  SidebarLayout,
  Text,
  WindowControls,
  WINDOW_LIGHTS_INSET,
} from '@kgx/ui';
import { useTranslation } from '../../locale/i18n.js';
import { phraseWords } from '../../locale/phrase.js';
import { BARE, useBackdrop } from '../files.js';
import type { ProgramWindow } from '../host.js';
import { useWindowKeys } from '../keys.js';
import { column, HEADER, Tool, Tools } from '../tools.js';
import type { ConsoleSession } from './session.js';
import { SIGNS } from './signs.js';
import { Details } from './view/details.js';
import { Filters } from './view/filters.js';
import { useLook } from './view/parts.js';
import { Reports } from './view/reports.js';
import { ConsoleSidebar } from './view/sidebar.js';
import { LogTable } from './view/table.js';

const SIDEBAR = 200;
const BODY = 430;
const LEAST = 110;
/** What is left of the table under the highest drawer. */
const TABLE = 190;

function press(session: ConsoleSession, event: HostKeyEvent): boolean {
  const key = event.key.toLowerCase();
  const look = session.view.state();
  if (!event.metaKey && !event.ctrlKey) {
    if (look.place !== 'device') return false;
    if (event.key === 'ArrowDown') session.step(1);
    else if (event.key === 'ArrowUp') session.step(-1);
    else if (event.key === 'Escape' && look.line !== null) session.set({ line: null });
    else return false;
    return true;
  }
  if (event.altKey) {
    if (key === 'p' || key === 'π') session.toggle();
    else if (key === 's' || key === 'ß') session.set({ sidebar: !look.sidebar });
    else return false;
    return true;
  }
  if (key === 'c' && session.line) session.copy(session.line);
  else if (key === 'k' && look.place === 'device') session.clear();
  else if (key === 's' && session.host.save) session.attempt(() => session.share());
  else if (key === 'r' && session.report?.path) session.host.reveal?.(session.report.path);
  else return false;
  return true;
}

/** What the computer and its programs say of their work, and the reports of what went wrong. */
export function ConsoleApp({
  window,
  session,
}: {
  readonly window: ProgramWindow;
  readonly session: ConsoleSession;
}): React.ReactElement {
  const t = useTranslation();
  const look = useLook(session);
  const narrow = window.width < SIDEBAR + BODY;
  const [aside, setAside] = React.useState(false);
  React.useEffect(() => setAside(false), [narrow, look.place]);
  const sidebar = narrow ? aside : look.sidebar;
  useBackdrop(window, sidebar ? SIDEBAR : 0);
  const ground = useWindowKeys(window, look.place);
  const width = window.width - (sidebar ? SIDEBAR : 0);
  const live = look.place === 'device';
  const line = live ? session.line : undefined;
  const most = Math.max(LEAST, window.height - HEADER - TABLE);

  /** Whether the edge of the drawer is in the hand, and where the hand was. */
  const pulled = React.useRef<{ readonly y: number | null } | null>(null);
  const buttons = window.controls && <WindowControls {...window.controls} />;
  const toggle = (
    <Tool
      label={t(sidebar ? 'Hide Sidebar' : 'Show Sidebar')}
      icon="panel-left"
      action={() => (narrow ? setAside(!aside) : session.set({ sidebar: !sidebar }))}
    />
  );
  return (
    <Box
      boxRef={ground}
      dataKind="console-app"
      tabIndex={0}
      onKeyDown={(event) => {
        if (!press(session, event)) return;
        event.preventDefault();
        event.stopPropagation();
      }}
      // Only what has heard the press is told of the moves that follow.
      onPointerDownEvent={() => undefined}
      onPointerMoveEvent={({ clientY }) => {
        const { current } = pulled;
        if (!current) return;
        const { drawer } = session.view.state();
        if (current.y !== null)
          session.set({
            drawer: Math.max(LEAST, Math.min(most, drawer + current.y - clientY)),
          });
        pulled.current = { y: clientY };
      }}
      onPointerUpEvent={() => (pulled.current = null)}
      onPointerCancel={() => (pulled.current = null)}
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
                ariaLabel: t('Devices'),
                backdrop: window.backdrop !== undefined,
                header: (
                  <Row justify="between" align="center" style={{ layout: { height: px(36) } }}>
                    {buttons}
                    <Tools>{toggle}</Tools>
                  </Row>
                ),
                children: <ConsoleSidebar session={session} />,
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
                padding: insets(0, 14, 0, sidebar ? 14 : WINDOW_LIGHTS_INSET),
              },
            }}
          >
            {!sidebar && buttons}
            {!sidebar && <Tools>{toggle}</Tools>}
            {live && (
              <Tools>
                <Tool
                  label={t(look.running ? 'logPause' : 'logStart')}
                  icon={look.running ? SIGNS.pause : SIGNS.start}
                  action={() => session.toggle()}
                />
                <Tool label={t('Clear')} icon={SIGNS.clear} action={() => session.clear()} />
                <Tool
                  label={t('Now')}
                  icon={SIGNS.now}
                  on={look.now}
                  action={() => session.set({ now: !look.now })}
                />
                <Tool
                  label={t('logActivities')}
                  icon={SIGNS.activities}
                  on={look.activities}
                  action={() => session.want({ activities: !look.activities })}
                />
                <Tool
                  label={t('Share')}
                  icon={SIGNS.share}
                  action={
                    session.host.save ? () => session.attempt(() => session.share()) : undefined
                  }
                />
              </Tools>
            )}
            <Box style={{ layout: { flexGrow: 1 } }} />
            {live && (
              <Box
                onKeyDown={(event) => {
                  const { query, tokens } = session.view.state();
                  if (event.key === 'Enter') session.keepTyped();
                  else if (event.key === 'Backspace' && query === '' && tokens.length > 0)
                    session.changeToken(tokens.length - 1, null);
                  // The rest is for the field: letters are no commands while one writes.
                  event.stopPropagation();
                }}
                style={{
                  layout: { width: px(Math.max(120, Math.min(230, width - 290))), flexShrink: 1 },
                }}
              >
                <SearchField
                  aria-label={t('Search')}
                  placeholder={t('Search')}
                  value={look.query}
                  onChange={(query) => session.want({ query })}
                  style={{ layout: { width: pct(100) } }}
                />
              </Box>
            )}
          </Box>
          {look.trouble !== null && (
            <Box style={{ layout: { padding: insets(0, 18, 8, 18), flexShrink: 0 } }}>
              <Text size={12} tone="secondary" role="status">
                {phraseWords(look.trouble, t)}
              </Text>
            </Box>
          )}
          {live ? (
            <>
              <Filters session={session} />
              <LogTable session={session} width={width} />
              {line && (
                <Details
                  session={session}
                  line={line}
                  most={most}
                  onPull={() => (pulled.current = { y: null })}
                />
              )}
            </>
          ) : (
            <Reports session={session} width={width} />
          )}
        </Box>
      </SidebarLayout>
    </Box>
  );
}
