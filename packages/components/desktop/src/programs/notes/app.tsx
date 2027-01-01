/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { colorToken, insets, pct, px, SolidMaterial } from '@kgx/ir';
import type { HostKeyEvent } from '@kgx/host';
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
import { TRASH } from './library/types.js';
import { placeName } from './library/view.js';
import {
  listMenu,
  noteMenu,
  recentMenu,
  shareMenu,
  startFind,
  startSearch,
  zoom,
} from './menus.js';
import type { NotesSession } from './session.js';
import { insertTable, setKind } from './text/style.js';
import { Dialogs } from './view/dialogs.js';
import { FormatTool } from './view/format.js';
import { Files, Gallery } from './view/gallery.js';
import { NoteList } from './view/list.js';
import { NotePane } from './view/note.js';
import { column, HEADER, MenuTool, Tool, Tools, useLibrary, useView } from './view/parts.js';
import { Places } from './view/sidebar.js';
import { useTranslation, useLocalize } from '../../locale/i18n.js';
import { phraseWords } from '../../locale/phrase.js';

const SIDEBAR = 200;
const LIST = 246;
/** What the tools over a note need. In less, those for its text are in the menu. */
const TOOLS = 450;

const header = {
  display: 'flex',
  direction: 'row',
  alignItems: 'center',
  gap: px(8),
  height: px(HEADER),
  flexShrink: 0,
  width: pct(100),
} as const;
const space = <Box style={{ layout: { flexGrow: 1 } }} />;

/** Keys of the whole window. The text takes its own ones before. */
function windowKeys(session: NotesSession, event: HostKeyEvent): boolean {
  if (!(event.metaKey || event.ctrlKey) || event.altKey) return false;
  const key = event.key.toLowerCase();
  if (key === 'n') {
    if (event.shiftKey) session.set({ dialog: { kind: 'folder' } });
    else session.create();
  } else if (key === 'f') {
    if (event.shiftKey) startSearch(session);
    else if (session.writer()) startFind(session);
  } else if (key === 'g') session.findNext(event.shiftKey ? -1 : 1);
  else if (key === 'k') session.set({ dialog: { kind: 'link' } });
  else if (key === 'p' && session.host.print) session.print();
  else if (key === ',') session.set({ dialog: { kind: 'settings' } });
  else if (key === '=' || key === '+') zoom(session, 1);
  else if (key === '-') zoom(session, -1);
  else if (key === '0') zoom(session, 0);
  else return false;
  return true;
}

function NoteTools({
  session,
  few,
}: {
  readonly session: NotesSession;
  /** There is no room for all: some are in the menu instead. */
  readonly few: boolean;
}) {
  const t = useTranslation();
  const { query, searching, place } = useView(session);
  const note = session.note();
  const usable = session.writer() !== null && note?.deleted === undefined;
  const act = (change: Parameters<NotesSession['act']>[0]) =>
    usable ? () => session.act(change) : undefined;
  const texts = [
    {
      label: t('Checklist'),
      icon: 'checklist',
      keys: 'Meta+Shift+L',
      action: act((now) => setKind(now, 'check')),
    },
    { label: t('Table'), icon: 'table', action: act(insertTable) },
    {
      label: t('Attach File'),
      icon: 'paperclip',
      action: usable ? () => void session.chooseFiles() : undefined,
    },
  ] as const;
  return (
    <>
      <Tools>
        <Tool
          label={t('New Note')}
          icon="compose"
          keys="Meta+N"
          action={place === TRASH ? undefined : () => session.create()}
        />
      </Tools>
      {space}
      <Tools>
        <FormatTool session={session} />
        {!few && texts.map((tool) => <Tool key={tool.label} {...tool} />)}
      </Tools>
      {space}
      {note && (
        <Tools>
          {session.writer() && (
            <MenuTool label={t('Share')} icon="share" items={shareMenu(session)} />
          )}
          <MenuTool
            label={t('Note Options')}
            icon="more-horizontal"
            items={[
              ...(few
                ? [
                    ...texts.map(({ label, action }) => ({
                      label,
                      disabled: !action,
                      onSelect: action,
                    })),
                    'separator' as const,
                  ]
                : []),
              ...noteMenu(session, note),
              'separator',
              { label: t('Find in Note…'), shortcut: '⌘F', onSelect: () => startFind(session) },
              { label: t('Recent Notes'), submenu: recentMenu(session) },
            ]}
          />
        </Tools>
      )}
      <SearchField
        key={searching}
        autoFocus={searching > 0}
        aria-label={t('Search Notes')}
        placeholder={t('Search')}
        value={query}
        onChange={(next) => session.set({ query: next, files: false, reading: false })}
        style={{ layout: { width: px(150), flexShrink: 1, minWidth: px(90) } }}
      />
    </>
  );
}

/**
 * Notes in folders, with styles, lists, tables, files and locks. Everything stays on this
 * computer. The window keeps its state in the session, so another picture of it shows the same.
 */
