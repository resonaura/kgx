/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { resolve } from 'node:path';
import { createNativeAppHost } from '@kgx/app/native';
import { createValue, SETTINGS, type StorePort } from '@kgx/desktop';
import * as platform from '@kgx/platform-desktop';
import { Hub, type ShellLink } from '@kgx/yuzu-host/node';
import type { Manifest } from '@kgx/yuzu-registry';
import type { Env } from '@kgx/yuzu-registry/node';
import { fields, number, plain, Service, text } from '../services/bus.js';
import { openTexts } from '../services/texts.js';
import { plainOf } from './settings.js';

const PORTAL = 'org.freedesktop.portal.Desktop';
const PATH = '/org/freedesktop/portal/desktop';
const LOOK = ['org.freedesktop.appearance', 'color-scheme'] as const;

/** Tells whether the desktop around is dark, now and at each change. */
export async function followScheme(env: Env, tell: (dark: boolean) => void): Promise<() => void> {
  const bus = await platform.DBusConnection.session({ ...env });
  try {
    const service = new Service(bus, PORTAL);
    await bus.subscribe(
      {
        path: PATH,
        interface: `${PORTAL.replace('Desktop', 'Settings')}`,
        member: 'SettingChanged',
      },
      ([group, key, value]) => {
        if (group === LOOK[0] && key === LOOK[1]) tell(number(plain(value)) === 1);
      },
    );
    const [value] = await service.call(PATH, 'org.freedesktop.portal.Settings.Read', 'ss', LOOK);
    tell(number(plain(value)) === 1);
  } catch (error) {
    bus.close();
    throw error;
  }
  return () => bus.close();
}

/** A link in an argument stays as it is, and a file is found from where the command was given. */
const wordsAt = (words: readonly string[], cwd: string): readonly string[] =>
  words.map((word) => (/^[a-z][a-z+.-]+:/i.test(word) ? word : resolve(cwd, word)));

export interface AloneOptions {
  readonly manifest: Manifest;
  readonly files: readonly string[];
  /** Where the program keeps its settings. */
  readonly store: StorePort;
  readonly env: Env;
  readonly report: (message: string) => void;
  /** For its lock, where not that of the system. */
  readonly folder?: string;
}

export interface Alone {
  readonly link: ShellLink;
  readonly files: readonly string[];
  readonly stop: () => Promise<void>;
}

/**
 * What the shell is to a program, for one that runs on another desktop. Null when the program runs
 * already: that one has got the files.
 */
export async function runAlone(options: AloneOptions): Promise<Alone | null> {
  const { manifest, store, env, report, folder } = options;
  const { id, name, permissions, single, stays } = manifest;
  if (stays || permissions.includes('desktop'))
    throw new Error(`${name} is a part of the shell of YuzuOS and does not run without it.`);
  const files = wordsAt(options.files, process.cwd());
  // It has no window yet, only the services that need none.
  const own = createNativeAppHost({
    renderer: {},
    appId: id,
    desktop: platform,
    launch: { argv: files, cwd: process.cwd() },
    ...(folder === undefined ? {} : { instanceDirectory: folder }),
  });
  if (single && !(await own.instance.requestLock())) {
    await own.dispose();
    return null;
  }
  const hub = new Hub({
    texts: openTexts(store, report),
    apps: [
      { id, name, version: manifest.version, opens: manifest.opens, categories: [], system: false },
    ],
    launch: (app) => report(`${app} is a program of the shell, which does not run here.`),
  });
  const look = createValue(plainOf(SETTINGS));
  const refuse = (): Promise<never> =>
    Promise.reject(new Error('These settings are those of the shell, which does not run here.'));
  const leaveScheme =
    process.platform === 'linux'
      ? await followScheme(env, (dark) =>
          look.set((before) => {
            const wishes = fields(fields(before).wishes);
            return plainOf({ ...SETTINGS, wishes: { ...SETTINGS.wishes, ...wishes, dark } });
          }),
        ).catch((error: unknown) => {
          report(`The look of the desktop: ${text(error instanceof Error ? error.message : '')}`);
          return undefined;
        })
      : undefined;
  const never = (): (() => void) => () => undefined;
  return {
    files,
    link: {
      app: id,
      services: hub.services(id),
      desktop: { state: look.state, subscribe: look.subscribe, change: refuse, keepKey: refuse },
      onOpen: (listener) =>
        single
          ? own.instance.onSecondLaunch(({ argv, cwd }) => listener(wordsAt(argv, cwd)))
          : () => undefined,
      // Nobody but the person ends it, and nobody searches in it.
      onQuit: never,
      onSearch: never,
      close: () => undefined,
    },
    stop: async () => {
      leaveScheme?.();
      hub.dispose();
      await own.dispose();
    },
  };
}
