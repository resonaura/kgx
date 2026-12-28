/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { mkdtemp, rm, stat } from 'node:fs/promises';
import { connect } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { encodeFrame } from '@kgx/runtime/frame';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Plain } from '../src/index.js';
import { connectShell, Hub, openLink, type Link, type ShellLink } from '../src/node.js';
import { memoryTexts } from '../src/system/settings.js';
import { yuzuHostConformance } from '../src/testing/index.js';
import { APPS, system } from './system.js';

let runtime: string;
const ends: (() => unknown)[] = [];
beforeEach(async () => {
  // A path of a socket has room for about a hundred letters.
  runtime = await mkdtemp(join(tmpdir(), 'yz-'));
});
afterEach(async () => {
  for (const end of ends.splice(0).toReversed()) await end();
  await rm(runtime, { recursive: true, force: true });
});

const report = vi.fn();
const launch = vi.fn();
const remove = vi.fn();
interface Shell {
  readonly hub: Hub;
  readonly link: Link;
  readonly desktop: {
    look: Plain;
    tell: () => void;
    change: ReturnType<typeof vi.fn>;
    keepKey: ReturnType<typeof vi.fn>;
  };
}

async function shell(
  may: (app: string, what: string) => boolean = () => true,
  presentDialog?: (
    app: string,
    request: import('../src/index.js').SystemDialogRequest,
  ) => Promise<import('../src/index.js').SystemDialogResponse>,
): Promise<Shell> {
  const hub = new Hub({
    texts: memoryTexts(),
    apps: APPS,
    launch,
    remove,
    ...(presentDialog ? { presentDialog } : {}),
  });
  const listeners = new Set<() => void>();
  const desktop = {
    look: { dark: false } as Plain,
    tell: () => {
      for (const listener of listeners) listener();
    },
    change: vi.fn(),
    keepKey: vi.fn(async () => undefined),
  };
  const link = await openLink({
    hub,
    runtime,
    may,
    report,
    desktop: {
      state: () => desktop.look,
      change: desktop.change,
      keepKey: desktop.keepKey,
      subscribe: (listener) => {
        listeners.add(listener);
        return () => void listeners.delete(listener);
      },
    },
  });
  ends.push(() => link.close());
  return { hub, link, desktop };
}

async function program(link: Link, app: string, token = link.token(app)): Promise<ShellLink> {
  const made = await connectShell({ path: link.path, token, report });
  ends.push(made.close);
  return made;
}

