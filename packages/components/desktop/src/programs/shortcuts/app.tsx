/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import type { HostKeyEvent } from '@kgx/host';
import { colorToken, corners, insets, pct, px, SolidMaterial } from '@kgx/ir';
import {
  Box,
  KgxIcon,
  Pressable,
  Row,
  SidebarLayout,
  Text,
  TextInput,
  WindowControls,
  WINDOW_LIGHTS_INSET,
} from '@kgx/ui';
import { useTranslation, type Message } from '../../locale/i18n.js';
import { phraseWords } from '../../locale/phrase.js';
import { BARE, useBackdrop } from '../files.js';
import type { ProgramWindow } from '../host.js';
import { useWindowKeys } from '../keys.js';
import { column, HEADER, Tool, Tools } from '../tools.js';
import { GLYPHS } from './glyphs.js';
import { folderOf, type Place } from './library/change.js';
import type { ShortcutsSession } from './session.js';
import { Automations } from './view/automations.js';
import { ShortcutsDialogs } from './view/dialogs.js';
import { Editor } from './view/editor/index.js';
import { Gallery } from './view/gallery.js';
import { ShortcutsGrid } from './view/grid.js';
import { Face, Ring, useLibrary, useLook } from './view/parts.js';
import { RunHistory } from './view/runs.js';
import { ShortcutsSidebar } from './view/sidebar.js';

const SIDEBAR = 220;
const BODY = 380;
const TITLES: Readonly<Record<Exclude<Place, `folder:${string}`>, Message>> = {
  all: 'All Shortcuts',
  share: 'Share Sheet',
  quick: 'Quick Actions',
  menu: 'Menu Bar',
  automations: 'Automations',
  runs: 'Run History',
  gallery: 'Gallery',
};

const known = (place: Place): keyof typeof TITLES =>
  place === 'share' ||
  place === 'quick' ||
  place === 'menu' ||
  place === 'automations' ||
  place === 'runs' ||
  place === 'gallery'
    ? place
    : 'all';

function windowKeys(session: ShortcutsSession, event: HostKeyEvent): boolean {
  const { open, chosen } = session.view.state();
  const id = open ?? chosen;
  if (event.metaKey || event.ctrlKey) {
    if (event.altKey) return false;
    switch (event.key.toLowerCase()) {
      case 'n':
        if (event.shiftKey) session.set({ dialog: { kind: 'folder', folder: null } });
        else session.create();
        return true;
      case 'o':
        void session.import();
        return true;
      case 'r':
        if (id !== null) session.toggle(id);
        return true;
      case 'd':
        if (id !== null) session.duplicate(id);
        return true;
      case 'z':
        if (event.shiftKey) session.redo();
        else session.undo();
        return true;
      case 'f':
        session.set({ open: null, searching: session.view.state().searching + 1 });
        return true;
      default:
        return false;
    }
  }
  if (event.key === 'Escape' && open !== null) {
    session.open(null);
    return true;
  }
  if (open !== null || chosen === null) return false;
  if (event.key === 'Enter') session.open(chosen);
  else if (event.key === 'Backspace' || event.key === 'Delete')
    session.set({ dialog: { kind: 'remove', shortcut: chosen } });
  else if (event.key.startsWith('Arrow')) {
    const shown = session.shown().map((one) => one.id);
    const next =
      shown[
        shown.indexOf(chosen) + (event.key === 'ArrowRight' || event.key === 'ArrowDown' ? 1 : -1)
      ];
    if (next !== undefined) session.set({ chosen: next });
  } else return false;
  return true;
}

/** The big button of the editor: it runs the shortcut, and stops it while it runs. */
function RunButton({
  session,
  id,
}: {
  readonly session: ShortcutsSession;
  readonly id: string;
}): React.ReactElement {
  const t = useTranslation();
  const going = useLook(session).going.get(id);
  const runs = going?.state === 'running';
  const label = t(runs ? 'Stop' : 'Run');
  return (
    <Pressable
      ariaLabel={label}
      title={label}
      ariaKeyShortcuts="Meta+R"
      onActivate={() => session.toggle(id)}
      style={{
        layout: {
          position: 'relative',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          width: px(34),
          height: px(34),
          flexShrink: 0,
        },
        corners: corners(17, 'round'),
        material: new SolidMaterial(colorToken('accent', runs ? 0.2 : 1)),
      }}
    >
      {runs && (
        <Box
          style={{
            layout: { position: 'absolute', inset: { left: px(2), top: px(2) } },
            pointerEvents: 'none',
          }}
        >
          <Ring share={going.share} />
        </Box>
      )}
      <KgxIcon
        icon={GLYPHS[runs ? 'stop' : 'play']}
        size={runs ? 14 : 19}
        color={colorToken(runs ? 'textPrimary' : 'accentForeground')}
      />
    </Pressable>
  );
}

