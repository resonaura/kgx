/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { execFile } from 'node:child_process';
import { copyFile, mkdir, mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { createValue, SETTINGS, type SettingsPort } from '@kgx/desktop';
import { firstMail, sampleBody } from '@kgx/desktop/data';
import { decodePixels, hasNativeTestRenderer } from '@kgx/react/testing';
import { createFakeCompositor } from '@kgx/spaces/fake';
import { openMailData } from '@kgx/yuzu-data';
import { Hub, openLink } from '@kgx/yuzu-host/node';
import { appInfoOf, commandOf } from '@kgx/yuzu-registry';
import { findBundles, readBundle, type Bundle } from '@kgx/yuzu-registry/node';
import { buildAll } from '../build/bundle.js';
import { programsAt } from './fixtures/programs.js';
import { mailFile } from '../src/apps/folders.js';
import { keysOf } from '../src/apps/menus.js';
import { createApps } from '../src/apps/port.js';
import { IconThemes } from '../src/apps/theme.js';
import { loadProgram } from '../src/host/load.js';
import { appIdOf, FILES, TERMINAL } from '../src/programs/names.js';
import { followSettings } from '../src/services/settings.js';
import { openTexts } from '../src/services/texts.js';
import { openSystem } from '../src/system.js';

const here = (path: string): string => fileURLToPath(new URL(path, import.meta.url));
const run = promisify(execFile);
const [CALCULATOR, CLOCK, MAIL, NOTES] = ['calculator', 'clock', 'mail', 'notes'].map(appIdOf);
const WAITING = { timeout: 60_000, interval: 100 };

let folder: string;
let bundles: readonly Bundle[];
beforeAll(async () => {
  folder = await mkdtemp(join(tmpdir(), 'yz-'));
  await buildAll(here('../programs'), join(folder, 'My "Programs" 100%'));
  // All programs of the system run once. This one stands for those that do not.
  const often = join(folder, 'My "Programs" 100%', 'Calculator.app/Contents/Resources/Yuzu.toml');
  const text = await readFile(often, 'utf8');
  expect(text).toContain('single = true\n');
  await writeFile(often, text.replace('single = true\n', ''));
  ({ bundles } = await findBundles(join(folder, 'My "Programs" 100%')));
}, 60_000);
afterAll(() => rm(folder, { recursive: true, force: true }));
const report = vi.fn();
const ends: (() => unknown)[] = [];
afterEach(async () => {
  for (const end of ends.splice(0).toReversed()) await end();
  report.mockClear();
});

describe('a built bundle', () => {
  it('has the program, what it is and its icon', async () => {
    expect(bundles.map(({ manifest }) => manifest.name)).toEqual([
      'Activity Monitor',
      'Audio & MIDI Setup',
      'Calculator',
      'Calendar',
      'Clock',
      'ColorSync Utility',
      'Console',
      'Digital Color Meter',
      'Disk Utility',
      'Editor',
      'Files',
      'Fonts',
      'Locator',
      'Magnifier',
      'Mail',
      'Maps',
      'Notes',
      'Photos',
      'Print Center',
      'Reminders',
      'Settings',
      'Shortcuts',
      'Stickies',
      'Stocks',
      'System Information',
      'Terminal',
      'Viewer',
      'Voice Memos',
      'VoiceOver Utility',
      'Weather',
    ]);
    for (const { icon, main, path } of bundles) {
      expect(await readFile(icon ?? '', 'utf8')).toMatch(/^<svg/);
      expect(typeof (await loadProgram(main)).start).toBe('function');
      expect(await readFile(join(path, 'Contents/Info.plist'), 'utf8')).toContain('<plist');
    }
  });

  it('is one word in a command line, whatever its folder is called', async () => {
    const registry = await programsAt(folder, { system: join(folder, 'My "Programs" 100%') });
    await registry.close();
    const [program] = registry.state().programs;
    if (!program) throw new Error('There is no program.');
    const files = ['/a b.txt', '/$HOME'];
    expect(commandOf(program, files)).toEqual(['yuzu-host', program.path, ...files]);
  });

  it.runIf(process.platform === 'darwin')('takes a signature', async () => {
    const path = bundles[0]?.path ?? '';
    await run('codesign', ['--force', '--sign', '-', path]);
    await run('codesign', ['--verify', '--strict', path]);
    await expect(readBundle(path)).resolves.toMatchObject({ path });
  });

  it('gets no module but those of the system', async () => {
    const file = join(folder, 'bad.js');
    await writeFile(file, 'require("left-pad")');
    await expect(loadProgram(file)).rejects.toThrow('"left-pad"');
    await writeFile(file, 'exports.default = {}');
    await expect(loadProgram(file)).rejects.toThrow('exports no program');
  });
});

describe('what the shell keeps for its programs', () => {
  it('is read again after a restart', () => {
    let saved: string | null = null;
    const store = { load: () => saved, save: (text: string) => void (saved = text) };
    const texts = openTexts(store, report);
    texts.set('a/b', '1');
    texts.set('a/c', '2');
    texts.delete('a/c');
    expect(openTexts(store, report).get('a/b')).toBe('1');
    expect(openTexts(store, report).get('a/c')).toBeNull();
    saved = '{"a/b"';
    expect(openTexts(store, report).get('a/b')).toBeNull();
    expect(report).toHaveBeenCalledOnce();
  });

  it('tells of settings, also of a shell that comes later, and of nothing else', () => {
    const port = createValue<SettingsPort | null>(null);
    const heard = vi.fn();
    const stop = followSettings(port, heard);
    const state = createValue(SETTINGS);
    const listeners = new Set<() => void>();
    port.set(() => ({
      state: state.state,
      change: vi.fn(),
      subscribe: (listener) => {
        listeners.add(listener);
        return () => listeners.delete(listener);
      },
    }));
    expect(heard).toHaveBeenCalledTimes(1);
    for (const listener of listeners) listener();
    expect(heard).toHaveBeenCalledTimes(1);
    state.set((before) => ({ ...before }));
    for (const listener of listeners) listener();
    expect(heard).toHaveBeenCalledTimes(2);
    stop();
    expect(listeners.size).toBe(0);
  });

  it('shows keys as the menus of the shell do', () => {
    expect(keysOf('CmdOrCtrl+Shift+n')).toBe('⇧⌘N');
    expect(keysOf('Ctrl++')).toBe('⌃+');
    expect(keysOf('F5')).toBe('F5');
  });
});

interface Line {
  readonly event: string;
  readonly pid: number;
  readonly app: string;
  readonly title?: string;
  readonly rss?: number;
  readonly files?: readonly string[];
}

/** The shell without a screen, and a `yuzu-host` whose windows nobody sees. */
async function session(name: string) {
  const root = join(folder, name);
  const bin = join(root, 'bin');
  await mkdir(bin, { recursive: true });
  const log = join(root, 'log');
  await writeFile(log, '');
  await writeFile(
    join(bin, 'yuzu-host'),
    `#!/bin/sh\nexec bun --conditions=development '${here('fixtures/host.tsx')}' "$@"\n`,
    { mode: 0o755 },
  );
  const compositor = createFakeCompositor({ width: 1280, height: 800 });
  const env = { HOME: root, PATH: process.env.PATH, YUZU_LOG: log, XDG_DATA_DIRS: '/nowhere' };
  const registry = await programsAt(root, { env, system: join(folder, 'My "Programs" 100%') });
  ends.push(registry.close);
  const hub = new Hub({
    texts: openTexts({ load: () => null, save: () => undefined }, report),
    apps: registry.state().programs.map(appInfoOf),
    launch: (id, files) => apps.open(id, files),
  });
  const link = await openLink({
    hub,
    runtime: root,
    report,
    may: () => true,
    desktop: {
      state: () => ({}),
      change: vi.fn(),
      keepKey: vi.fn(),
      subscribe: () => () => undefined,
    },
  });
  ends.push(link.close);
  const apps = createApps({
    registry,
    bundled: { link, hub },
    compositor,
    icons: { icon: async () => null },
    themes: new IconThemes(env),
    env,
    report,
    commands: bin,
    programs: join(folder, 'My "Programs" 100%'),
  });
  ends.push(apps.stop);
  const lines = async (event: string): Promise<readonly Line[]> =>
    (await readFile(log, 'utf8'))
      .split('\n')
      .filter(Boolean)
      .map((line): Line => JSON.parse(line))
      .filter((line) => line.event === event);
  const shown = async (count: number): Promise<readonly Line[]> => {
    await vi.waitFor(async () => expect(await lines('shown')).toHaveLength(count), WAITING);
    return lines('shown');
  };
  return { apps, hub, link, log, lines, shown };
}

describe('the system around the shell', () => {
  it('has every program once, in a bundle or not, also without a bus', async () => {
    const runtime = join(folder, 'run');
    const system = await openSystem({
      compositor: createFakeCompositor({ width: 1280, height: 800 }),
      env: { HOME: folder, XDG_RUNTIME_DIR: runtime, XDG_DATA_DIRS: '/nowhere' },
      bundles: join(folder, 'My "Programs" 100%'),
      leave: vi.fn(),
      copy: vi.fn(),
      report,
    });
    ends.push(system.stop);
    const { installed } = system.ports.apps.state();
    expect(installed.map(({ name }) => name)).toEqual([
      'Activity Monitor',
      'Audio & MIDI Setup',
      'Calculator',
      'Calendar',
      'Clock',
      'ColorSync Utility',
      'Console',
      'Digital Color Meter',
      'Disk Utility',
      'Editor',
      'Files',
      'Fonts',
      'Locator',
      'Magnifier',
      'Mail',
      'Maps',
      'Notes',
      'Photos',
      'Print Center',
      'Reminders',
      'Settings',
      'Shortcuts',
      'Stickies',
      'Stocks',
      'System Information',
      'Terminal',
      'Viewer',
      'Voice Memos',
      'VoiceOver Utility',
      'Weather',
    ]);
    expect(system.ports.apps.desktopApp).toBe(appIdOf('files'));
    expect(system.ports.apps.menus?.(CLOCK)).toEqual([]);
    const said = report.mock.calls.flat().join('\n');
    expect(said).not.toContain('socket of the programs');
    await expect(
      openLink({
        hub: new Hub({
          texts: openTexts({ load: () => null, save: vi.fn() }, report),
          apps: [],
          launch: vi.fn(),
        }),
        runtime,
        report,
        may: () => false,
        desktop: {
          state: () => null,
          change: vi.fn(),
          keepKey: vi.fn(),
          subscribe: () => () => undefined,
        },
      }),
    ).rejects.toThrow('Another shell');
  }, 30_000);
});

/** Copies the pictures of the windows to where somebody can look at them. */
async function shots(name: string, as: string): Promise<void> {
  const { KGX_SHOTS } = process.env;
  if (KGX_SHOTS === undefined) return;
  for (const file of (await readdir(join(folder, name))).filter((one) => one.endsWith('.png')))
    await copyFile(join(folder, name, file), join(KGX_SHOTS, `${as}-${file}`));
}

describe.runIf(hasNativeTestRenderer)('a program in a process of its own', () => {
  it('shows itself, runs twice or once as it says, and takes nobody with it', async () => {
    const { apps, link, log, lines, shown } = await session('a');
    apps.launch(CALCULATOR);
    const [first] = await shown(1);
    if (!first) throw new Error('Nothing is shown.');
    const pixels = decodePixels(await readFile(`${log}.${first.pid}.png`));
    expect(pixels.width).toBeGreaterThan(0);
    if (process.env.KGX_SHOTS !== undefined)
      await copyFile(`${log}.${first.pid}.png`, join(process.env.KGX_SHOTS, 'calculator.png'));
    apps.launch(CALCULATOR);
    await shown(2);
    apps.launch(CLOCK);
    const three = await shown(3);
    expect(new Set(three.map(({ pid }) => pid)).size).toBe(3);
    expect(apps.state().running).toEqual([CALCULATOR, CLOCK]);
    if (process.env.KGX_SHOTS !== undefined) console.log(JSON.stringify(three));

    // The clock runs once for all: it is asked for its window.
    apps.open(CLOCK, ['/a.txt']);
    await vi.waitFor(async () => expect(await lines('focus')).toHaveLength(1), WAITING);
    expect(await lines('shown')).toHaveLength(3);

    // One of them dies, and the shell and the others go on.
    process.kill(first.pid, 'SIGKILL');
    const clock = three.find(({ app }) => app === CLOCK);
    apps.quit(CLOCK);
    await vi.waitFor(async () => expect(await lines('closed')).toHaveLength(1), WAITING);
    expect((await lines('closed'))[0]?.pid).toBe(clock?.pid);
    await vi.waitFor(() => expect(apps.state().running).toEqual([CALCULATOR]), WAITING);
    expect(link.connected()).toEqual([CALCULATOR]);
    apps.quit(CALCULATOR);
    await vi.waitFor(() => expect(apps.state().running).toEqual([]), WAITING);
    expect(report).not.toHaveBeenCalled();
  }, 120_000);

  it('has many windows, waits without one, and is heard while it still starts', async () => {
    const { apps, hub, lines, shown } = await session('b');
    // The desktop belongs to Files. It is asked for a folder before it is there.
    apps.keepDesktop();
    await vi.waitFor(() => expect(apps.state().running).toEqual([FILES]), WAITING);
    apps.open(FILES, [join(folder, 'b')]);
    await shown(1);
    const [begun] = await lines('begun');
    expect(begun).toMatchObject({ app: FILES, waits: true });
    apps.launch(FILES);
    const two = await shown(2);
    expect(two.map(({ pid }) => pid)).toEqual([begun?.pid, begun?.pid]);
    await vi.waitFor(() => {
      const view = hub.look(FILES).menus.find((menu) => 'label' in menu && menu.label === 'View');
      expect(JSON.stringify(view)).toContain('"checked":true');
    }, WAITING);

    // A command is one more window of the same terminal.
    apps.launch(TERMINAL);
    await shown(3);
    apps.open(TERMINAL, ['/', '--', 'sh', '-c', 'echo there > "$HOME/said"; pwd >> "$HOME/said"']);
    await shown(4);
    await vi.waitFor(
      async () => expect(await readFile(join(folder, 'b/said'), 'utf8')).toBe('there\n/\n'),
      WAITING,
    );
    expect(await lines('begun')).toHaveLength(2);
    apps.quit(TERMINAL);
    await vi.waitFor(() => expect(apps.state().running).toEqual([FILES]), WAITING);
    apps.stop();
    await vi.waitFor(async () => expect(await lines('closed')).toHaveLength(2), WAITING);
    await shots('b', 'many');
    expect(await lines('report')).toEqual([]);
    expect(report).not.toHaveBeenCalled();
  }, 120_000);

  it('keeps the notes of the person when the session ends', async () => {
    const { apps, hub, lines, shown } = await session('c');
    const text = join(folder, 'c/Tea.md');
    await writeFile(text, '# Tea with Mira\n\nGreen, no sugar.');
    apps.open(NOTES, [text]);
    const [first] = await shown(1);
    await vi.waitFor(
      () => expect(JSON.stringify(hub.look(NOTES).menus)).toContain('Tea with Mira'),
      WAITING,
    );
    process.kill(first?.pid ?? 0, 'SIGTERM');
    await vi.waitFor(() => expect(apps.state().running).toEqual([]), WAITING);
    expect(await lines('closed')).toHaveLength(1);
    await shots('c', 'notes');
    // The next process reads what this one wrote.
    apps.launch(NOTES);
    await shown(2);
    await vi.waitFor(
      () => expect(JSON.stringify(hub.look(NOTES).menus)).toContain('Tea with Mira'),
      WAITING,
    );
    apps.quit(NOTES);
    await vi.waitFor(() => expect(apps.state().running).toEqual([]), WAITING);
    expect(await lines('report')).toEqual([]);
  }, 120_000);

  it('has mail that runs on without a window, and writes to who is in a link', async () => {
    const { apps, hub, lines, shown } = await session('d');
    apps.launch(MAIL);
    // The first thing is an account, in a window of its own.
    expect((await shown(2)).map(({ title }) => title)).toEqual(['Mail', 'Mail Settings']);
    apps.quit(MAIL);
    await vi.waitFor(() => expect(apps.state().running).toEqual([]), WAITING);
    await shots('d', 'mail-new');

    // Nobody is asked for this account: it is only on this computer.
    const data = openMailData({ file: mailFile({ HOME: join(folder, 'd') }) });
    const { messages, ...rest } = firstMail();
    data.save({ messages, rest });
    for (const { id } of messages) data.write(id, sampleBody(id) ?? { text: '', html: null });
    data.close();
    apps.open(MAIL, ['mailto:ann@example.org?subject=Tea&attach=/etc/passwd']);
    const letter = (await shown(3)).at(-1);
    apps.launch(MAIL);
    const all = await shown(4);
    expect(new Set(all.slice(2).map(({ pid }) => pid)).size).toBe(1);
    expect(letter?.files).toEqual(['mailto:ann@example.org?subject=Tea&attach=/etc/passwd']);
    await vi.waitFor(
      () => expect(JSON.stringify(hub.look(MAIL).menus)).toContain('New Window'),
      WAITING,
    );
    apps.quit(MAIL);
    await vi.waitFor(async () => expect(await lines('closed')).toHaveLength(2), WAITING);
    await shots('d', 'mail');
    const after = openMailData({ file: mailFile({ HOME: join(folder, 'd') }) });
    const draft = after.load()?.messages.find(({ subject }) => subject === 'Tea');
    after.close();
    expect(draft).toMatchObject({ to: [{ address: 'ann@example.org' }], attachments: [] });
    expect(await lines('report')).toEqual([]);
  }, 120_000);
});
