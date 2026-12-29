/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { insets, pct, px } from '@kgx/ir';
import type { HostKeyEvent } from '@kgx/host';
import { Box, Row, SidebarLayout, WindowControls, WINDOW_LIGHTS_INSET } from '@kgx/ui';
import { useTranslation } from '../../locale/i18n.js';
import { systemLocale, useSystemTimeLocale } from '../../locale/system.js';
import { BARE, useBackdrop } from '../files.js';
import type { ProgramWindow } from '../host.js';
import { useWindowKeys } from '../keys.js';
import { column, HEADER, Tool, Tools } from '../tools.js';
import { SIGNS } from './icons.js';
import { PLACES } from './library/types.js';
import { recordingsIn } from './library/view.js';
import { startSearch } from './menus.js';
import type { VoiceSession } from './session.js';
import { VoiceDialogs } from './view/dialogs.js';
import { useLook, useVoice } from './view/drawing.js';
import { VoiceSidebar } from './view/sidebar.js';
import { Stage } from './view/stage.js';

const SIDEBAR = 256;
/** What the wave and the buttons under it need. */
const BODY = 400;

function windowKeys(session: VoiceSession, event: HostKeyEvent): boolean {
  const { taking, editing, selection, query } = session.view.state();
  const recording = session.current();
  if (event.metaKey || event.ctrlKey) {
    if (event.altKey) return false;
    const key = event.key.toLowerCase();
    const place = PLACES[Number(key) - 1];
    if (place) session.go(place);
    else if (key === 'n' && event.shiftKey)
      session.set({ dialog: { kind: 'folder', folder: null } });
    else if (key === 'n') void session.record();
    else if (key === 'f') startSearch(session);
    else if (key === 'z') (event.shiftKey ? session.redo : session.undo)();
    else if (key === 'd' && recording) void session.shelf.duplicate(recording.id);
    else if (key === 'e' && recording)
      session.set({ dialog: { kind: 'export', recording: recording.id } });
    else return false;
    return true;
  }
  switch (event.key) {
    case ' ':
      if (taking === 'yes') void session.pause();
      else session.toggle();
      return true;
    case 'Escape':
      if (selection) session.select(null);
      else if (taking !== 'no') void session.done();
      else if (editing) void session.endEditing(false);
      else if (query !== '') session.set({ query: '' });
      else return false;
      return true;
    case 'ArrowLeft':
    case 'ArrowRight':
      session.skip(event.key === 'ArrowLeft' ? -1 : 1);
      return true;
    case 'ArrowDown':
    case 'ArrowUp': {
      if (taking !== 'no' || editing) return false;
      const row = recordingsIn(session.library, session.library.preferences.place, query);
      const at = row.findIndex(({ id }) => id === recording?.id);
      const next = row[event.key === 'ArrowDown' ? at + 1 : Math.max(0, at - 1)];
      if (next) session.choose(next.id);
      return true;
    }
    case 'Backspace':
    case 'Delete':
      if (editing && selection) session.cut();
      else if (recording && taking === 'no' && !editing) session.shelf.remove([recording.id]);
      else return false;
      return true;
    default:
      return false;
  }
}

/** Records the voice, plays it, cuts it and writes down what was said. */
export function VoiceApp({
  window,
  session,
}: {
  readonly window: ProgramWindow;
  readonly session: VoiceSession;
}): React.ReactElement {
  const t = useTranslation();
  const system = useSystemTimeLocale();
  const { preferences } = useVoice(session);
  const { pane, taking, editing, naming, dialog, tape } = useLook(session);
  const recording = session.current();
  session.language = systemLocale(system);
  React.useEffect(() => {
    void session.show();
    session.shelf.sweep();
  }, [session]);

  const narrow = window.width < SIDEBAR + BODY;
  const [aside, setAside] = React.useState(false);
  React.useEffect(() => setAside(false), [narrow]);
  const sidebar = narrow ? aside : preferences.sidebar;
  useBackdrop(window, sidebar ? SIDEBAR : 0);
  // A field that is gone leaves the keys to the window; one that comes takes them itself.
  const field = naming !== null || dialog !== null;
  const fields = React.useRef({ open: field, ended: 0 });
  if (fields.current.open !== field)
    fields.current = { open: field, ended: fields.current.ended + (field ? 0 : 1) };
  const ground = useWindowKeys(window, String(fields.current.ended));

  const { controls } = window;
  const buttons = controls && <WindowControls {...controls} />;
  const toggle = (
    <Tool
      label={t(sidebar ? 'Hide Sidebar' : 'Show Sidebar')}
      icon="panel-left"
      action={() => (narrow ? setAside(!aside) : session.prefer({ sidebar: !sidebar }))}
    />
  );
  const idle = recording !== undefined && taking === 'no' && tape !== null;
  const here = idle && recording.deleted === null;
  const width = window.width - (sidebar ? SIDEBAR : 0);

  return (
    <Box
      boxRef={ground}
      dataKind="voice-app"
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
                ariaLabel: t('Recordings'),
                backdrop: window.backdrop !== undefined,
                header: (
                  <Row justify="between" align="center" style={{ layout: { height: px(36) } }}>
                    {buttons}
                    <Tools>{toggle}</Tools>
                  </Row>
                ),
                children: <VoiceSidebar session={session} />,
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
                padding: insets(0, 14, 0, sidebar ? 18 : WINDOW_LIGHTS_INSET),
              },
            }}
          >
            {!sidebar && buttons}
            {!sidebar && <Tools>{toggle}</Tools>}
            <Box style={{ layout: { flexGrow: 1 } }} />
            {editing ? (
              <Tools>
                <Tool
                  label={t('Undo')}
                  icon="undo"
                  keys="Meta+Z"
                  action={session.canUndo() ? session.undo : undefined}
                />
                <Tool
                  label={t('Redo')}
                  icon="redo"
                  keys="Meta+Shift+Z"
                  action={session.canRedo() ? session.redo : undefined}
                />
              </Tools>
            ) : (
              <>
                <Tools>
                  <Tool
                    label={t('Waveform')}
                    icon={SIGNS.wave}
                    on={pane === 'wave'}
                    action={recording ? () => session.set({ pane: 'wave' }) : undefined}
                  />
                  <Tool
                    label={t('Transcript')}
                    icon={SIGNS.words}
                    on={pane === 'words'}
                    action={recording ? () => session.set({ pane: 'words' }) : undefined}
                  />
                </Tools>
                <Tools>
                  <Tool
                    label={t(recording?.favorite ? 'Unfavorite' : 'Favorite')}
                    icon={recording?.favorite ? SIGNS.starred : SIGNS.star}
                    action={
                      here
                        ? () => session.change(recording.id, { favorite: !recording.favorite })
                        : undefined
                    }
                  />
                  <Tool
                    label={t('Edit Recording')}
                    icon={SIGNS.edit}
                    action={here ? () => session.startEditing() : undefined}
                  />
                  <Tool
                    label={t('Export Recording')}
                    icon={SIGNS.out}
                    keys="Meta+E"
                    action={
                      here
                        ? () => session.set({ dialog: { kind: 'export', recording: recording.id } })
                        : undefined
                    }
                  />
                  <Tool
                    label={t('Delete')}
                    icon={SIGNS.bin}
                    action={idle ? () => session.shelf.remove([recording.id]) : undefined}
                  />
                </Tools>
              </>
            )}
          </Box>
          <Stage
            session={session}
            recording={recording}
            width={width}
            height={window.height - HEADER}
          />
        </Box>
      </SidebarLayout>
      <VoiceDialogs session={session} />
    </Box>
  );
}
