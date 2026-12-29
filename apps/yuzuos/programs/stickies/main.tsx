/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { dirname } from 'node:path';
import { phraseWords, say } from '@kgx/desktop/data';
import {
  dataBytes,
  firstStickies,
  followStickies,
  intoNotes,
  openStickies,
  PANEL_SIZE,
  smallPicture,
  splitLinks,
  stickiesMenus,
  StickiesSession,
  StickyApp,
  StickyPanel,
  STRIP,
} from '@kgx/desktop/programs';
import { defineProgram } from '@kgx/yuzu-host/program';
import { notesFile, stickiesFile } from '../../src/apps/folders.js';
import { shareMenus } from '../../src/host/menus.js';
import { settingsFrom } from '../../src/host/settings.js';
import { appIdOf } from '../../src/programs/names.js';
import { openFile, openNotesOf } from '../../src/programs/notes.js';
import { printingOf } from '../../src/programs/printing.js';
import { NoteWindows } from '../../src/programs/stickies.js';
import { openersOf, openLink } from '../../src/services/links.js';
import { openStore } from '../../src/services/store.js';

/** The longest side of a picture in a note. */
const PICTURE = 1000;
const TEXT = /\.(txt|md|markdown)$/i;

const report = (error: unknown): void => console.error(`Stickies: ${String(error)}`);

export default defineProgram({
  start: ({ host, windows, desktop }) => {
    const { desk, over } = printingOf(host, desktop, report);
    const settings = settingsFrom(desktop, report);
    const languages = (): readonly string[] =>
      settings.state().wishes.timeLocale.preferredLanguages;
    const session: StickiesSession = new StickiesSession(
      openStickies(openStore(stickiesFile(process.env), report), () =>
        firstStickies((text, values) => say(languages(), text, values)),
      ),
      {
        ask: async (question) => (await host.systemDialogs.present(question)).action,
        open: async () => {
          const paths = await host.dialogs.openPaths({
            files: true,
            multiple: true,
            prompt: 'Import',
          });
          return Promise.all((paths ?? []).filter((path) => TEXT.test(path)).map(openFile));
        },
        save: async (name, data) => {
          const path = await host.dialogs.savePath({
            title: 'Save',
            defaultName: name,
            defaultDirectory: host.fs.places.documents,
          });
          if (path !== null) await host.fs.write(path, dataBytes(data));
          return path !== null;
        },
        copy: (text) => void host.clipboard.writeText(text).catch(report),
        paste: () => host.clipboard.readText(),
        openLink: (url) => openLink(url, report, openersOf(host)),
        print: desk.askHtml,
        shrink: (bytes, name) => smallPicture(bytes, name, PICTURE),
        toNotes: async (library) => {
          const store = await openNotesOf(dirname(dirname(notesFile(process.env))), report);
          try {
            store.set((known) => intoNotes(known, library, session.t));
            await store.flush();
            const problem = store.problem.state();
            if (problem) throw new Error(phraseWords(problem, session.t));
          } finally {
            await store.close?.();
          }
          await host.registry.open(appIdOf('notes'));
        },
        panel: (which) => {
          const title = session.t(which === 'fonts' ? 'Fonts' : 'Colors');
          shown.panel(title, () =>
            windows.open({
              ...PANEL_SIZE[which],
              title,
              frame: 'client',
              render: (space) => <StickyPanel window={space} session={session} which={which} />,
            }),
          );
        },
      },
      languages,
    );
    const shown = new NoteWindows({
      session,
      ipc: host.ipc,
      report,
      open: ({ id, title, width, height, rolled }) =>
        windows.open({
          title,
          width,
          height: rolled ? STRIP : height,
          frame: 'client',
          render: (space) => over(space, <StickyApp window={space} session={session} id={id} />),
        }),
    });
    const stopWindows = shown.start();
    const stopMenus = shareMenus(
      host.applicationMenu,
      () => stickiesMenus(session),
      [session.store.subscribe, session.view.subscribe],
      report,
    );
    return {
      open: (given) => {
        session.show();
        followStickies(session, splitLinks(given).links);
        shown.focus();
      },
      end: async () => {
        stopMenus();
        stopWindows();
        await session.store.flush();
      },
    };
  },
});