/** Things that one would do again and again, done by one press. */
export function ShortcutsApp({
  window,
  session,
}: {
  readonly window: ProgramWindow;
  readonly session: ShortcutsSession;
}): React.ReactElement {
  const t = useTranslation();
  const { folders } = useLibrary(session);
  const { dialog, open, place, query, trouble, panel } = useLook(session);
  React.useEffect(() => session.greet(), [session]);
  const shortcut = session.shortcut(open);

  const narrow = window.width < SIDEBAR + BODY;
  const [aside, setAside] = React.useState(false);
  const [wide, setWide] = React.useState(true);
  React.useEffect(() => setAside(false), [narrow, place, open]);
  // The editor has a library of its own beside it, so a small window has no room for both.
  const tight = shortcut !== undefined && window.width < SIDEBAR + 640;
  const sidebar = narrow || tight ? aside : wide;
  useBackdrop(window, sidebar ? SIDEBAR : 0);
  const field = dialog !== null;
  const fields = React.useRef({ open: field, ended: 0 });
  if (fields.current.open !== field)
    fields.current = { open: field, ended: fields.current.ended + (field ? 0 : 1) };
  const ground = useWindowKeys(window, `${fields.current.ended} ${open ?? ''}`);

  const { controls } = window;
  const buttons = controls && <WindowControls {...controls} />;
  const toggle = (
    <Tool
      label={t(sidebar ? 'Hide Sidebar' : 'Show Sidebar')}
      icon="panel-left"
      action={() => (narrow || tight ? setAside(!aside) : setWide(!wide))}
    />
  );
  const width = window.width - (sidebar ? SIDEBAR : 0);
  const folder = folderOf(place);
  const title =
    query.trim() !== ''
      ? t('Results')
      : folder !== null
        ? (folders.find(({ id }) => id === folder)?.name ?? '')
        : t(TITLES[known(place)]);

  return (
    <Box
      boxRef={ground}
      dataKind="shortcuts-app"
      tabIndex={0}
      onKeyDown={(event) => {
        if (!windowKeys(session, event)) return;
        event.preventDefault();
        event.stopPropagation();
      }}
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
                ariaLabel: t('Shortcuts'),
                backdrop: window.backdrop !== undefined,
                header: (
                  <Row justify="between" align="center" style={{ layout: { height: px(36) } }}>
                    {buttons}
                    <Tools>{toggle}</Tools>
                  </Row>
                ),
                children: <ShortcutsSidebar session={session} />,
              },
            }
          : {})}
      >
        <Box
          style={{
            layout: {
              ...column.layout,
              position: 'relative',
              flexGrow: 1,
              width: pct(100),
              height: px(window.height),
            },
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
                padding: insets(0, 14, 0, sidebar ? 18 : WINDOW_LIGHTS_INSET),
              },
            }}
          >
            {!sidebar && buttons}
            {!sidebar && <Tools>{toggle}</Tools>}
            {shortcut ? (
              <>
                <Tools>
                  <Tool label={t('Back')} icon="chevron-left" action={() => session.open(null)} />
                </Tools>
                <Pressable
                  ariaLabel={t('Icon and Colour…')}
                  onActivate={() =>
                    session.set({ dialog: { kind: 'look', shortcut: shortcut.id } })
                  }
                >
                  <Face glyph={shortcut.glyph} hue={shortcut.hue} size={26} />
                </Pressable>
                <TextInput
                  key={shortcut.id}
                  ariaLabel={t('Name')}
                  value={shortcut.name}
                  onChange={(name) => session.change(shortcut.id, { name: name.slice(0, 200) })}
                  onBlur={() => {
                    if (shortcut.name.trim() === '')
                      session.change(shortcut.id, { name: t('New Shortcut') });
                  }}
                  style={{
                    layout: { flexGrow: 1, width: px(0), height: px(30) },
                    typography: { size: 15, weight: 600 },
                  }}
                />
                <Tools>
                  <Tool
                    label={t('Undo')}
                    icon="undo"
                    keys="Meta+Z"
                    action={session.canUndo ? () => session.undo() : undefined}
                  />
                  <Tool
                    label={t('Redo')}
                    icon="redo"
                    keys="Shift+Meta+Z"
                    action={session.canRedo ? () => session.redo() : undefined}
                  />
                  <Tool
                    label={t('Details')}
                    icon="info"
                    on={panel === 'details'}
                    action={() =>
                      session.set({ panel: panel === 'details' ? 'actions' : 'details' })
                    }
                  />
                </Tools>
                <RunButton session={session} id={shortcut.id} />
              </>
            ) : (
              <>
                <Text
                  size={15}
                  weight={700}
                  role="heading"
                  style={{ layout: { flexGrow: 1, width: px(0) }, typography: { truncate: true } }}
                >
                  {title}
                </Text>
                <Tools>
                  <Tool
                    label={t(place === 'automations' ? 'New Automation…' : 'New Shortcut')}
                    icon="plus"
                    keys="Meta+N"
                    action={() =>
                      place === 'automations'
                        ? session.set({ dialog: { kind: 'automation', automation: null } })
                        : void session.create()
                    }
                  />
                </Tools>
              </>
            )}
          </Box>
          {trouble !== null && dialog === null && (
            <Row
              align="center"
              gapPx={8}
              role="alert"
              style={{
                layout: { padding: insets(6, 20) },
                material: new SolidMaterial(colorToken('hueRed', 0.12)),
              }}
            >
              <Text size={12.5} style={{ layout: { flexGrow: 1, width: px(0) } }}>
                {phraseWords(trouble, t)}
              </Text>
              <Tool label={t('Close')} icon="x" action={() => session.set({ trouble: null })} />
            </Row>
          )}
          {shortcut ? (
            <Editor key={shortcut.id} session={session} shortcut={shortcut} width={width} />
          ) : query === '' && place === 'automations' ? (
            <Automations session={session} />
          ) : query === '' && place === 'runs' ? (
            <RunHistory session={session} />
          ) : query === '' && place === 'gallery' ? (
            <Gallery session={session} width={width} />
          ) : (
            <ShortcutsGrid session={session} width={width} />
          )}
        </Box>
      </SidebarLayout>
      <ShortcutsDialogs session={session} within={window.height} />
    </Box>
  );
}