describe('a program on the link', () => {
  const create = async () => {
    const { link } = await shell();
    const { services } = await program(link, 'files');
    return { ...system().host('files'), ...services };
  };
  for (const { name, run } of yuzuHostConformance({ create })) it(name, run);

  it('shows its look in the shell, and nothing once its last process is over', async () => {
    const { hub, link } = await shell();
    const [one, two] = [await program(link, 'notes'), await program(link, 'notes')];
    const chosen = vi.fn();
    one.services.applicationMenu.onSelect(chosen);
    await one.services.applicationMenu.set([
      { type: 'submenu', label: 'Note', items: [{ type: 'item', id: 'new', label: 'New' }] },
    ]);
    await one.services.dock.setBadge('2');
    expect(hub.look('notes')).toMatchObject({ badge: '2', menus: [{ label: 'Note' }] });
    hub.select('notes', 'new');
    await vi.waitFor(() => expect(chosen).toHaveBeenCalledWith('new'));
    expect(link.connected()).toEqual(['notes']);
    two.close();
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(hub.look('notes').badge).toBe('2');
    one.close();
    await vi.waitFor(() => expect(link.connected()).toEqual([]));
    expect(hub.look('notes').badge).toBeNull();
  });

  it('is asked for what it finds, while it runs and answers', async () => {
    const { link } = await shell();
    const { signal } = new AbortController();
    expect(await link.search('notes', 'tea', signal)).toBeNull();
    const notes = await program(link, 'notes');
    const stop = notes.onSearch(async (query) => [{ key: 'a', title: query }]);
    expect(await link.search('notes', 'tea', signal)).toEqual([{ key: 'a', title: 'tea' }]);
    stop();
    notes.onSearch(() => Promise.reject(new Error('broken')));
    expect(await link.search('notes', 'tea', signal)).toBeNull();
    const last = new AbortController();
    const waiting = link.search('notes', 'tea', last.signal);
    last.abort();
    expect(await waiting).toBeNull();
  });

  it('sees the desktop, and hears that it is opened again or has to quit', async () => {
    const { link, desktop } = await shell();
    const notes = await program(link, 'notes');
    expect(notes.app).toBe('notes');
    expect(notes.desktop.state()).toEqual({ dark: false });
    desktop.look = { dark: true };
    desktop.tell();
    await vi.waitFor(() => expect(notes.desktop.state()).toEqual({ dark: true }));
    await notes.desktop.change({ dark: false });
    expect(desktop.change).toHaveBeenCalledWith({ dark: false });
    expect(await notes.desktop.keepKey('secret')).toBeUndefined();
    expect(desktop.keepKey).toHaveBeenCalledWith('secret');
    const [opened, quit] = [vi.fn(), vi.fn()];
    notes.onOpen(opened);
    notes.onQuit(quit);
    expect(link.open('notes', ['/home/yuzu/a.txt'])).toBe(true);
    expect(link.quit('notes')).toBe(true);
    expect(link.open('files', [])).toBe(false);
    await vi.waitFor(() => expect(quit).toHaveBeenCalled());
    expect(opened).toHaveBeenCalledWith(['/home/yuzu/a.txt']);
  });

  it('hears later what the shell said before it listened', async () => {
    const { link } = await shell();
    link.onChange(() => link.open('files', ['/early']));
    const files = await program(link, 'files');
    await vi.waitFor(() => expect(link.connected()).toEqual(['files']));
    // The word is there, and nobody has asked for it yet.
    await files.services.registry.list();
    link.open('files', ['/second']);
    await files.services.registry.list();
    const opened = vi.fn();
    files.onOpen(opened);
    expect(opened.mock.calls).toEqual([[['/early']], [['/second']]]);
  });

  it('starts a bundle by its path, and has the shell ask before one is removed', async () => {
    const { hub, link } = await shell();
    hub.setApps(APPS.map((app) => ({ ...app, system: app.id === 'files' })));
    const { registry } = (await program(link, 'files')).services;
    await registry.open('/tmp/Tea.app');
    expect(launch).toHaveBeenLastCalledWith('/tmp/Tea.app', []);
    await expect(registry.open('tea')).rejects.toThrow('no program tea');
    await expect(registry.remove('tea')).rejects.toThrow('no program tea');
    await expect(registry.remove('files')).rejects.toThrow('cannot be removed');
    expect(remove).not.toHaveBeenCalled();
    await registry.remove('notes');
    expect(remove).toHaveBeenCalledWith('notes');
  });

  it('gets only what its manifest asks for', async () => {
    const { link, desktop } = await shell((app) => app === 'files');
    const notes = await program(link, 'notes');
    await expect(notes.desktop.change({ dark: true })).rejects.toThrow('"desktop"');
    await expect(notes.desktop.keepKey(null)).rejects.toThrow('"desktop"');
    expect(desktop.keepKey).not.toHaveBeenCalled();
    await expect(notes.services.ipc.send('files', 'a', 1)).rejects.toThrow('"ipc"');
    expect(desktop.change).not.toHaveBeenCalled();
    const files = await program(link, 'files');
    const heard = vi.fn();
    notes.services.ipc.on('a', heard);
    await vi.waitFor(async () => expect(await files.services.ipc.send('notes', 'a', 1)).toBe(true));
    // Whom a message is from says the shell.
    await vi.waitFor(() =>
      expect(heard).toHaveBeenCalledWith({ from: 'files', topic: 'a', data: 1 }),
    );
  });

  it('comes to the next shell with all that it had shown the last one', async () => {
    const first = await shell();
    const notes = await program(first.link, 'notes');
    const heard = vi.fn();
    notes.services.ipc.on('hello', heard);
    await notes.services.dock.setBadge('7');
    await first.link.close();
    // What was asked just before the end fails, since nobody knows whether it was done.
    await new Promise((resolve) => setTimeout(resolve, 50));
    const late = notes.services.settings.get('none');
    const next = await shell();
    expect(await late).toBeUndefined();
    await vi.waitFor(() => expect(next.hub.look('notes').badge).toBe('7'));
    const files = await program(next.link, 'files');
    await vi.waitFor(async () =>
      expect(await files.services.ipc.send('notes', 'hello', null)).toBe(true),
    );
    await vi.waitFor(() => expect(heard).toHaveBeenCalled());
  });
});

