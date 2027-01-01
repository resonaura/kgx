/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { readFile, writeFile } from 'node:fs/promises';
import { basename, dirname, join } from 'node:path';
import type { TimeLocale } from '@kgx/desktop';
import { EMPTY_MAIL, lost, openKeptMail, say } from '@kgx/desktop/data';
import {
  ComposeApp,
  followMail,
  MailApp,
  mailMenus,
  MailSession,
  mimeOf,
  shrinkPicture,
  splitLinks,
  type MailHost,
  type MailMessage,
} from '@kgx/desktop/programs';
import { connectMail, type MailLine } from '@kgx/yuzu-data/client';
import type { YuzuHost } from '@kgx/yuzu-host';
import { defineProgram, type ShownWindow } from '@kgx/yuzu-host/program';
import { mailFile } from '../../src/apps/folders.js';
import { shareMenus } from '../../src/host/menus.js';
import { settingsFrom } from '../../src/host/settings.js';
import { printingOf } from '../../src/programs/printing.js';
import { freePath } from '../../src/programs/notes.js';
import { openLink } from '../../src/services/links.js';
import { bodiesIn } from '../../src/services/mail/here/bodies.js';
import { chime } from '../../src/services/mail/here/chime.js';
import { newsOf } from '../../src/services/mail/here/news.js';
import { passwordsHere } from '../../src/services/mail/here/passwords.js';
import { pictureHere } from '../../src/services/mail/here/pictures.js';
import { Teller } from '../../src/services/mail/here/tell.js';
import { PostOffice } from '../../src/services/mail/post.js';
import { Todo } from '../../src/services/mail/todo.js';
import { openStore } from '../../src/services/store.js';

const SELF = { id: 'com.kazumigx.yuzuos.mail', name: 'Mail' };
const LETTER = { width: 660, height: 560 };
const PICTURES = ['png', 'jpg', 'jpeg', 'webp', 'gif'];

const report = (error: unknown): void => console.error(`Mail: ${String(error)}`);
const reasonOf = (error: unknown): string =>
  error instanceof Error ? error.message : String(error);

/** Where the mail does not open the program says why, and keeps what it reads only as long as it runs. */
async function openLine(file: string): Promise<MailLine> {
  try {
    return await connectMail({ file });
  } catch (error) {
    report(error);
    const memory = await connectMail({ file: ':memory:' });
    return { ...memory, ...lost(EMPTY_MAIL, `${reasonOf(error)} New messages are not kept.`) };
  }
}

/** The dialogs belong to the window that is open at that moment. */
const dialogsOf = (host: YuzuHost): Pick<MailHost, 'pick' | 'save'> => ({
  pick: async (what) => {
    const paths = await host.dialogs.openPaths({
      files: true,
      multiple: true,
      prompt: 'Attach',
      ...(what === 'pictures' ? { filters: [{ name: 'Images', extensions: PICTURES }] } : {}),
    });
    return Promise.all(
      (paths ?? []).map(async (path) => {
        const name = basename(path);
        return { name, type: mimeOf(name), bytes: new Uint8Array(await readFile(path)) };
      }),
    );
  },
  save: async (files) => {
    const [first, ...others] = files;
    if (!first) return false;
    // A name comes from a stranger: it is a name, and leads nowhere.
    const nameOf = (name: string): string => basename(name.replaceAll('\\', '/')) || 'Attachment';
    if (others.length === 0) {
      const path = await host.dialogs.savePath({
        title: 'Save',
        defaultName: nameOf(first.name),
        defaultDirectory: host.fs.places.downloads,
      });
      if (path !== null) await host.fs.write(path, first.bytes);
      return path !== null;
    }
    const [folder] = (await host.dialogs.openPaths({ directories: true, prompt: 'Save' })) ?? [];
    if (folder === undefined) return false;
    for (const { name, bytes } of files)
      await writeFile(await freePath(folder, nameOf(name)), bytes, { flag: 'wx' });
    return true;
  },
});

