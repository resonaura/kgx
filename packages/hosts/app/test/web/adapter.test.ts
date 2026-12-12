/* SPDX-License-Identifier: Apache-2.0. */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { fileDialogs, has, platform, resetPlatform, UnsupportedError } from '../../src/index.js';
import { createWebAppHost } from '../../src/web/index.js';
import { appHostConformance } from '../../src/testing/index.js';
import { fixture } from './fake.js';

const dispose: Array<() => void> = [];
function create(options?: Parameters<typeof fixture>[0]) {
  const f = fixture(options);
  dispose.push(() => f.host.dispose());
  return f;
}
afterEach(() => {
  for (const stop of dispose.splice(0)) stop();
  resetPlatform();
});

for (const options of [{}, { worker: true }, { secure: false }]) {
  describe(`web conformance ${JSON.stringify(options)}`, () => {
    for (const check of appHostConformance({ create: () => create(options).host }))
      it(check.name, () => check.run());
  });
}

it('constructs safely outside a browser and reports unsupported services precisely', async () => {
  const host = createWebAppHost({ appId: 'dev.kgx.ssr' });
  dispose.push(() => host.dispose());
  for (const check of appHostConformance({ create: () => host })) await check.run();
  expect(host.platform).toEqual({ os: 'web', engine: 'web' });
  await expect(host.window.minimize()).rejects.toBeInstanceOf(UnsupportedError);
  await expect(host.secureStorage.get('account')).rejects.toThrow('OS keyring');
  expect(() => createWebAppHost({ appId: '' })).toThrow('app id');
});

it('preserves absent text versus empty text and propagates clipboard permission failures', async () => {
  const f = create();
  expect(await f.host.clipboard.readText()).toBeNull();
  await f.host.clipboard.writeText('');
  expect(await f.host.clipboard.readText()).toBe('');
  f.clipboardApi.read.mockRejectedValueOnce(new DOMException('Denied', 'NotAllowedError'));
  await expect(f.host.clipboard.readText()).rejects.toMatchObject({ name: 'NotAllowedError' });
  f.clipboardApi.writeText.mockRejectedValueOnce(new Error('write failed'));
  await expect(f.host.clipboard.writeText('text')).rejects.toThrow('write failed');
  expect(platform.engine).toBe('web');
  expect(has('clipboard')).toBe(true);
  expect(has('files.open')).toBe(true);
  expect(has('files.save')).toBe(true);
});

it('fans appearance changes out and releases listeners after unsubscribe/disposal', async () => {
  const f = create();
  const first = vi.fn();
  const second = vi.fn();
  const stop = f.host.appearance.onChange(first);
  f.host.appearance.onChange(second);
  expect(f.mediaListeners.size).toBe(1);
  f.changeAppearance(false);
  expect(first).toHaveBeenCalledWith('light');
  stop();
  f.changeAppearance(true);
  expect(first).toHaveBeenCalledTimes(1);
  expect(second).toHaveBeenCalledTimes(2);
  f.host.dispose();
  expect(f.mediaListeners.size).toBe(0);
  await expect(f.host.appearance.colorScheme()).rejects.toThrow('disposed');
  await expect(f.host.clipboard.readText()).rejects.toThrow('disposed');
  await expect(fileDialogs(f.host).open()).rejects.toThrow('disposed');
});

it('never includes unexpected clipboard contents in conformance errors', async () => {
  const f = create();
  const privateText = 'private data copied while a check runs';
  f.clipboardApi.read.mockResolvedValueOnce([
    { types: ['text/plain'], getType: async () => new Blob([privateText]) },
  ]);
  const check = appHostConformance({ create: () => f.host }).find((item) =>
    item.name.startsWith('reads back'),
  );
  if (!check) throw new Error('clipboard check missing');
  await expect(check.run()).rejects.toMatchObject({
    message: 'clipboard contents differ from the text written by the check',
  });
});

it('supports legacy media listeners and removes them when the last subscriber leaves', async () => {
  const callbacks = new Set<(event: { matches: boolean }) => void>();
  const media = {
    matches: false,
    addListener(listener: (event: { matches: boolean }) => void) {
      callbacks.add(listener);
    },
    removeListener(listener: (event: { matches: boolean }) => void) {
      callbacks.delete(listener);
    },
  };
  const host = createWebAppHost({
    appId: 'legacy',
    environment: { secureContext: true, matchMedia: () => media },
  });
  dispose.push(() => host.dispose());
  expect(await host.appearance.colorScheme()).toBe('light');
  const listener = vi.fn();
  const stop = host.appearance.onChange(listener);
  for (const callback of callbacks) callback({ matches: true });
  expect(listener).toHaveBeenCalledWith('dark');
  stop();
  expect(callbacks.size).toBe(0);
});

it('rejects clipboard use when only writeText exists instead of claiming full support', async () => {
  const host = createWebAppHost({
    appId: 'partial',
    environment: {
      secureContext: true,
      clipboard: { writeText: async () => {} } as never,
    },
  });
  dispose.push(() => host.dispose());
  expect(has('clipboard')).toBe(false);
  await expect(host.clipboard.writeText('text')).rejects.toBeInstanceOf(UnsupportedError);
});
