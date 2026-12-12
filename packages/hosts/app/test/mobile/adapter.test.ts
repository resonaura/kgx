/* SPDX-License-Identifier: Apache-2.0. */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { appHostConformance } from '../../src/testing/index.js';
import { createMobileAppHost } from '../../src/mobile/index.js';
import { fileDialogs, has, resetPlatform, UnsupportedError } from '../../src/index.js';
import { fixture } from './fake.js';

const cleanup: Array<() => void> = [];
async function create(os?: 'ios' | 'android') {
  const f = await fixture(os);
  cleanup.push(() => f.host.dispose());
  return f;
}
afterEach(() => {
  for (const stop of cleanup.splice(0)) stop();
  resetPlatform();
});
for (const os of ['ios', 'android'] as const)
  describe(`${os} shared conformance`, () => {
    for (const check of appHostConformance({ create: async () => (await create(os)).host }))
      it(check.name, check.run);
  });
describe('missing modules conformance', () => {
  for (const check of appHostConformance({
    create: async () => {
      const host = await createMobileAppHost({
        appId: 'empty',
        modules: { Platform: { OS: 'ios', Version: '20' } },
      });
      cleanup.push(() => host.dispose());
      return host;
    },
  }))
    it(check.name, check.run);
});

it('reports the exact platform and rejects desktop paths/window controls', async () => {
  const f = await create('android');
  expect(f.host.platform).toEqual({ os: 'android', engine: 'mobile', version: '40' });
  expect(has('clipboard')).toBe(true);
  expect(has('files.save')).toBe(true);
  await expect(f.host.dialogs.openPaths()).rejects.toBeInstanceOf(UnsupportedError);
  await expect(f.host.window.minimize()).rejects.toBeInstanceOf(UnsupportedError);
  await expect(createMobileAppHost({ appId: '', modules: f.modules })).rejects.toThrow('app id');
  await expect(
    createMobileAppHost({ appId: 'a', modules: { Platform: { OS: 'web', Version: 1 } } }),
  ).rejects.toThrow('web adapter');
});

it('keeps empty text distinct from absent text and propagates failed clipboard writes', async () => {
  const f = await create();
  expect(await f.host.clipboard.readText()).toBeNull();
  await f.host.clipboard.writeText('');
  expect(await f.host.clipboard.readText()).toBe('');
  f.clipboard.setStringAsync.mockResolvedValueOnce(false);
  await expect(f.host.clipboard.writeText('a')).rejects.toThrow('did not accept');
  f.clipboard.getStringAsync.mockRejectedValueOnce(new Error('paste denied'));
  await expect(f.host.clipboard.readText()).rejects.toThrow('paste denied');
});

it('fans appearance events out and cleans up without inventing a scheme for null', async () => {
  const f = await create();
  const first = vi.fn();
  const second = vi.fn();
  const stop = f.host.appearance.onChange(first);
  f.host.appearance.onChange(second);
  expect(f.mediaListeners.size).toBe(1);
  f.changeScheme('light');
  stop();
  f.changeScheme('dark');
  expect(first).toHaveBeenCalledOnce();
  expect(second).toHaveBeenCalledTimes(2);
  f.changeScheme(null);
  await expect(f.host.appearance.colorScheme()).rejects.toThrow('did not report');
  expect(second).toHaveBeenCalledTimes(2);
  f.host.dispose();
  expect(f.mediaListeners.size).toBe(0);
  await expect(f.host.clipboard.readText()).rejects.toThrow('disposed');
  await expect(fileDialogs(f.host).open()).rejects.toThrow('disposed');
});

it('isolates Unicode accounts and apps, serializes deletion and continues after a failed operation', async () => {
  const f = await create();
  const other = await createMobileAppHost({ appId: 'other', modules: f.modules });
  cleanup.push(() => other.dispose());
  await f.host.secureStorage.set('日本語 / + @', 'one');
  await other.secureStorage.set('日本語 / + @', 'two');
  expect(await f.host.secureStorage.get('日本語 / + @')).toBe('one');
  expect(await other.secureStorage.get('日本語 / + @')).toBe('two');
  expect([...f.secrets.keys()].every((key) => /^[\w.-]+$/.test(key))).toBe(true);
  expect(
    await Promise.all([
      f.host.secureStorage.delete('日本語 / + @'),
      f.host.secureStorage.delete('日本語 / + @'),
    ]),
  ).toEqual([true, false]);
  f.store.setItemAsync.mockRejectedValueOnce(new Error('keychain failure'));
  await expect(f.host.secureStorage.set('x', 'bad')).rejects.toThrow('keychain failure');
  await f.host.secureStorage.set('x', 'good');
  expect(await f.host.secureStorage.get('x')).toBe('good');
});

it('reports unavailable SecureStore explicitly and propagates availability errors', async () => {
  const f = await create();
  f.store.isAvailableAsync.mockResolvedValueOnce(false);
  const host = await createMobileAppHost({ appId: 'a', modules: f.modules });
  cleanup.push(() => host.dispose());
  await expect(host.secureStorage.get('account')).rejects.toBeInstanceOf(UnsupportedError);
  f.store.isAvailableAsync.mockRejectedValueOnce(new Error('probe failed'));
  await expect(createMobileAppHost({ appId: 'a', modules: f.modules })).rejects.toThrow(
    'probe failed',
  );
});
