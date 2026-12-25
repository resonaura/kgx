/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { homedir } from 'node:os';
import { join } from 'node:path';
import * as React from 'react';
import { Themed, type SettingsPort, createValue } from '@kgx/desktop';
import {
  Calculator,
  Calendar,
  Clock,
  EditorApp,
  EditorSession,
  FilesApp,
  firstEvents,
  firstNotes,
  NO_SUM,
  NotesApp,
  NotesSession,
  openNotes,
  openWeather,
  Photos,
  PROGRAMS,
  SettingsApp,
  ViewerApp,
  ViewerSession,
  WeatherApp,
  type ProgramWindow,
} from '@kgx/desktop/programs';
import { DBusConnection } from '@kgx/platform-desktop';
import { openWindow, openWindows, useWindowSize } from '@kgx/react';
import { KGX_CONTENT_HOST } from '@kgx/renderer-native';
import { mizu } from '@kgx/theme-mizu';
import { Box, KgxUiProvider } from '@kgx/ui';
import { colorToken, insets, SolidMaterial } from '@kgx/ir';
import { dataFolders } from '../apps/folders.js';
import { activate, answer } from '../services/activation.js';
import { openSettings } from '../services/settings.js';
import { openStore } from '../services/store.js';
import { openDisk } from './disk.js';
import { createEditorHost } from './editor.js';
import { appIdOf, EDITOR, FILES, NOTES, VIEWER, WAIT, WEATHER } from './names.js';
import { createNotesHost } from './notes.js';
import { createNodeMediaBridge } from './viewer.js';

const [name = ''] = process.argv.slice(2);
const report = (message: string): void => console.error(`yuzuos ${name}: ${message}`);
const program = PROGRAMS.find(({ id }) => id === name);
if (!program) {
  report(`There is no such program. There are: ${PROGRAMS.map(({ id }) => id).join(', ')}.`);
  process.exit(2);
}
const appId = appIdOf(program.id);

const bus = await DBusConnection.session({ ...process.env }).catch((error: unknown) => {
  report(`Session bus: ${String(error)}`);
  return null;
});
const settings = await openSettings(bus, report);

const home = process.env.HOME ?? homedir();
const [data = join(home, '.local/share')] = dataFolders(process.env);
const PLACES = [
  {
    title: 'Favourites',
    items: [
      { id: home, label: 'Home', icon: 'home' },
      { id: join(home, 'Desktop'), label: 'Desktop', icon: 'monitor' },
      { id: join(home, 'Documents'), label: 'Documents', icon: 'file' },
      { id: join(home, 'Downloads'), label: 'Downloads', icon: 'download' },
      { id: join(home, 'Music'), label: 'Music', icon: 'music' },
      { id: join(home, 'Pictures'), label: 'Pictures', icon: 'image' },
      { id: join(home, 'Videos'), label: 'Videos', icon: 'film' },
    ],
  },
  {
    title: 'Locations',
    muted: true,
    items: [
      { id: '/', label: 'Computer', icon: 'hard-drive' },
      { id: join(data, 'Trash/files'), label: 'Trash', icon: 'trash' },
    ],
  },
];

/** The shell draws the title and the buttons around the window of a program. */
function useFrame(): ProgramWindow {
  const { height } = useWindowSize();
  return { height };
}

function notify(): void {
  bus
    ?.call({
      destination: 'org.freedesktop.Notifications',
      path: '/org/freedesktop/Notifications',
      interface: 'org.freedesktop.Notifications',
      member: 'Notify',
      signature: 'susssasa{sv}i',
      body: ['Settings', 0, '', 'Tea is ready', 'Four minutes have passed.', [], new Map(), -1],
    })
    .catch((error: unknown) => report(String(error)));
}

/** The notes of this person. Only one process has them open, so none writes over another. */
const notes =
  appId === NOTES
    ? new NotesSession(
        openNotes(openStore(join(data, 'yuzuos/notes.json'), report), firstNotes),
        createNotesHost({
          window: () => openWindows().at(-1)?.renderer ?? null,
          folder: join(home, 'Downloads'),
          report,
        }),
      )
    : null;
