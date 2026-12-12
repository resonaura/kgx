/* SPDX-License-Identifier: Apache-2.0. */
import { EventEmitter } from 'node:events';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { captureElectronLaunch } from '../../src/electron/main.js';
import type { LaunchRequest } from '../../src/port/lifecycle.js';
import { fixture } from './fake.js';

/** Electron's `app` as far as quitting, the instance lock and open events go. */
class FakeApp extends EventEmitter {
  isPackaged = true;
  ended = false;
  requestSingleInstanceLock = vi.fn(() => true);
  quit = vi.fn(() => {
    let prevented = false;
    this.emit('before-quit', { preventDefault: () => (prevented = true) });
    if (!prevented) this.ended = true;
  });
  /** What Electron does when the OS or a menu asks the app to open something. */
  open(event: 'open-url' | 'open-file', value: string) {
    const preventDefault = vi.fn();
    this.emit(event, { preventDefault }, value);
    return preventDefault;
  }
}

let directory: string;
beforeEach(async () => {
  directory = await mkdtemp(join(tmpdir(), 'kgx-electron-launch-'));
});
afterEach(() => rm(directory, { recursive: true, force: true }));

const settle = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

it('keeps the launch URL, open events and argv for the first listener', async () => {
  const file = join(directory, 'doc.txt');
  await writeFile(file, 'x');
  const app = new FakeApp();
  const launch = captureElectronLaunch(app, {
    schemes: ['notes'],
    argv: ['/App', 'notes://argv', 'doc.txt', '--flag'],
    cwd: directory,
  });
  expect(app.open('open-url', 'notes://event')).toHaveBeenCalled();
  app.open('open-url', 'other://ignored');
  expect(app.open('open-file', '/Users/a/b.txt')).toHaveBeenCalled();
  const seen: LaunchRequest[] = [];
  launch.launch.onOpen((request) => seen.push(request));
  await settle();
  expect(seen).toEqual([
    { kind: 'url', url: 'notes://argv' },
    { kind: 'file', path: file },
    { kind: 'url', url: 'notes://event' },
    { kind: 'file', path: '/Users/a/b.txt' },
  ]);
});

it('hands a second launch over without the app path or Chromium flags', async () => {
  const app = Object.assign(new FakeApp(), { isPackaged: false });
  const launch = captureElectronLaunch(app, { schemes: ['notes'], argv: ['/Electron', '.'] });
  const second = vi.fn();
  launch.instance.onSecondLaunch(second);
  const seen: LaunchRequest[] = [];
  launch.launch.onOpen((request) => seen.push(request));
  app.emit('second-instance', {}, ['/Electron', '--enable-x', '/app', 'notes://two'], '/w');
  expect(second).toHaveBeenCalledWith({ argv: ['--enable-x', 'notes://two'], cwd: '/w' });
  await settle();
  expect(seen).toEqual([{ kind: 'url', url: 'notes://two' }]);
  expect(await launch.instance.requestLock()).toBe(true);
  expect(await launch.instance.requestLock()).toBe(true);
  expect(app.requestSingleInstanceLock).toHaveBeenCalledOnce();
});

it('holds every quit until the before-quit listeners settle, once', async () => {
  const app = new FakeApp();
  const launch = captureElectronLaunch(app, { argv: ['/App'] });
  let finish: (() => void) | undefined;
  launch.lifecycle.onBeforeQuit(
    () =>
      new Promise<void>((resolve) => {
        finish = resolve;
      }),
  );
  app.quit();
  expect(app.ended).toBe(false);
  const quitting = launch.lifecycle.quit();
  expect(launch.lifecycle.quit()).toBe(quitting);
  finish?.();
  await quitting;
  expect(app.ended).toBe(true);
  expect(app.quit).toHaveBeenCalledTimes(2);
});

it('lets renderer code take part in quitting and receive launches across the bridge', async () => {
  const app = new FakeApp();
  const launch = captureElectronLaunch(app, { schemes: ['notes'], argv: ['/App', 'notes://cold'] });
  const f = await fixture({ launch });
  try {
    expect(await f.host.instance.requestLock()).toBe(true);
    const seen: LaunchRequest[] = [];
    f.host.launch.onOpen((request) => seen.push(request));
    await vi.waitFor(() => expect(seen).toEqual([{ kind: 'url', url: 'notes://cold' }]));
    const second = vi.fn();
    f.host.instance.onSecondLaunch(second);
    app.emit('second-instance', {}, ['/App', 'notes://warm'], '/w');
    await vi.waitFor(() => expect(seen).toHaveLength(2));
    expect(second).toHaveBeenCalledWith({ argv: ['notes://warm'], cwd: '/w' });

    const order: string[] = [];
    f.host.lifecycle.onBeforeQuit(async () => {
      await new Promise((resolve) => setTimeout(resolve, 10));
      order.push('renderer saved');
    });
    await f.host.lifecycle.quit();
    order.push('quit');
    expect(order).toEqual(['renderer saved', 'quit']);
    expect(app.ended).toBe(true);
  } finally {
    f.dispose();
  }
});

it('lets a quit go on when the renderer is unbound while it waits', async () => {
  const app = new FakeApp();
  const launch = captureElectronLaunch(app, { argv: ['/App'], quitTimeoutMs: 60_000 });
  const f = await fixture({ launch });
  f.host.lifecycle.onBeforeQuit(() => new Promise<void>(() => {}));
  const quitting = launch.lifecycle.quit();
  await settle();
  f.unbind();
  await quitting;
  expect(app.ended).toBe(true);
  f.dispose();
});

it('rejects lifecycle requests with malformed arguments', async () => {
  const f = await fixture({ launch: captureElectronLaunch(new FakeApp(), { argv: ['/App'] }) });
  try {
    for (const args of [[0], [1.5], ['1'], [], [1, 2]]) {
      const reply = await f.bridge.invoke({ op: 'lifecycle.quitReady', args } as never);
      expect(reply).toEqual({ ok: false, message: 'Invalid app host request.' });
    }
    const reply = await f.bridge.invoke({ op: 'launch.watch', args: [1] } as never);
    expect(reply.ok).toBe(false);
  } finally {
    f.dispose();
  }
});

it('reports the services unsupported until the app passes a captured launch', async () => {
  const f = await fixture();
  try {
    expect(f.host.lifecycle.support).toEqual({
      supported: false,
      reason: expect.stringContaining('captureElectronLaunch(app)'),
    });
    await expect(f.host.instance.requestLock()).rejects.toThrow('captureElectronLaunch');
    expect(() => f.host.launch.onOpen(() => {})).toThrow('captureElectronLaunch');
  } finally {
    f.dispose();
  }
});
