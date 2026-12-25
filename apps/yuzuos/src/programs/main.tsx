/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { homedir } from 'node:os';
import { join, resolve } from 'node:path';
import * as React from 'react';
import { Themed } from '@kgx/desktop';
import {
  FilesApp,
  firstNotes,
  NotesApp,
  NotesSession,
  openNotes,
  PROGRAMS,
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
import { systemBus } from '../services/bus.js';
import { openSettings } from '../services/settings.js';
import { openStore } from '../services/store.js';
import { openComputer } from './computer.js';
import { appIdOf, FILES, NOTES, WAIT } from './names.js';
import { createNotesHost, openFile } from './notes.js';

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
const files = process.argv
  .slice(3)
  .filter((word) => !word.startsWith('--'))
  .map((path) => resolve(path));
const system =
  appId === FILES
    ? await systemBus().catch((error: unknown) => {
        report(`System bus: ${String(error)}`);
        return null;
      })
    : null;
const computer =
  appId === FILES
    ? await openComputer({
        env: process.env,
        home,
        session: bus,
        system,
        settings: settings.port,
        report,
      })
    : null;

/** The shell draws the title and the buttons around the window of a program. */
function useFrame(): ProgramWindow {
  const { height } = useWindowSize();
  return { height };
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

function Content({ folder }: { readonly folder: string | undefined }) {
  const window = useFrame();
  if (computer) {
    return <FilesApp window={window} {...computer} {...(folder ? { at: folder } : {})} />;
  }
  return notes && <NotesApp window={window} session={notes} />;
}

/** The program in the colours that the person has chosen for the whole desktop. */
function Program({ folder }: { readonly folder?: string }) {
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
          <Content folder={folder} />
        </Box>
      </Themed>
    </KgxUiProvider>
  );
}

const show = (folder?: string): void => {
  const [shown] = openWindows();
  if (notes && shown) {
    shown.focus();
    return;
  }
  const { title, width, height, limits } = program;
  const window = openWindow(<Program {...(folder === undefined ? {} : { folder })} />, {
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

/** Folders each get a window of Files, texts become notes. */
const open = (paths: readonly string[]): void => {
  if (computer && paths.length > 0) {
    for (const path of paths) show(path);
    return;
  }
  show();
  if (!notes || paths.length === 0) return;
  Promise.all(paths.map(openFile)).then(
    (texts) => notes.takeTexts(texts),
    (error: unknown) => report(`The file is not opened: ${String(error)}`),
  );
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
  await activate(bus, appId, files);
  process.exit(0);
}
if (!process.argv.includes(WAIT)) open(files);
