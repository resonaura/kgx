/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { mkdir } from 'node:fs/promises';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';
import { followNotes, NotesApp, notesMenus, NotesSession, splitLinks } from '@kgx/desktop/programs';
import { editorDiskOf } from '@kgx/yuzu-files';
import { defineProgram } from '@kgx/yuzu-host/program';
import { notesFile } from '../../src/apps/folders.js';
import { shareMenus } from '../../src/host/menus.js';
import { createNotesHost, openFile, openNotesOf } from '../../src/programs/notes.js';

const report = (error: unknown): void => console.error(`Notes: ${String(error)}`);

export default defineProgram({
  start: async ({ host, files }) => {
    const store = await openNotesOf(dirname(dirname(notesFile(process.env))), report);
    const folder = join(process.env.HOME ?? homedir(), 'Downloads');
    const notesFolder = join(host.fs.places.home, 'Notes');
    await mkdir(notesFolder, { recursive: true }).catch(() => undefined);
    const session = new NotesSession(
      store,
      createNotesHost({
        host,
        folder,
        report,
        disk: editorDiskOf(host.fs),
        notesFolder,
        openInEditor: (path) => {
          void host.registry.open('com.kazumigx.yuzuos.editor', [path]).catch(report);
        },
      }),
    );
    const take = (given: readonly string[]): void => {
      const { links, files: texts } = splitLinks(given);
      followNotes(session, links);
      if (texts.length === 0) return;
      Promise.all(texts.map(openFile)).then(
        (read) => session.takeTexts(read),
        (error: unknown) => report(`The file is not opened: ${String(error)}`),
      );
    };
    take(files);
    const stop = shareMenus(
      host.applicationMenu,
      () => notesMenus(session),
      [store.subscribe, session.view.subscribe],
      report,
    );
    return {
      render: (window) => <NotesApp window={window} session={session} />,
      open: take,
      end: async () => {
        stop();
        await session.end();
        await store.close?.();
      },
    };
  },
});
