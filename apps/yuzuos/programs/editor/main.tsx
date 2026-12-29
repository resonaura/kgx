/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { dirname, join } from 'node:path';
import { EditorApp, editorMenus, EditorSession, splitLinks } from '@kgx/desktop/programs';
import { defineProgram } from '@kgx/yuzu-host/program';
import { stateFile } from '../../src/apps/folders.js';
import { shareMenus } from '../../src/host/menus.js';
import { createEditorHost } from '../../src/programs/editor.js';
import { printingOf } from '../../src/programs/printing.js';
import { openStore } from '../../src/services/store.js';

const report = (error: unknown): void => console.error(`Editor: ${String(error)}`);

export default defineProgram({
  start: ({ host, desktop, files }) => {
    const { desk, over } = printingOf(host, desktop, report);
    const session = new EditorSession(
      { ...createEditorHost({ host, report }), print: desk.askHtml },
      openStore(join(dirname(stateFile(process.env)), 'editor.json'), report),
    );
    const take = (given: readonly string[]): void => {
      // One after another, so that the last one is in front.
      splitLinks(given)
        .files.reduce<Promise<unknown>>(
          (before, path) => before.then(() => session.openPath(path)),
          Promise.resolve(),
        )
        .catch(report);
    };
    take(files);
    const stop = shareMenus(
      host.applicationMenu,
      () => editorMenus(session),
      [session.store.subscribe],
      report,
    );
    return {
      render: (window) => over(window, <EditorApp window={window} session={session} />),
      open: take,
      end: async () => {
        stop();
        session.end();
      },
    };
  },
});
