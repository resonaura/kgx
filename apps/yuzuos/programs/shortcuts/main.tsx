/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { homedir } from 'node:os';
import type { StorePort } from '@kgx/desktop';
import { say } from '@kgx/desktop/data';
import {
  firstShortcuts,
  followShortcuts,
  openShortcuts,
  ShortcutsApp,
  shortcutsMenus,
  ShortcutsSession,
  splitLinks,
  stateOfShortcuts,
  stockQuote,
  type Choice,
} from '@kgx/desktop/programs';
import { defineProgram } from '@kgx/yuzu-host/program';
import { shortcutsFile } from '../../src/apps/folders.js';
import { shareMenus } from '../../src/host/menus.js';
import { printingOf } from '../../src/programs/printing.js';
import { settingsFrom } from '../../src/host/settings.js';
import { openersOf, openLink } from '../../src/services/links.js';
import { ShellTalk } from '../../src/services/shortcuts/program.js';
import {
  commandsIn,
  fetchHere,
  runText,
  scriptsWith,
} from '../../src/services/shortcuts/scripts.js';
import { NO_LISTS } from '../../src/services/shortcuts/talk.js';
import { keyNamed, stocksKey } from '../../src/services/stocks.js';
import { openStore } from '../../src/services/store.js';
import { commandOf } from '../../src/services/voice/run.js';

const report = (error: unknown): void => console.error(`Shortcuts: ${String(error)}`);
const { env } = process;
const home = env.HOME ?? homedir();
/** The shell is told of steps so often at most. */
const TELL_AGAIN = 120;

const whole = (path: string): string =>
  path === '~' || path.startsWith('~/') ? home + path.slice(1) : path;

export default defineProgram({
  start: async ({ host, windows, desktop }) => {
    const settings = settingsFrom(desktop, report);
    const languages = (): readonly string[] =>
      settings.state().wishes.timeLocale.preferredLanguages;
    const shell = new ShellTalk(host.ipc, report, (id) => session.stop(id));
    const [node, voice, listed] = await Promise.all([
      commandOf('node', env),
      commandOf('spd-say', env),
      host.registry.list(),
    ]);
    let apps: readonly Choice[] = listed;
    let lists = NO_LISTS;
    const file = openStore(shortcutsFile(env), report);
    const store: StorePort = {
      load: file.load,
      save: (text) => {
        file.save(text);
        shell.tell({ library: true });
      },
    };
    const show = (): void => {
      const [open] = windows.all();
      if (open) return open.focus();
      void shell.lists().then((now) => (lists = now), report);
      windows.open({ render: (space) => <ShortcutsApp window={space} session={session} /> });
    };
    const { desk } = printingOf(host, desktop, report);
    /** The dialogs for files belong to a window. */
    const dialogs = () => {
      if (windows.all().length === 0) show();
      return host.dialogs;
    };
    const session: ShortcutsSession = new ShortcutsSession(
      openShortcuts(store, () => firstShortcuts((text, values) => say(languages(), text, values))),
      {
        locale: () => settings.state().wishes.timeLocale,
        order: shell.order,
        ask: shell.ask,
        clipboard: { read: shell.paste, write: shell.copy },
        files: {
          read: (path) => host.fs.read(whole(path)),
          write: async (path, bytes) => {
            const target = whole(path);
            await host.fs.write(target, bytes);
            return target;
          },
          pick: async (multiple) =>
            (await dialogs().openPaths({ files: true, multiple, prompt: 'Open' })) ?? [],
          save: async (name, bytes) => {
            const path = await dialogs().savePath({
              title: 'Save',
              defaultName: name,
              defaultDirectory: host.fs.places.documents,
            });
            if (path !== null) await host.fs.write(path, bytes);
            return path;
          },
        },
        ...(voice === null
          ? {}
          : {
              speak: async (text, language, signal) => {
                const [short = 'en'] = language.split('-');
                const args = ['--wait', '--language', short, '--', text];
                await runText(voice, args, { input: '', signal, env: spoken, cwd: '/' });
              },
            }),
        web: fetchHere,
        ...(node === null ? {} : { javascript: scriptsWith(node) }),
        command: commandsIn(home, env),
        openLink: (url) => openLink(url, report, openersOf(host)),
        print: ({ name, bytes }) => desk.printFile(name, bytes),
        quote: stockQuote(stocksKey().read),
        key: keyNamed('shortcuts/haus'),
        apps: () => apps,
        networks: () => lists.networks,
        devices: () => lists.devices,
        sounds: () => lists.sounds,
      },
    );
    const seen = stateOfShortcuts(session);
    let later: ReturnType<typeof setTimeout> | undefined;
    let told = '[]';
    const tell = (): void => {
      later = undefined;
      const running = [...seen.state().running];
      const text = JSON.stringify(running);
      if (text === told) return;
      told = text;
      shell.tell({ running });
    };
    const stops = [
      seen.subscribe(() => {
        later ??= setTimeout(tell, TELL_AGAIN);
      }),
      host.registry.onChange(() => void host.registry.list().then((now) => (apps = now), report)),
      shareMenus(
        host.applicationMenu,
        () => shortcutsMenus(session),
        [session.store.subscribe, session.view.subscribe],
        report,
      ),
    ];
    return {
      open: (given) => {
        const { links } = splitLinks(given);
        // One that is only to be run brings no window with it.
        if (!links.some(({ kind }) => kind === 'run-shortcut')) show();
        followShortcuts(session, links);
      },
      busy: { state: () => seen.state().running.size > 0, subscribe: seen.subscribe },
      end: async () => {
        for (const stop of stops) stop();
        clearTimeout(later);
        await session.end();
        shell.tell({ running: [] });
        shell.end();
      },
    };
  },
});

const spoken = Object.fromEntries(
  ['HOME', 'PATH', 'XDG_RUNTIME_DIR', 'DBUS_SESSION_BUS_ADDRESS', 'PULSE_SERVER'].flatMap(
    (name) => {
      const value = env[name];
      return value === undefined ? [] : [[name, value]];
    },
  ),
);
