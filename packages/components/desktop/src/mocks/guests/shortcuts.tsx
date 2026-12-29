/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { askWhile } from '../../core/ask-while.js';
import type { ShortcutsPort } from '../../core/shortcuts.js';
import { say } from '../../locale/messages.js';
import {
  firstShortcuts,
  followShortcuts,
  obey,
  openShortcuts,
  ShortcutsApp,
  shortcutsMenus,
  ShortcutsSession,
  stateOfShortcuts,
  type ShortcutsHost,
} from '../../programs/shortcuts/index.js';
import { linkTo } from '../../programs/links.js';
import { stockQuote } from '../../programs/shortcuts/quote.js';
import type { Guest, GuestHome } from '../guests.js';
import { createPageClipboard } from '../page.js';
import { createPageHost } from '../page.js';
import { scriptOnPage } from '../shortcuts/script.js';
import { fetchOnPage, speakOnPage } from '../shortcuts/web.js';
import type { MockSystem } from '../system.js';
import { useProgramWindow, type Props } from '../window.js';

const Shortcuts = React.memo(function Shortcuts({
  session,
  ...props
}: Props & { readonly session: ShortcutsSession }) {
  return <ShortcutsApp window={useProgramWindow(props)} session={session} />;
});
const APP = 'shortcuts';

export function shortcutsGuest({
  keep,
  dialogs,
  io,
  locale,
  shell,
  command,
  printing,
}: GuestHome): Guest & { readonly port: ShortcutsPort } {
  const page = createPageHost();
  const clipboard = createPageClipboard();
  const speak = speakOnPage();
  // A page has no place for secrets: the keys stay in this browser, as its other data do.
  const secret = keep('shortcuts-haus');
  const stocks = keep('stocks-key');
  const whole = (path: string): string =>
    path === '~' || path.startsWith('~/') ? dialogs.home + path.slice(1) : path;
  let system: MockSystem | undefined;
  const host: ShortcutsHost = {
    locale,
    order: (order) => {
      const now = shell();
      return now ? obey(now, order) : Promise.reject(new Error('The desktop is not there yet.'));
    },
    ask: (question, signal) =>
      system?.ports.systemDialogs
        ? askWhile(system.ports.systemDialogs, { ...question, appId: APP }, signal)
        : Promise.resolve({ action: null, values: {} }),
    clipboard: { read: async () => (await clipboard.paste?.()) ?? null, write: page.copy },
    files: {
      read: (path) => io.read(whole(path)),
      write: async (path, bytes) => {
        const target = whole(path);
        await io.write(target, bytes);
        return target;
      },
      pick: async (multiple) => (await dialogs.openPaths({ multiple, prompt: 'Open' })) ?? [],
      save: async (name, bytes) => {
        const path = await dialogs.savePath({ defaultName: name, prompt: 'Save' });
        if (path) await io.write(path, bytes);
        return path;
      },
    },
    ...(speak ? { speak } : {}),
    web: fetchOnPage,
    javascript: scriptOnPage,
    ...(command ? { command } : {}),
    openLink: page.openLink,
    print: ({ name, bytes }) => printing.printFile(name, bytes),
    quote: stockQuote(async () => stocks.load() || null),
    key: {
      read: async () => secret.load() || null,
      keep: async (key) => secret.save(key ?? ''),
    },
    apps: () => system?.ports.apps.state().installed ?? [],
    networks: () =>
      system?.ports.wifi.state().networks.map(({ name }) => ({ id: name, name })) ?? [],
    devices: () => system?.ports.bluetooth.state().devices ?? [],
    sounds: () => system?.ports.sound.state().outputs ?? [],
  };
  const session: ShortcutsSession = new ShortcutsSession(
    openShortcuts(keep('shortcut-library'), () =>
      firstShortcuts((text, values) => say(locale().preferredLanguages, text, values)),
    ),
    host,
  );
  const seen = stateOfShortcuts(session);
  return {
    id: APP,
    draw: (props) => <Shortcuts {...props} session={session} />,
    menus: () => shortcutsMenus(session),
    open: (links) => followShortcuts(session, links),
    start: (now) => {
      system = now;
      return () => undefined;
    },
    end: () => void session.end(),
    port: {
      app: APP,
      state: seen.state,
      subscribe: seen.subscribe,
      run: (id, { files = [], by = 'person' } = {}) => {
        if (files.length > 0) void session.runWith(id, files, by);
        else void session.run(id, { by });
      },
      stop: (id) => session.stop(id),
      open: (id) => shell()?.openWith(APP, id === undefined ? [] : [linkTo('page', id)]),
    },
  };
}
