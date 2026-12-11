/* SPDX-License-Identifier: Apache-2.0. */
import { hasNativeTestRenderer, TestRenderer } from '@kgx/native/testing';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { has, resetPlatform, UnsupportedError, type PlatformInfo } from '../src/index.js';
import {
  createNativeAppHost,
  type DesktopServices,
  type NativeAppRenderer,
  type SecretEntry,
} from '../src/native/index.js';
import { appHostConformance } from '../src/testing/index.js';

const macos: PlatformInfo = { os: 'macos', engine: 'native' };

/** An in-memory secret store, so no test touches the developer's keychain. */
function memorySecrets() {
  const secrets = new Map<string, string>();
  return async (service: string, account: string): Promise<SecretEntry> => {
    const key = `${service}\0${account}`;
    return {
      getPassword: async () => secrets.get(key) ?? null,
      setPassword: async (password) => void secrets.set(key, password),
      deleteCredential: async () => secrets.delete(key),
    };
  };
}

/** Every renderer method the adapter uses, recording calls. */
function fullRenderer() {
  let clipboard: string | null = null;
  let respond: ((response: { tag: string; actionId?: string }) => void) | undefined;
  const renderer = {
    setWindowTitle: vi.fn(),
    activateWindow: vi.fn(),
    minimizeWindow: vi.fn(),
    zoomWindow: vi.fn(),
    toggleFullscreen: vi.fn(),
    getWindowSize: () => ({ width: 800, height: 600 }),
    isWindowActive: () => true,
    isWindowFullscreen: () => false,
    isWindowMaximized: () => false,
    getWindowInsets: () => ({ effective: { top: 28, right: 0, bottom: 0, left: 0 } }),
    notify: vi.fn(),
    dismissNotification: vi.fn(),
    onNotificationResponse: vi.fn((callback: typeof respond) => {
      respond = callback;
    }),
    setAppIdentity: vi.fn(),
    writeToClipboard: (text: string) => {
      clipboard = text;
    },
    readFromClipboard: () => clipboard,
    promptForPaths: vi.fn(async () => ['/tmp/a.txt']),
  } satisfies NativeAppRenderer;
  return {
    renderer,
    respond: (response: { tag: string; actionId?: string }) => respond?.(response),
  };
}

afterEach(() => resetPlatform());

