/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { say } from '../../locale/messages.js';
import {
  ComposeApp,
  firstMail,
  followMail,
  MailApp,
  mailMenus,
  MailSession,
  openMail,
  shrinkPicture,
  type MailHost,
  type PickedFile,
} from '../../programs/mail/index.js';
import { shownName } from '../../programs/mail/library/people.js';
import type { Message } from '../../programs/mail/library/types.js';
import { mimeOf } from '../../programs/media/types.js';
import type { SettingsPage } from '../../programs/settings.js';
import { internetPage } from '../../settings/internet.js';
import type { Guest, GuestHome } from '../guests.js';
import { bodiesOnPage } from '../mail/bodies.js';
import { pictureOnPage, soundOnPage } from '../mail/page.js';
import { serverOnPage } from '../mail/server.js';
import { createPageClipboard, createPageHost } from '../page.js';
import type { MockSystem } from '../system.js';
import { useProgramWindow, type Props } from '../window.js';

const Mail = React.memo(function Mail({
  session,
  ...props
}: Props & { readonly session: MailSession }) {
  return <MailApp window={useProgramWindow(props)} session={session} />;
});
const Compose = React.memo(function Compose({
  session,
  draft,
  ...props
}: Props & { readonly session: MailSession; readonly draft: string }) {
  return <ComposeApp window={useProgramWindow(props)} session={session} draft={draft} />;
});

const LETTER = { width: 660, height: 560, minWidth: 460, minHeight: 360 };
/** More than this at once are told of in one line. */
const MANY = 3;

/** The dialogs of the system, with the files that they lead to. */
function filesOf({ dialogs, io }: GuestHome): Pick<MailHost, 'pick' | 'save'> {
  const nameOf = (path: string): string => path.slice(path.lastIndexOf('/') + 1);
  return {
    pick: async (what) => {
      const paths = await dialogs.openPaths({
        multiple: true,
        prompt: 'Attach',
        ...(what === 'pictures'
          ? {
              filters: [{ name: 'Images', extensions: ['png', 'jpg', 'jpeg', 'webp', 'gif'] }],
              hostAccept: 'image/*',
            }
          : {}),
      });
      return Promise.all(
        (paths ?? []).map(async (path): Promise<PickedFile> => {
          const name = nameOf(path);
          return { name, type: mimeOf(name), bytes: await io.read(path) };
        }),
      );
    },
    save: async (files) => {
      const [first, ...others] = files;
      if (!first) return false;
      if (others.length === 0) {
        const path = await dialogs.savePath({ defaultName: first.name, prompt: 'Save' });
        if (path) await io.write(path, first.bytes);
        return Boolean(path);
      }
      const [folder] =
        (await dialogs.openPaths({
          directories: true,
          prompt: 'Save',
        })) ?? [];
      if (folder === undefined) return false;
      for (const { name, bytes } of files) await io.write(`${folder}/${name}`, bytes);
      return true;
    },
  };
}

export function mailGuest(home: GuestHome): Guest & { readonly page: SettingsPage } {
  const { keep, locale } = home;
  const { copy, openLink, print } = createPageHost();
  const bodies = bodiesOnPage();
  let system: MockSystem | undefined;
  /** The windows with a letter in them. */
  const letters = new Map<number, string>();
  const host: MailHost = {
    ...filesOf(home),
    bodies,
    server: serverOnPage({
      keep: keep('mail.post'),
      bodies,
      accounts: () => session.library.accounts,
    }),
    accounts: { kinds: ['here'] },
    compose: (draft) => {
      if (!system) return;
      const { compositor } = system;
      const open = [...letters].find(
        ([id, one]) =>
          one === draft && compositor.state().windows.some((window) => window.id === id),
      );
      if (open) return compositor.focus(open[0]);
      const title = say(locale().preferredLanguages, 'New Message');
      letters.set(compositor.open({ ...LETTER, appId: 'mail', title, wantsFrame: false }), draft);
    },
    openLink,
    copy,
    paste: async () => (await createPageClipboard().paste?.()) ?? null,
    picture: pictureOnPage,
    shrink: shrinkPicture,
    sound: soundOnPage,
    ...(print ? { print } : {}),
  };
  const session = new MailSession(openMail(keep('mail'), firstMail), host, locale);
  /** The messages that the notes on the screen are of. */
  const told = new Map<string, string>();

  const tell = (messages: readonly Message[]): void => {
    if (!system || messages.length === 0) return;
    const { preferredLanguages } = locale();
    if (messages.length > MANY) {
      const body = say(preferredLanguages, '{count} messages', { count: messages.length });
      system.notify({ appId: 'mail', title: say(preferredLanguages, 'New Message'), body });
      return;
    }
    for (const { id, from, subject, excerpt } of messages) {
      const note = system.notify({
        appId: 'mail',
        title: shownName(from),
        body: `${subject || say(preferredLanguages, 'No Subject')} — ${excerpt.slice(0, 120)}`,
        actions: [
          { id: 'read', label: say(preferredLanguages, 'Mark as Read') },
          { id: 'answer', label: say(preferredLanguages, 'Reply') },
        ],
      });
      told.set(note, id);
    }
  };

  return {
    id: 'mail',
    page: internetPage({
      state: () => session.library.accounts,
      subscribe: session.store.subscribe,
      open: (id = 'new') => {
        system?.ports.apps.launch('mail');
        session.set({ settings: 'accounts', account: id });
      },
    }),
    open: (links, given) => {
      followMail(session, links);
      for (const one of given) if (/^mailto:/i.test(one)) void session.desk.mail(one);
    },
    draw: (props) => {
      const draft = letters.get(props.id);
      return draft === undefined ? (
        <Mail {...props} session={session} />
      ) : (
        <Compose {...props} session={session} draft={draft} />
      );
    },
    menus: () =>
      mailMenus(session, () => {
        system?.ports.apps.launch('mail');
      }),
    start: (now) => {
      system = now;
      session.onWake = tell;
      session.fetcher.onNew = tell;
      return session.start();
    },
    act: ({ id }, action) => {
      const message = session.message(told.get(id) ?? '');
      told.delete(id);
      if (!message) return;
      if (action === 'read') session.mark([message.id], true);
      else if (action === 'answer') void session.desk.answer(message, 'answer');
    },
    end: () => void session.end(),
  };
}
