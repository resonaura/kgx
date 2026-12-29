/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import type { HostKeyEvent } from '@kgx/host';
import { colorToken, insets, pct, px } from '@kgx/ir';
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
import { column, HEADER, MenuTool, Tool, Tools } from '../tools.js';
import { SECTION_NAMES } from './names.js';
import type { InfoSession } from './session.js';
import { SIGNS } from './signs.js';
import { Facts } from './view/facts.js';
import { Items } from './view/items.js';
import { useLook, useWords } from './view/parts.js';
import { InfoTree } from './view/tree.js';
import type { Words } from './words.js';

const SIDEBAR = 210;
const BODY = 380;
/** Neither the table nor what is under it may be lower. */
const LEAST = 90;

function press(session: InfoSession, words: Words, event: HostKeyEvent): boolean {
  const key = event.key.toLowerCase();
  if (!event.metaKey && !event.ctrlKey) {
    if (event.key === 'ArrowDown') session.step(1);
    else if (event.key === 'ArrowUp') session.step(-1);
    else return false;
    return true;
  }
  if (event.altKey) {
    if (key !== 's' && key !== 'ß') return false;
    session.set({ sidebar: !session.view.state().sidebar });
    return true;
  }
  if (key === 'r') session.refresh();
  else if (key === 'c') session.copy(words);
  else if (key === 's' && session.host.save)
    void session.export(event.shiftKey ? 'text' : 'data', words);
  else return false;
  return true;
}

/** What the computer is made of and what is on it, section by section. */
export function InfoApp({
  window,
  session,
}: {
  readonly window: ProgramWindow;
  readonly session: InfoSession;
}): React.ReactElement {
  const t = useTranslation();
  const words = useWords();
  const look = useLook(session);
  const { section } = look;
  const narrow = window.width < SIDEBAR + BODY;
  const [aside, setAside] = React.useState(false);
  React.useEffect(() => setAside(false), [narrow, section]);
  const sidebar = narrow ? aside : look.sidebar;
  useBackdrop(window, sidebar ? SIDEBAR : 0);
  const ground = useWindowKeys(window, section);
  React.useEffect(() => session.want(section), [session, section]);

  const width = window.width - (sidebar ? SIDEBAR : 0);
  const { table, item } = session;
  const list = table && (table.items.length > 1 || table.columns !== undefined);
  const room = window.height - HEADER;
  const high = Math.max(LEAST, Math.min(look.table, room - LEAST));

  /** Whether the edge between the two is in the hand, and where the hand was. */
  const pulled = React.useRef<number | null | undefined>(undefined);
  const buttons = window.controls && <WindowControls {...window.controls} />;
  const toggle = (
    <Tool
      label={t(sidebar ? 'Hide Sidebar' : 'Show Sidebar')}
      icon="panel-left"
      action={() => (narrow ? setAside(!aside) : session.set({ sidebar: !sidebar }))}
    />
  );
  const said = look.trouble ?? (table?.items.length === 0 ? table.note : undefined);
  return (
    <Box
      boxRef={ground}
      dataKind="sysinfo-app"
      tabIndex={0}
      onKeyDown={(event) => {
        if (!press(session, words, event)) return;
        event.preventDefault();
        event.stopPropagation();
      }}
      // Only what has heard the press is told of the moves that follow.
      onPointerDownEvent={() => undefined}
      onPointerMoveEvent={({ clientY }) => {
        const { current } = pulled;
        if (current === undefined) return;
        if (current !== null)
          session.set({ table: Math.max(LEAST, Math.min(room - LEAST, high + clientY - current)) });
        pulled.current = clientY;
      }}
      onPointerUpEvent={() => (pulled.current = undefined)}
      onPointerCancel={() => (pulled.current = undefined)}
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
                ariaLabel: t('System Information'),
                backdrop: window.backdrop !== undefined,
                header: (
                  <Row justify="between" align="center" style={{ layout: { height: px(36) } }}>
                    {buttons}
                    <Tools>{toggle}</Tools>
                  </Row>
                ),
                children: <InfoTree session={session} />,
              },
            }
          : {})}
      >
        <Box style={{ layout: { ...column.layout, flexGrow: 1, width: pct(100) } }}>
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
                padding: insets(0, 14, 0, sidebar ? 20 : WINDOW_LIGHTS_INSET),
              },
            }}
          >
            {!sidebar && buttons}
            {!sidebar && <Tools>{toggle}</Tools>}
            <Text
              size={15}
              weight={600}
              style={{ layout: { flexGrow: 1, width: px(0) }, typography: { truncate: true } }}
            >
              {t(SECTION_NAMES[section])}
            </Text>
            <Tools>
              <Tool
                label={t('Refresh Information')}
                icon={SIGNS.refresh}
                keys="Meta+R"
                action={() => session.refresh()}
              />
              {session.host.save && (
                <MenuTool
                  label={t('Export System Report…')}
                  icon={SIGNS.export}
                  items={[
                    {
                      label: 'Export System Report…',
                      disabled: look.exporting,
                      onSelect: () => void session.export('data', words),
                    },
                    {
                      label: 'Export as Plain Text…',
                      disabled: look.exporting,
                      onSelect: () => void session.export('text', words),
                    },
                  ]}
                />
              )}
            </Tools>
            {list && (
              <Box
                // Letters are no commands while one writes.
                onKeyDown={(event) => event.stopPropagation()}
                style={{ layout: { width: px(Math.max(110, Math.min(200, width - 300))) } }}
              >
                <SearchField
                  aria-label={t('Search')}
                  placeholder={t('Search')}
                  value={look.query}
                  onChange={(query) => session.set({ query, item: null })}
                  style={{ layout: { width: pct(100) } }}
                />
              </Box>
            )}
          </Box>
          {list && <Items session={session} width={width} height={high} />}
          {list && (
            <Box
              onPointerDownEvent={() => (pulled.current = null)}
              style={{
                layout: { width: pct(100), height: px(7), flexShrink: 0 },
                cursor: 'ns-resize',
                border: {
                  width: 0,
                  color: colorToken('border'),
                  sides: { top: { width: 1, color: colorToken('border') } },
                },
              }}
            />
          )}
          {item && said === undefined ? (
            <Facts key={`${section} ${item.id}`} item={item} width={width} />
          ) : (
            <Box
              role="status"
              style={{
                layout: {
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  flexGrow: 1,
                  padding: insets(0, 40),
                },
              }}
            >
              <Text size={13} tone="secondary" style={{ typography: { align: 'center' } }}>
                {!table
                  ? t('Gathering Information…')
                  : said === undefined
                    ? t('Nothing Found')
                    : phraseWords(said, t)}
              </Text>
            </Box>
          )}
        </Box>
      </SidebarLayout>
    </Box>
  );
}