const editor =
  appId === EDITOR
    ? new EditorSession(
        createEditorHost({
          window: () => openWindows().at(-1)?.renderer ?? null,
          home,
          folder: join(home, 'Documents'),
          report,
        }),
        openStore(join(data, 'yuzuos/editor.json'), report),
      )
    : null;
if (editor) {
  const fileArgs = process.argv.slice(3).filter((arg) => arg !== WAIT && !arg.startsWith('--'));
  for (const filePath of fileArgs) {
    void editor.openPath(filePath);
  }
}
const mediaBridge = createNodeMediaBridge(home);
const viewer = appId === VIEWER ? new ViewerSession(mediaBridge) : null;
if (viewer) {
  const fileArg = process.argv.slice(3).find((arg) => arg !== WAIT && !arg.startsWith('--'));
  if (fileArg) void viewer.openById(fileArg);
}
const weather =
  appId === WEATHER ? openWeather(openStore(join(data, 'yuzuos/weather.json'), report)) : null;
const sum = createValue(NO_SUM);
const events = createValue(firstEvents());

function Content({ port }: { readonly port: SettingsPort }) {
  const window = useFrame();
  const [disk] = React.useState(() => openDisk({ trash: join(data, 'Trash') }));
  switch (name) {
    case 'files':
      return (
        <FilesApp window={window} disk={disk} media={mediaBridge} places={PLACES} first={home} />
      );
    case 'editor':
      return editor && <EditorApp window={window} session={editor} />;
    case 'viewer':
      return viewer && <ViewerApp window={window} session={viewer} />;
    case 'weather':
      return weather && <WeatherApp window={window} session={weather} />;
    case 'settings':
      return <SettingsApp window={window} settings={port} notify={notify} />;
    case 'calendar':
      return <Calendar value={events} />;
    case 'calculator':
      return <Calculator value={sum} />;
    case 'clock':
      return <Clock />;
    case 'photos':
      return <Photos />;
    default:
      return notes && <NotesApp window={window} session={notes} />;
  }
}

/** The program in the colours that the person has chosen for the whole desktop. */
function Program() {
  const { port } = settings;
  const { wishes } = React.useSyncExternalStore(port.subscribe, port.state, port.state);
  return (
    <KgxUiProvider
      contentHost={KGX_CONTENT_HOST}
      design={mizu}
      mode={wishes.dark ? 'dark' : 'light'}
    >
      <Themed wishes={wishes}>
        <Box
          style={{
            layout: { position: 'absolute', inset: insets(0), overflow: 'hidden' },
            material: new SolidMaterial(colorToken('surface')),
            typography: { color: colorToken('textPrimary') },
          }}
        >
          <Content port={port} />
        </Box>
      </Themed>
    </KgxUiProvider>
  );
}

const open = (): void => {
  const [shown] = openWindows();
  if (notes && shown) {
    shown.focus();
    return;
  }
  const { title, width, height, limits } = program;
  const window = openWindow(<Program />, {
    title,
    appId,
    width,
    height,
    ...(limits ? { minWidth: limits.minWidth, minHeight: limits.minHeight } : {}),
    resizable: limits?.maxWidth === undefined,
  });
  window.onClose(() => {
    notes?.end().catch((error: unknown) => report(`The notes are not saved: ${String(error)}`));
  });
};

if (notes) {
  // The session of the person ends: what was written last is saved before.
  process.once('SIGTERM', () => {
    void notes.end().finally(() => process.exit(0));
  });
}

// The desktop belongs to Files and the notes to Notes, so there is one process of each.
const single = appId === FILES || appId === NOTES;
const second = single && bus !== null && !(await answer(bus, appId, open));
if (second) {
  await activate(bus, appId);
  process.exit(0);
}
if (!process.argv.includes(WAIT)) open();
