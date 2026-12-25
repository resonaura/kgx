/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { homedir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import * as React from 'react';
import { Themed } from '@kgx/desktop';
import {
  FilesApp,
  followNotes,
  NotesApp,
  NotesSession,
  PROGRAMS,
  splitLinks,
  TerminalApp,
  TerminalSession,
  TerminalWindow,
  type ProgramWindow,
} from '@kgx/desktop/programs';
import { DBusConnection } from '@kgx/platform-desktop';
import { openWindow, openWindows, useWindowSize } from '@kgx/react';
import { KGX_CONTENT_HOST } from '@kgx/renderer-native';
import { mizu } from '@kgx/theme-mizu';
import { Box, KgxUiProvider } from '@kgx/ui';
import { colorToken, insets, SolidMaterial } from '@kgx/ir';
import { dataFolders } from '@kgx/yuzu-registry/node';
import { stateFile } from '../apps/folders.js';
import { patternsOf } from '../apps/mime.js';
import { activate, answer } from '../services/activation.js';
import { systemBus } from '../services/bus.js';
import { openChooserPortal, type ChooserRequest, type ChosenPaths } from '../services/portal.js';
import { openSettings } from '../services/settings.js';
import { openStore } from '../services/store.js';
import { openPty } from '../services/terminal.js';
import { Chooser, type ChooserProps } from './chooser.js';
import { openComputer, type Computer } from './computer.js';
import { appIdOf, FILES, NOTES, TERMINAL, WAIT } from './names.js';
import { createNotesHost, openFile, openNotesOf } from './notes.js';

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
// What comes after `--` is a command for the terminal.
const words = process.argv.slice(3);
const at = appId === TERMINAL ? words.indexOf('--') : -1;
const command = at < 0 ? undefined : words.slice(at + 1);
const files = (at < 0 ? words : words.slice(0, at))
  .filter((word) => !word.startsWith('--'))
  .map((path) => (path.startsWith('yuzu:') ? path : resolve(path)));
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
  const { width, height } = useWindowSize();
  return { width, height };
}

/** The clipboard, files and links of the computer. */
const pages = createNotesHost({
  window: () => openWindows().at(-1)?.renderer ?? null,
  folder: join(home, 'Downloads'),
  report,
});

/** The notes of this person. Only the first process opens them, so none writes over another. */
let notes: NotesSession | null = null;

const terminal =
  appId === TERMINAL
    ? new TerminalSession(
        {
          open: (options) => openPty(options, { env: process.env, home }),
          copy: pages.copy,
          ...(pages.paste ? { paste: pages.paste } : {}),
          link: pages.openLink,
          home,
        },
        openStore(join(dirname(stateFile(process.env)), 'terminal.json'), report),
      )
    : null;

function Content({
  folder,
  tabs,
}: {
  readonly folder: string | undefined;
  readonly tabs: TerminalWindow | undefined;
}) {
  const window = useFrame();
  if (tabs) return <TerminalApp window={window} tabs={tabs} onNewWindow={() => show()} />;
  if (computer) {
    return <FilesApp window={window} {...computer} {...(folder ? { at: folder } : {})} />;
  }
  return notes && <NotesApp window={window} session={notes} />;
}

/** The program in the colours that the person has chosen for the whole desktop. */
function Framed({ children }: { readonly children: React.ReactNode }) {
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
          {children}
        </Box>
      </Themed>
    </KgxUiProvider>
  );
}

/** Shows a dialog that another program has asked for. */
const choose =
  ({ disk, places }: Computer) =>
  async (request: ChooserRequest, signal: AbortSignal): Promise<ChosenPaths | null> => {
    const kinds = request.filters.flatMap(({ rules }) =>
      rules.flatMap(({ by, value }) => (by === 'type' ? [value] : [])),
    );
    const patterns = await patternsOf(process.env, kinds);
    if (signal.aborted) return null;
    return new Promise((resolve) => {
      let chosen: ChosenPaths | null = null;
      const close = (): void => window.close();
      const window = openWindow(
        <Framed>
          <ChooserContent
            {...{ request, disk, places, home, patterns }}
            onDone={(answer) => {
              chosen = answer;
              close();
            }}
          />
        </Framed>,
        { title: request.title || 'Files', appId, width: 760, height: 520 },
      );
      signal.addEventListener('abort', close);
      window.onClose(() => {
        signal.removeEventListener('abort', close);
        resolve(chosen);
      });
    });
  };
function ChooserContent(props: Omit<ChooserProps, 'height'>) {
  return <Chooser {...props} height={useFrame().height} />;
}
if (computer && bus)
  openChooserPortal({ bus, ask: choose(computer), report }).catch((error: unknown) =>
    report(`The dialogs for other programs: ${String(error)}`),
  );

const show = (folder?: string): void => {
  const [shown] = openWindows();
  if (notes && shown) {
    shown.focus();
    return;
  }
  const { title, width, height, limits } = program;
  const tabs = terminal ? new TerminalWindow(terminal) : undefined;
  tabs?.add({ folder: folder ?? home, ...(command ? { command } : {}) });
  const content = (
    <Framed>
      <Content folder={folder} tabs={tabs} />
    </Framed>
  );
  const window = openWindow(content, {
    title,
    appId,
    width,
    height,
    ...(limits ? { minWidth: limits.minWidth, minHeight: limits.minHeight } : {}),
    resizable: limits?.maxWidth === undefined,
  });
  if (tabs) tabs.onEmpty = () => window.close();
  window.onClose(() => {
    tabs?.dispose();
    notes?.end().catch((error: unknown) => report(`The notes are not saved: ${String(error)}`));
  });
};

/** Folders each get a window of Files or a shell, texts become notes. */
const open = (paths: readonly string[]): void => {
  if ((computer || terminal) && paths.length > 0) {
    for (const path of paths) show(path);
    return;
  }
  show();
  if (!notes || paths.length === 0) return;
  const session = notes;
  const { links, files: texts } = splitLinks(paths);
  followNotes(session, links);
  if (texts.length === 0) return;
  Promise.all(texts.map(openFile)).then(
    (read) => session.takeTexts(read),
    (error: unknown) => report(`The file is not opened: ${String(error)}`),
  );
};

// The desktop belongs to Files and the notes to Notes, so there is one process of each.
// The windows of the terminal are in one too, but a command that somebody waits for has its own.
/** Another process may ask before the notes are read; it is answered after. */
const ready = Promise.withResolvers<void>();
const openReady = (paths: readonly string[]): void => void ready.promise.then(() => open(paths));
const single = appId === FILES || appId === NOTES || (appId === TERMINAL && command === undefined);
const second = single && bus !== null && !(await answer(bus, appId, openReady));
if (second) {
  await activate(bus, appId, files);
  process.exit(0);
}
if (appId === NOTES) {
  const session = new NotesSession(await openNotesOf(join(data, 'yuzuos'), report), pages);
  notes = session;
  // The session of the person ends: what was written last is saved before.
  process.once('SIGTERM', () => {
    void session
      .end()
      .then(() => session.store.close?.())
      .finally(() => process.exit(0));
  });
}
ready.resolve();
if (!process.argv.includes(WAIT)) open(files);