export function NotesApp({
  window,
  session,
}: {
  readonly window: ProgramWindow;
  readonly session: NotesSession;
}): React.ReactElement {
  const localize = useLocalize();
  const t = useTranslation();
  const library = useLibrary(session);
  const view = useView(session);
  const { problem } = session.store;
  const trouble = React.useSyncExternalStore(problem.subscribe, problem.state, problem.state);
  const [here, setHere] = React.useState<'places' | 'list' | 'text'>('list');
  const { gallery, counts } = library.preferences;
  // Where three columns have no room, the folders take the place of the list for a while.
  const narrow = window.width < SIDEBAR + LIST + TOOLS;
  const [aside, setAside] = React.useState(false);
  React.useEffect(() => setAside(false), [narrow, view.place, view.files]);
  const sidebar = narrow ? aside : library.preferences.sidebar;
  const { controls } = window;
  useBackdrop(window, sidebar ? SIDEBAR : 0);
  const windowActive = controls?.active ?? true;
  React.useEffect(() => {
    session.sync.setActive(windowActive);
  }, [session, windowActive]);
  React.useEffect(() => {
    if (typeof document === 'undefined' || typeof document.addEventListener !== 'function') return;
    const onVis = (): void => session.sync.setActive(document.visibilityState === 'visible');
    document.addEventListener('visibilitychange', onVis);
    return () => document.removeEventListener('visibilitychange', onVis);
  }, [session]);
  const count = session.listed().length;
  const wide = view.files || (gallery && !view.reading);
  const buttons = controls && <WindowControls {...controls} />;

  const title = (
    <Box style={{ layout: { minWidth: px(0), flexShrink: 1 } }}>
      <Text size={14} weight={700} tone="primary" style={{ typography: { truncate: true } }}>
        {view.files ? t('Attachments') : placeName(library, view.place, localize)}
      </Text>
      {counts && !view.files && (
        <Text size={11} tone="muted" role="status" style={{ typography: { truncate: true } }}>
          {count === 1 ? t('1 note') : t('{count} notes', { count })}
        </Text>
      )}
    </Box>
  );
  const folders = (
    <Tool
      label={sidebar ? t('Hide Folders') : t('Show Folders')}
      icon="panel-left"
      action={() => (narrow ? setAside(!aside) : session.prefer({ sidebar: !sidebar }))}
    />
  );
  const options = (
    <Tools>
      <MenuTool label={t('List Options')} icon="list-filter" items={listMenu(session)} />
    </Tools>
  );
  const lead = (
    <>
      {!sidebar && buttons}
      {!sidebar && <Tools>{folders}</Tools>}
      {gallery && view.reading && !view.files && (
        <Tools>
          <Tool
            label={t('Back to Gallery')}
            icon="chevron-left"
            action={() => session.set({ reading: false })}
          />
        </Tools>
      )}
      {title}
    </>
  );
  const listed = !wide && !gallery && !(narrow && aside);
  const room = window.width - (sidebar ? SIDEBAR : 0) - (listed ? LIST : 0);

  return (
    <Box
      dataKind="notes"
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
                ariaLabel: 'Folders',
                backdrop: window.backdrop !== undefined,
                header: (
                  <Box style={{ layout: { ...header, height: px(36) } }}>
                    {buttons}
                    {space}
                    <Tools>
                      <Tool
                        label={t('New Folder')}
                        icon="folder-plus"
                        keys="Meta+Shift+N"
                        action={() => session.set({ dialog: { kind: 'folder' } })}
                      />
                      {folders}
                    </Tools>
                  </Box>
                ),
                children: (
                  <Places
                    session={session}
                    here={here === 'places'}
                    onHere={() => setHere('places')}
                  />
                ),
              },
            }
          : {})}
      >
        <Box
          style={{
            layout: {
              display: 'flex',
              direction: 'row',
              alignItems: 'stretch',
              flexGrow: 1,
              minHeight: px(0),
              width: pct(100),
            },
          }}
        >
          {listed && (
            <Box
              style={{
                layout: { ...column.layout, width: px(LIST), flexShrink: 0 },
                material: new SolidMaterial(colorToken('textPrimary', 0.035)),
                border: {
                  width: 0,
                  style: 'solid',
                  color: colorToken('borderSubtle'),
                  sides: { right: { width: 1, color: colorToken('borderSubtle') } },
                },
              }}
            >
              <Box
                style={{
                  layout: {
                    ...header,
                    padding: insets(0, 10, 0, sidebar ? 14 : WINDOW_LIGHTS_INSET),
                  },
                }}
              >
                {lead}
                {space}
                {options}
              </Box>
              <NoteList session={session} here={here === 'list'} onHere={() => setHere('list')} />
            </Box>
          )}
          <Box style={{ layout: { ...column.layout, flexGrow: 1, width: px(0) } }}>
            <Box
              style={{
                layout: {
                  ...header,
                  padding: insets(0, 14, 0, listed || sidebar ? 12 : WINDOW_LIGHTS_INSET),
                },
              }}
            >
              {!listed && lead}
              {!listed && options}
              <NoteTools session={session} few={room < TOOLS} />
            </Box>
            {trouble !== null && (
              <Box role="alert" style={{ layout: { padding: insets(4, 28) } }}>
                <Text size={12} tone="critical">
                  {phraseWords(trouble, t)}
                </Text>
              </Box>
            )}
            {view.files ? (
              <Files session={session} />
            ) : wide ? (
              <Gallery session={session} />
            ) : (
              <NotePane session={session} onHere={() => setHere('text')} />
            )}
          </Box>
        </Box>
      </SidebarLayout>
      <Dialogs session={session} />
    </Box>
  );
}