export default defineProgram({
  start: async ({ host, windows, desktop }) => {
    const folder = dirname(mailFile(process.env));
    const { desk, over } = printingOf(host, desktop, report);
    const settings = settingsFrom(desktop, report);
    const locale = (): TimeLocale => settings.state().wishes.timeLocale;
    const line = await openLine(mailFile(process.env));
    const passwords = passwordsHere();
    const bodies = bodiesIn(line, join(folder, 'files'), async (message, file) => {
      const account = session.library.accounts.find(({ id }) => id === message.account);
      return account && account.kind !== 'here' ? post.file(account, message, file) : null;
    });
    const post = new PostOffice({
      todo: new Todo(openStore(join(folder, 'todo.json'), report)),
      bodies,
      password: passwords.get,
      report,
    });
    /** The windows with a letter in them. */
    const letters = new Map<string, ShownWindow>();
    const session = new MailSession(
      await openKeptMail(line),
      {
        ...dialogsOf(host),
        bodies,
        server: post,
        accounts: {
          kinds: ['imap', 'jmap'],
          check: (account, password) => post.check(account, password),
          keep: passwords.keep,
        },
        compose: (draft) => {
          const open = letters.get(draft);
          if (open) return open.focus();
          const window = windows.open({
            ...LETTER,
            title: say(locale().preferredLanguages, 'New Message'),
            frame: 'client',
            render: (space) => <ComposeApp window={space} session={session} draft={draft} />,
          });
          letters.set(draft, window);
          window.onClose(() => letters.delete(draft));
        },
        openLink: (url) =>
          /^mailto:/i.test(url) ? void session.desk.mail(url).catch(report) : openLink(url, report),
        copy: (text) => void host.clipboard.writeText(text).catch(report),
        paste: () => host.clipboard.readText(),
        picture: (url) => pictureHere(url),
        print: desk.askHtml,
        shrink: shrinkPicture,
        sound: (what) => chime(what, SELF),
      },
      locale,
    );

    let main: ShownWindow | null = null;
    const show = (): void => {
      if (main) return main.focus();
      main = windows.open({
        render: (space) => over(space, <MailApp window={space} session={session} />),
      });
      main.onClose(() => (main = null));
      if (session.library.accounts.length === 0) session.set({ settings: 'accounts' });
    };
    const teller = new Teller(SELF);
    const tell = (messages: readonly MailMessage[]): void => {
      const open = (message?: MailMessage): void => {
        show();
        if (message) session.reveal(message.id);
      };
      for (const one of newsOf(messages, session, locale(), open)) teller.tell(one).catch(report);
    };
    session.onWake = tell;
    session.fetcher.onNew = tell;
    const stopSession = session.start();
    const stopMenus = shareMenus(
      host.applicationMenu,
      () => mailMenus(session, show),
      [session.store.subscribe, session.view.subscribe],
      report,
    );
    return {
      open: (given) => {
        const path = given.find((one) => one.startsWith('/'));
        if (path && session.library.accounts.length) {
          const name = basename(path);
          void readFile(path)
            .then((bytes) =>
              session.desk.write([], name, '', {}, [
                {
                  id: crypto.randomUUID(),
                  name,
                  type: mimeOf(name),
                  size: bytes.length,
                  bytes,
                  inside: null,
                },
              ]),
            )
            .catch(report);
          return;
        }
        const wishes = given.filter((one) => /^mailto:/i.test(one));
        // A letter that is asked for by a page comes alone, without the whole of the mail behind it.
        if (wishes.length === 0 || session.library.accounts.length === 0) show();
        else for (const wish of wishes) void session.desk.mail(wish).catch(report);
        followMail(session, splitLinks(given).links);
      },
      end: async () => {
        stopMenus();
        stopSession();
        await session.end();
        await Promise.all([teller.close(), session.store.close?.()]);
      },
    };
  },
});
