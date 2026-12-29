/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { randomUUID } from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { createValue, type DesktopShell, type Port, type SystemDialogsPort } from '@kgx/desktop';
import {
  askWhile,
  linkToRun,
  linkToShortcut,
  obey,
  OrderError,
  readOrder,
  readShortcuts,
  type ShortcutsPort,
  type ShortcutsState,
} from '@kgx/desktop/programs';
import type { IpcService } from '@kgx/yuzu-host';
import type { Env } from '@kgx/yuzu-registry/node';
import { cacheFolder, shortcutsFile } from '../../apps/folders.js';
import { fields } from '../bus.js';
import { openStore } from '../store.js';
import { LONG, plain, readQuestion, SHORTCUTS, TOPIC } from './talk.js';

const NONE: ShortcutsState = {
  library: { shortcuts: [], folders: [], automations: [], runs: [], haus: '', scripts: false },
  running: new Map(),
};

export interface ShellShortcutsOptions {
  readonly ipc: Pick<IpcService, 'on' | 'send'>;
  readonly env: Env;
  readonly apps: Port<{ readonly running: readonly string[] }> & {
    readonly open: (app: string, what: readonly string[]) => void;
  };
  readonly dialogs: SystemDialogsPort;
  readonly clipboard: {
    readonly read: () => string | null;
    readonly write: (text: string) => void;
  };
  readonly report: (message: string) => void;
}

/** The shortcuts for the shell: it reads them, and the program that has them runs them. */
export function openShortcutsPort({
  ipc,
  env,
  apps,
  dialogs,
  clipboard,
  report,
}: ShellShortcutsOptions) {
  const { open } = apps;
  // Of this session, and only for the person.
  const folder = join(env.XDG_RUNTIME_DIR || cacheFolder(env), 'yuzuos');
  const store = openStore(shortcutsFile(env), report);
  const read = (): ShortcutsState['library'] => readShortcuts(store.load() ?? '') ?? NONE.library;
  const state = createValue<ShortcutsState>({ library: read(), running: new Map() });
  const questions = new Map<number, AbortController>();
  let shell: DesktopShell | undefined;
  const failed = (error: unknown): void => report(`Shortcuts: ${String(error)}`);

  const lists = (): string => {
    if (!shell) return '{}';
    const { wifi, bluetooth, sound } = shell.ports;
    return JSON.stringify({
      networks: wifi.state().networks.map(({ name }) => ({ id: name, name })),
      devices: bluetooth.state().devices.map(({ id, name }) => ({ id, name })),
      sounds: sound.state().outputs.map(({ id, name }) => ({ id, name })),
    });
  };
  const ask = async (call: number, asked: unknown): Promise<string> => {
    const question = readQuestion(asked);
    if (!question) throw new OrderError('unable');
    const stop = new AbortController();
    questions.set(call, stop);
    try {
      return JSON.stringify(
        await askWhile(dialogs, { ...question, appId: SHORTCUTS }, stop.signal),
      );
    } finally {
      questions.delete(call);
    }
  };
  const answer = async (call: number, told: ReturnType<typeof fields>): Promise<string> => {
    if (told.ask !== undefined) return ask(call, told.ask);
    if (typeof told.copy === 'string') {
      clipboard.write(told.copy);
      return '';
    }
    if (told.paste === true) return JSON.stringify(clipboard.read());
    if (told.lists === true) return lists();
    const order = readOrder(told.order);
    if (!order || !shell) throw new OrderError('unable');
    return obey(shell, order);
  };
  const reply = async (call: number, told: ReturnType<typeof fields>): Promise<void> => {
    let said: Readonly<Record<string, unknown>>;
    try {
      const value = await answer(call, told);
      if (value.length < LONG) said = { value };
      else {
        const path = join(folder, `shortcut-${randomUUID()}`);
        await mkdir(folder, { recursive: true, mode: 0o700 });
        await writeFile(path, value, { mode: 0o600 });
        said = { path };
      }
    } catch (error) {
      said =
        error instanceof OrderError
          ? { problem: error.problem, about: error.about }
          : { problem: 'other', about: error instanceof Error ? error.message : String(error) };
    }
    await ipc.send(SHORTCUTS, TOPIC, plain({ answer: call, ...said }));
  };

  const stops = [
    ipc.on(TOPIC, ({ from, data }) => {
      if (from !== SHORTCUTS) return;
      const told = fields(data);
      if (typeof told.call === 'number') reply(told.call, told).catch(failed);
      if (typeof told.stop === 'number') questions.get(told.stop)?.abort();
      if (told.library === true) state.set((before) => ({ ...before, library: read() }));
      if (Array.isArray(told.running)) {
        const running = new Map(
          told.running.flatMap((one: unknown): readonly (readonly [string, number])[] => {
            const [id, share]: readonly unknown[] = Array.isArray(one) ? one : [];
            return typeof id === 'string' && typeof share === 'number' ? [[id, share]] : [];
          }),
        );
        state.set((before) => ({ ...before, running }));
      }
    }),
    // A program that is gone runs nothing, and nobody waits for its questions.
    apps.subscribe(() => {
      if (apps.state().running.includes(SHORTCUTS)) return;
      for (const stop of questions.values()) stop.abort();
      if (state.state().running.size > 0)
        state.set((before) => ({ ...before, running: new Map() }));
    }),
  ];
  const port: ShortcutsPort = {
    app: SHORTCUTS,
    state: state.state,
    subscribe: state.subscribe,
    run: (id, wish) => open(SHORTCUTS, [linkToRun(id, wish)]),
    stop: (id) => void ipc.send(SHORTCUTS, TOPIC, { stopRun: id }).catch(failed),
    open: (id) => open(SHORTCUTS, id === undefined ? [] : [linkToShortcut(id)]),
  };
  return {
    port,
    begin: (now: DesktopShell): void => void (shell = now),
    stop: (): void => {
      for (const stop of [...stops, ...[...questions.values()].map((one) => () => one.abort())])
        stop();
    },
  };
}
