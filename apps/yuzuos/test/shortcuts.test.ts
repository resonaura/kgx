/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { mkdtemp, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createSystemDialogs, createValue, type SystemDialogsPort } from '@kgx/desktop';
import { appOfShortcut, firstShortcuts, OrderError } from '@kgx/desktop/programs';
import { Hub } from '@kgx/yuzu-host/node';
import { shortcutsFile } from '../src/apps/folders.js';
import { ShellTalk } from '../src/services/shortcuts/program.js';
import { commandsIn, scriptsWith } from '../src/services/shortcuts/scripts.js';
import { openShortcutsPort } from '../src/services/shortcuts/shell.js';
import { LONG, SHORTCUTS, TOPIC } from '../src/services/shortcuts/talk.js';
import { openStore } from '../src/services/store.js';
import { openTexts } from '../src/services/texts.js';
import { commandOf } from '../src/services/voice/run.js';

const ends: (() => unknown)[] = [];
afterEach(async () => {
  for (const end of ends.splice(0).toReversed()) await end();
});
const report = vi.fn();
const never = new AbortController().signal;

/** A shell with Shortcuts beside it, as they speak to each other. */
async function begin(dialogs: SystemDialogsPort = createSystemDialogs()) {
  const home = await mkdtemp(join(tmpdir(), 'yz-short-'));
  ends.push(() => rm(home, { recursive: true, force: true }));
  const env = { HOME: home, XDG_RUNTIME_DIR: join(home, 'run') };
  const texts = openTexts({ load: () => null, save: () => undefined }, report);
  const hub = new Hub({ texts, apps: [], launch: () => undefined });
  const apps = createValue<{ readonly running: readonly string[] }>({ running: [SHORTCUTS] });
  const opened = vi.fn();
  let copied: string | null = null;
  const file = openStore(shortcutsFile(env), report);
  file.save(JSON.stringify(firstShortcuts((text) => text)));
  const shell = openShortcutsPort({
    ipc: hub.services('shell').ipc,
    env,
    apps: { state: apps.state, subscribe: apps.subscribe, open: opened },
    dialogs,
    clipboard: { read: () => copied, write: (text) => void (copied = text) },
    report,
  });
  const stopped = vi.fn();
  const program = new ShellTalk(hub.services(SHORTCUTS).ipc, report, stopped);
  ends.push(
    shell.stop,
    () => program.end(),
    () => hub.dispose(),
  );
  return { home, env, hub, apps, opened, file, shell, program, stopped, dialogs };
}

describe('Shortcuts and the shell', () => {
  it('shows what the program has, and forgets what ran when the program ends', async () => {
    const { shell, program, file, apps, opened } = await begin();
    const [first] = shell.port.state().library.shortcuts;
    if (!first) throw new Error('There is nothing.');

    file.save(JSON.stringify({ ...shell.port.state().library, shortcuts: [first] }));
    program.tell({ library: true });
    program.tell({ running: [[first.id, 0.5]] });
    await vi.waitFor(() => expect(shell.port.state().running.get(first.id)).toBe(0.5));
    expect(shell.port.state().library.shortcuts).toHaveLength(1);

    apps.set(() => ({ running: [] }));
    expect(shell.port.state().running.size).toBe(0);
    shell.port.run(first.id, { files: ['/a b'] });
    expect(opened.mock.calls[0]?.[0]).toBe(SHORTCUTS);
    expect(appOfShortcut(first.id)).toContain(first.id);
  });

  it('copies and pastes also what is too long for the socket', async () => {
    const { program, env } = await begin();
    const long = 'x'.repeat(LONG + 1);
    await program.copy(long);
    expect(await program.paste()).toBe(long);
    // The file that it came in is gone again.
    await vi.waitFor(async () =>
      expect(await readdir(join(env.XDG_RUNTIME_DIR, 'yuzuos'))).toEqual([]),
    );
  });

  it('takes a question away with the shortcut that asks it', async () => {
    const { program, dialogs } = await begin();
    const stop = new AbortController();
    const asked = program.ask(
      { title: 'Which?', choices: [{ id: '0', label: 'One' }] },
      stop.signal,
    );
    await vi.waitFor(() => expect(dialogs.state()).toHaveLength(1));
    expect(dialogs.state()[0]).toMatchObject({ appId: SHORTCUTS, title: 'Which?' });
    stop.abort();
    await expect(asked).rejects.toThrow();
    await vi.waitFor(() => expect(dialogs.state()).toHaveLength(0));
  });

  it('says what is not there, and listens to no other program', async () => {
    const { program, hub, shell } = await begin();
    await expect(program.order({ do: 'lock' })).rejects.toBeInstanceOf(OrderError);
    await hub.services('org.example.Bad').ipc.send('shell', TOPIC, { running: [['x', 1]] });
    await new Promise((done) => setTimeout(done, 5));
    expect(shell.port.state().running.size).toBe(0);
  });

  it('passes on that a shortcut is to stop', async () => {
    const { shell, stopped } = await begin();
    shell.port.stop('one');
    await vi.waitFor(() => expect(stopped).toHaveBeenCalledWith('one'));
  });
});

describe('scripts', async () => {
  const node = await commandOf('node', process.env);
  it.runIf(node !== null)('gives and takes JSON, and reaches nothing of the computer', async () => {
    const run = scriptsWith(node ?? '');
    expect(await run('return input.map((one) => one * 2);', '[1,2]', never)).toBe('[2,4]');
    expect(await run('return typeof process + typeof require + typeof fetch;', '', never)).toBe(
      '"undefinedundefinedundefined"',
    );
    await expect(run('throw new Error("bad");', '', never)).rejects.toThrow('bad');
    const out = `const p = input.constructor.constructor('return process')();
      return p.mainModule.require('fs').readFileSync('/etc/hosts', 'utf8');`;
    await expect(run(out, '{}', never)).rejects.toThrow();
  });

  it('stops a command with all that it has started', async () => {
    const stop = new AbortController();
    const run = commandsIn(tmpdir(), { PATH: process.env.PATH, YUZU_TOKEN: 'secret' });
    expect(await run('cat; echo; echo "[$YUZU_TOKEN]"', 'hello', never)).toBe('hello\n[]');
    const going = run('sleep 30 | cat', '', stop.signal);
    setTimeout(() => stop.abort(), 50);
    await expect(going).rejects.toThrow();
  });
});