describe('the socket of the shell', () => {
  it('is for this person alone, and for one shell', async () => {
    const { link } = await shell();
    expect((await stat(link.path)).mode & 0o777).toBe(0o600);
    expect((await stat(join(runtime, 'yuzu'))).mode & 0o777).toBe(0o700);
    expect((await stat(join(runtime, 'yuzu/key'))).mode & 0o777).toBe(0o600);
    await expect(shell()).rejects.toThrow('Another shell');
  });

  it('knows a program by its token and not by its word', async () => {
    const { link } = await shell();
    const [, ...rest] = link.token('notes').split('/');
    for (const token of ['', 'files', ['files', ...rest].join('/')]) {
      await expect(program(link, 'files', token)).rejects.toThrow('let this program go');
    }
    expect(link.connected()).toEqual([]);
  });

  /** Sends bytes as they are and waits until the shell hangs up. */
  const hangsUp = (path: string, bytes: Uint8Array): Promise<void> =>
    new Promise((resolve, reject) => {
      const socket = connect({ path }, () => socket.write(bytes));
      const timer = setTimeout(() => reject(new Error('It stays.')), 3000);
      socket.on('error', () => undefined);
      socket.once('close', () => {
        clearTimeout(timer);
        resolve();
      });
      socket.resume();
    });

  it('lets go of who sends nonsense, and the others stay', async () => {
    const { link } = await shell();
    const notes = await program(link, 'notes');
    const hello = encodeFrame({ type: 'hello', version: 1, token: link.token('files') });
    const call = encodeFrame({ type: 'call', id: 1, name: 'constructor', args: [] });
    for (const bytes of [
      new Uint8Array([255, 255, 255, 255]),
      new Uint8Array([0, 0, 0, 1, 0xc1]),
      encodeFrame([1, 2]),
      encodeFrame({ type: 'call', id: 1, name: 'registry.list', args: [] }),
      Buffer.concat([hello, call]),
      Buffer.concat([hello, hello]),
    ]) {
      await hangsUp(link.path, bytes);
    }
    expect(await notes.services.registry.list()).toHaveLength(APPS.length);
  });

  it('answers a call that is wrong with why, and goes on', async () => {
    const { link } = await shell();
    const { services } = await program(link, 'notes');
    const menus: unknown = [{ type: 'item', id: 'a', label: 'Not in a menu' }];
    await expect(
      services.applicationMenu.set(menus as Parameters<typeof services.applicationMenu.set>[0]),
    ).rejects.toThrow();
    await services.registry.open('files', ['/a']);
    expect(launch).toHaveBeenLastCalledWith('files', ['/a']);
  });

  it('presents floating system dialogs over the shell link IPC', async () => {
    const presenter = vi.fn(
      async (app: string, request: import('../src/index.js').SystemDialogRequest) => ({
        action: 'unlock',
        values: { app, password: `${request.title}:ok` },
      }),
    );
    const { link } = await shell(() => true, presenter);
    const { services } = await program(link, 'files');
    const result = await services.systemDialogs.present({
      title: 'Unlock “Backup”',
      description: 'Enter password.',
      fields: [{ id: 'password', kind: 'password', placeholder: 'Password' }],
      actions: [
        { id: 'cancel', label: 'Cancel', variant: 'secondary' },
        { id: 'unlock', label: 'Unlock', variant: 'primary' },
      ],
    });
    expect(presenter).toHaveBeenCalledWith(
      'files',
      expect.objectContaining({ title: 'Unlock “Backup”' }),
    );
    expect(result).toEqual({
      action: 'unlock',
      values: { app: 'files', password: 'Unlock “Backup”:ok' },
    });
  });
});
