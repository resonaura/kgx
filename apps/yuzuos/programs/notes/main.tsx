/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { mkdir, writeFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { basename, dirname, extname, join } from 'node:path';
import {
  dataBytes,
  followNotes,
  NotesApp,
  notesMenus,
  NotesSession,
  splitLinks,
} from '@kgx/desktop/programs';
import { createAppWidgetBridge, toggleNoteChecklistInBackground } from '@kgx/desktop/widgets';
import type { Plain } from '@kgx/yuzu-host';
import { editorDiskOf } from '@kgx/yuzu-files';
import { defineProgram } from '@kgx/yuzu-host/program';
import { cacheFolder, notesFile } from '../../src/apps/folders.js';
import { settingsFrom } from '../../src/host/settings.js';
import { shareMenus } from '../../src/host/menus.js';
import { printingOf } from '../../src/programs/printing.js';
import { openApple } from '../../src/services/apple/account.js';
import { openStore } from '../../src/services/store.js';
import { createNotesHost, freePath, openFile, openNotesOf } from '../../src/programs/notes.js';

const TEXT_DOC_EXTS = new Set(['.txt', '.md', '.markdown', '.docx', '.doc', '.rtf', '.json', '.yaml', '.yml', '.toml', '.xml', '.csv']);

const report = (error: unknown): void => console.error(`Notes: ${String(error)}`);

export default defineProgram({
  start: async ({ host, desktop, files }) => {
    const { desk, over } = printingOf(host, desktop, report);
    const store = await openNotesOf(dirname(dirname(notesFile(process.env))), report);
    const folder = join(process.env.HOME ?? homedir(), 'Downloads');
    const notesFolder = join(host.fs.places.home, 'Notes');
    await mkdir(notesFolder, { recursive: true }).catch(() => undefined);
    const { account: apple, stop: leaveApple } = openApple(process.env, report, {
      id: 'notes',
      wishes: settingsFrom(desktop, report),
    });
    const openAttachmentCache = join(cacheFolder(process.env), 'notes-open');
    const session = new NotesSession(store, {
      apple,
      syncState: openStore(join(dirname(notesFile(process.env)), 'sync.json'), report),
      ...createNotesHost({
        host,
        folder,
        report,
        disk: editorDiskOf(host.fs),
        notesFolder,
        openInEditor: (path) => {
          void host.registry.open('com.kazumigx.yuzuos.editor', [path]).catch(report);
        },
        openFile: async (name, data) => {
          await mkdir(openAttachmentCache, { recursive: true });
          const safe = basename(name.replaceAll(/[/\\\0]/g, '-')) || 'Attachment';
          const path = await freePath(openAttachmentCache, safe);
          await writeFile(path, dataBytes(data), { flag: 'wx' });
          const target = TEXT_DOC_EXTS.has(extname(path).toLowerCase())
            ? 'com.kazumigx.yuzuos.editor'
            : 'com.kazumigx.yuzuos.viewer';
          await host.registry.open(target, [path]);
        },
      }),
      print: desk.askHtml,
    });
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
    const widgets = createAppWidgetBridge({
      ipc: {
        send: (to, topic, data) => host.ipc.send(to, topic, data as Plain),
        on: (topic, listener) => host.ipc.on(topic, listener),
      },
      onQueryOptions: (_widgetId, queryKey) => {
        if (queryKey !== 'folders') return [];
        const folders = session.store.state().folders.filter((f) => !f.rule);
        return [
          { value: 'all', label: 'All Notes' },
          ...folders.map((f) => ({ value: f.id, label: f.name })),
        ];
      },
      onIntent: (request) => {
        if (request.intentId !== 'toggle-task') {
          return { ok: false, message: 'Unknown Notes widget intent.', reloadTimeline: false };
        }
        const noteId = String(request.payload?.noteId ?? '');
        const blockId = String(request.payload?.blockId ?? '');
        const ok = toggleNoteChecklistInBackground(session, noteId, blockId);
        return {
          ok,
          ...(ok ? {} : { message: 'Checklist item not found.' }),
          reloadTimeline: ok,
        };
      },
    });
    const stopWidgetPush = store.subscribe(() => {
      void widgets.reloadTimelines('com.kazumigx.yuzuos.notes.checklist').catch(() => undefined);
    });
    return {
      render: (window) => over(window, <NotesApp window={window} session={session} />),
      open: take,
      end: async () => {
        stopWidgetPush();
        widgets.dispose();
        stop();
        await session.end();
        leaveApple();
        await store.close?.();
      },
    };
  },
});