describe('createNativeAppHost with every renderer method', () => {
  const create = () =>
    createNativeAppHost({
      renderer: fullRenderer().renderer,
      appId: 'dev.kgx.test',
      platform: macos,
      secrets: memorySecrets(),
      savePath: async () => '/tmp/saved.txt',
    });

  for (const check of appHostConformance({ create })) it(check.name, () => check.run());

  it('forwards window calls and reports the state', async () => {
    const { renderer } = fullRenderer();
    const host = createNativeAppHost({
      renderer,
      appId: 'dev.kgx.test',
      platform: macos,
      secrets: memorySecrets(),
    });
    await host.window.setTitle('Hello');
    await host.window.zoom();
    expect(renderer.setWindowTitle).toHaveBeenCalledWith('Hello');
    expect(renderer.zoomWindow).toHaveBeenCalledOnce();
    expect(await host.window.state()).toEqual({
      width: 800,
      height: 600,
      active: true,
      fullscreen: false,
      maximized: false,
      insets: { top: 28, right: 0, bottom: 0, left: 0 },
    });
  });

  it('credits notifications to the app and fans responses out to every listener', async () => {
    const { renderer, respond } = fullRenderer();
    const host = createNativeAppHost({
      renderer,
      appId: 'dev.kgx.test',
      appName: 'Test',
      platform: macos,
      secrets: memorySecrets(),
    });
    expect(renderer.setAppIdentity).toHaveBeenCalledWith('dev.kgx.test', 'Test');
    const first = vi.fn();
    const second = vi.fn();
    const stop = host.notifications.onResponse(first);
    host.notifications.onResponse(second);
    expect(renderer.onNotificationResponse).toHaveBeenCalledOnce();
    respond({ tag: 'build', actionId: 'open' });
    stop();
    respond({ tag: 'build' });
    expect(first.mock.calls).toEqual([[{ tag: 'build', actionId: 'open' }]]);
    expect(second.mock.calls).toEqual([[{ tag: 'build', actionId: 'open' }], [{ tag: 'build' }]]);
    await host.notifications.notify({
      tag: 'build',
      title: 'Done',
      actions: [{ id: 'open', label: 'Open' }],
    });
    expect(renderer.notify).toHaveBeenCalledWith({
      tag: 'build',
      title: 'Done',
      actions: [{ id: 'open', label: 'Open' }],
    });
  });

  it('keeps secrets under the app id and opens paths through the renderer', async () => {
    const secrets = vi.fn(memorySecrets());
    const { renderer } = fullRenderer();
    const host = createNativeAppHost({
      renderer,
      appId: 'dev.kgx.test',
      platform: macos,
      secrets,
      savePath: async () => null,
    });
    await host.secureStorage.set('hub', 'token');
    expect(secrets).toHaveBeenCalledWith('dev.kgx.test', 'hub');
    expect(await host.dialogs.openPaths({ multiple: true })).toEqual(['/tmp/a.txt']);
    expect(renderer.promptForPaths).toHaveBeenCalledWith({ multiple: true });
  });

  it('takes the save panel and the OS keyring from @kgx/platform-desktop', async () => {
    const { renderer } = fullRenderer();
    const bare = createNativeAppHost({ renderer, appId: 'dev.kgx.test', platform: macos });
    expect(bare.dialogs.support).toEqual({
      supported: false,
      reason:
        "pass desktop: await import('@kgx/platform-desktop') (or savePath) for the save panel",
    });
    expect(bare.secureStorage.support).toMatchObject({
      supported: false,
      reason: expect.stringContaining('OS keyring'),
    });
    // The real module, typed against DesktopServices; nothing here opens a panel or the keychain.
    const desktop: DesktopServices = await import('@kgx/platform-desktop');
    const host = createNativeAppHost({ renderer, appId: 'dev.kgx.test', platform: macos, desktop });
    expect([host.dialogs.support, host.secureStorage.support]).toEqual([
      { supported: true },
      { supported: true },
    ]);
  });

  it('registers what it supports with platform.has()', () => {
    create();
    expect([has('window'), has('clipboard'), has('secureStorage'), has('appearance')]).toEqual([
      true,
      true,
      true,
      false,
    ]);
  });
});

describe('createNativeAppHost with a renderer that lacks services', () => {
  const clipboardOnly = () => {
    let text: string | null = null;
    return {
      readFromClipboard: () => text,
      writeToClipboard: (value: string) => {
        text = value;
      },
    };
  };
  const create = () =>
    createNativeAppHost({
      renderer: clipboardOnly(),
      appId: 'dev.kgx.test',
      platform: { os: 'windows', engine: 'native' },
      secrets: memorySecrets(),
    });

  for (const check of appHostConformance({ create })) it(check.name, () => check.run());

  it('names what is missing and never quietly does nothing', async () => {
    const host = create();
    expect(host.window.support).toEqual({
      supported: false,
      reason: expect.stringContaining('this renderer has no setWindowTitle'),
    });
    await expect(host.window.setTitle('x')).rejects.toBeInstanceOf(UnsupportedError);
    await expect(host.dialogs.openPaths()).rejects.toThrow(
      'dialogs is not supported on windows (native)',
    );
    expect(() => host.appearance.onChange(() => {})).toThrow(
      /does not report the system appearance/,
    );
  });
});

describe('createNativeAppHost on the engine test renderer', () => {
  // macOS and Windows; Linux builds have no test renderer yet (see @kgx/native/testing).
  it.skipIf(!hasNativeTestRenderer)('passes the conformance suite', async () => {
    const renderer = new TestRenderer({ width: 320, height: 240 });
    const create = () =>
      createNativeAppHost({
        renderer,
        appId: 'dev.kgx.test',
        platform: macos,
        secrets: memorySecrets(),
        savePath: async () => null,
      });
    for (const check of appHostConformance({ create })) await check.run();
    const host = create();
    expect([host.clipboard.support.supported, host.dialogs.support.supported]).toEqual([
      true,
      true,
    ]);
    expect(host.window.support).toMatchObject({ supported: false });
  });
});
