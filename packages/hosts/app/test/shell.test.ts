/* SPDX-License-Identifier: Apache-2.0. */
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { createNativeAppHost, type NativeAppOptions } from '../src/native/index.js';
import { UnsupportedError } from '../src/port/services.js';
import type { LaunchRequest } from '../src/port/lifecycle.js';
import { appHostConformance } from '../src/testing/index.js';

const linux = { os: 'linux', engine: 'native' } as const;
const macos = { os: 'macos', engine: 'native' } as const;
let directory: string;
beforeEach(async () => {
  directory = await mkdtemp(join(tmpdir(), 'kgx-shell-'));
});
afterEach(() => rm(directory, { recursive: true, force: true }));

function host(options: Partial<NativeAppOptions> = {}) {
  return createNativeAppHost({
    renderer: {},
    appId: 'dev.kgx.test',
    platform: linux,
    exit: vi.fn(),
    launch: { argv: [], cwd: directory },
    ...options,
  });
}

const opened = (target: ReturnType<typeof host>) =>
  new Promise<LaunchRequest[]>((resolve) => {
    const seen: LaunchRequest[] = [];
    target.launch.onOpen((request) => seen.push(request));
    setTimeout(() => resolve(seen), 10);
  });

it('quits after the before-quit listeners, once', async () => {
  const exit = vi.fn();
  const app = host({ exit, quitTimeoutMs: 50 });
  const order: string[] = [];
  app.lifecycle.onBeforeQuit(async () => {
    await new Promise((resolve) => setTimeout(resolve, 5));
    order.push('saved');
  });
  const first = app.lifecycle.quit();
  expect(app.lifecycle.quit()).toBe(first);
  expect(app.terminated()).toBe(first);
  await first;
  expect(order).toEqual(['saved']);
  expect(exit).toHaveBeenCalledOnce();
  expect(exit).toHaveBeenCalledWith(0);
});

it('takes over macOS quitting through platform-desktop, on the first listener', async () => {
  const exit = vi.fn();
  let onQuit: (() => void) | undefined;
  const installQuitHook = vi.fn((callback: () => void) => {
    onQuit = callback;
    return true;
  });
  const app = host({
    platform: macos,
    exit,
    title: 'Notes',
    desktop: {
      promptSaveFilePath: async () => null,
      createKeyringEntry: () => Promise.reject(new Error('unused')),
      installQuitHook,
    },
  });
  expect(installQuitHook).not.toHaveBeenCalled();
  const saved = vi.fn();
  app.lifecycle.onBeforeQuit(saved);
  app.lifecycle.onBeforeQuit(() => {});
  expect(installQuitHook).toHaveBeenCalledOnce();
  expect(installQuitHook).toHaveBeenCalledWith(expect.any(Function), 'Notes');
  onQuit?.();
  await vi.waitFor(() => expect(exit).toHaveBeenCalledWith(0));
  expect(saved).toHaveBeenCalledOnce();
});

it('reports macOS quitting unsupported without platform-desktop', async () => {
  const app = host({ platform: macos });
  expect(app.lifecycle.support).toEqual({
    supported: false,
    reason: expect.stringContaining("await import('@kgx/platform-desktop')"),
  });
  await expect(app.lifecycle.quit()).rejects.toBeInstanceOf(UnsupportedError);
});

it('delivers the deep links and files this launch was given', async () => {
  const file = join(directory, 'a.txt');
  await writeFile(file, 'x');
  const app = host({
    schemes: ['notes'],
    launch: { argv: ['notes://open/7', '--verbose', 'a.txt', 'nope.txt'], cwd: directory },
  });
  expect(await opened(app)).toEqual([
    { kind: 'url', url: 'notes://open/7' },
    { kind: 'file', path: file },
  ]);
});

it('reports macOS open events unsupported until the engine delivers them', () => {
  const app = host({ platform: macos });
  expect(app.launch.support.supported).toBe(false);
  expect(() => app.launch.onOpen(() => {})).toThrow(UnsupportedError);
});

it('forwards a second launch to the first and opens what it carried', async () => {
  let holder: string | undefined;
  const tryAcquireProcessOwner = vi.fn(async (dir: string) => {
    if (holder) return null;
    holder = dir;
    return { close: async () => {} };
  });
  const desktop = {
    promptSaveFilePath: async () => null,
    createKeyringEntry: () => Promise.reject(new Error('unused')),
    tryAcquireProcessOwner,
  };
  const first = host({ schemes: ['notes'], desktop, instanceDirectory: directory });
  const second = host({
    desktop,
    instanceDirectory: directory,
    launch: { argv: ['notes://from-second'], cwd: '/elsewhere' },
  });
  const launches = vi.fn();
  first.instance.onSecondLaunch(launches);
  const requests = opened(first);
  try {
    expect(await first.instance.requestLock()).toBe(true);
    expect(await second.instance.requestLock()).toBe(false);
    expect(launches).toHaveBeenCalledWith({ argv: ['notes://from-second'], cwd: '/elsewhere' });
    expect(await requests).toEqual([{ kind: 'url', url: 'notes://from-second' }]);
    expect(tryAcquireProcessOwner).toHaveBeenCalledWith(directory, { lockName: 'instance.lock' });
  } finally {
    await first.dispose();
    await second.dispose();
  }
});

it('passes the shared suite with every lifecycle service in place', async () => {
  const secrets = new Map<string, string>();
  const create = () =>
    host({
      desktop: {
        promptSaveFilePath: async () => null,
        createKeyringEntry: async (_service, account) => ({
          getPassword: async () => secrets.get(account) ?? null,
          setPassword: async (value) => void secrets.set(account, value),
          deleteCredential: async () => secrets.delete(account),
        }),
        tryAcquireProcessOwner: async () => ({ close: async () => {} }),
      },
    });
  for (const check of appHostConformance({ create })) await check.run();
  const app = create();
  expect(
    [app.lifecycle, app.instance, app.launch].map((service) => service.support.supported),
  ).toEqual([true, true, true]);
});
