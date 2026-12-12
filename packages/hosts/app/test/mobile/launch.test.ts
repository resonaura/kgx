/* SPDX-License-Identifier: Apache-2.0. */
import { afterEach, expect, it, vi } from 'vitest';
import { createMobileAppHost, type MobileLinking } from '../../src/mobile/index.js';
import { resetPlatform, UnsupportedError, type LaunchRequest } from '../../src/index.js';

afterEach(() => resetPlatform());

/** React Native's Linking: the launch URL once read, and a `url` event per later link. */
function linking(initial: Promise<string | null | undefined>) {
  const handlers = new Set<(event: { url: string }) => void>();
  const remove = vi.fn();
  const api: MobileLinking = {
    getInitialURL: () => initial,
    addEventListener(_type, handler) {
      handlers.add(handler);
      return {
        remove: () => {
          remove();
          handlers.delete(handler);
        },
      };
    },
  };
  return { api, remove, emit: (url: string) => handlers.forEach((handler) => handler({ url })) };
}

const host = (Linking?: MobileLinking) =>
  createMobileAppHost({
    appId: 'dev.kgx.test',
    modules: { Platform: { OS: 'ios', Version: '20' }, Linking },
  });

it('opens the launch link first, then links that came while it was read', async () => {
  let resolve: ((url: string) => void) | undefined;
  const link = linking(
    new Promise((done) => {
      resolve = done;
    }),
  );
  const app = await host(link.api);
  link.emit('notes://early');
  const seen: LaunchRequest[] = [];
  app.launch.onOpen((request) => seen.push(request));
  resolve?.('notes://launch');
  await vi.waitFor(() => expect(seen).toHaveLength(2));
  link.emit('file:///private/var/Inbox/a%20b.pdf');
  link.emit('x'.repeat(40_000));
  link.emit('file://%zz');
  expect(seen).toEqual([
    { kind: 'url', url: 'notes://launch' },
    { kind: 'url', url: 'notes://early' },
    { kind: 'file', path: '/private/var/Inbox/a b.pdf' },
  ]);
  app.dispose();
  expect(link.remove).toHaveBeenCalledOnce();
});

it('still opens later links when the launch link cannot be read', async () => {
  const errors: unknown[] = [];
  const onError = (error: unknown) => errors.push(error);
  process.on('uncaughtException', onError);
  try {
    const link = linking(Promise.reject(new Error('no activity')));
    const app = await host(link.api);
    const seen: LaunchRequest[] = [];
    app.launch.onOpen((request) => seen.push(request));
    await vi.waitFor(() => expect(errors).toEqual([new Error('no activity')]));
    link.emit('notes://after');
    expect(seen).toEqual([{ kind: 'url', url: 'notes://after' }]);
    app.dispose();
  } finally {
    process.off('uncaughtException', onError);
  }
});

it('reports what mobile OSes decide for the app', async () => {
  const app = await host();
  expect(app.launch.support.supported).toBe(false);
  expect(() => app.launch.onOpen(() => {})).toThrow(UnsupportedError);
  await expect(app.lifecycle.quit()).rejects.toBeInstanceOf(UnsupportedError);
  expect(await app.instance.requestLock()).toBe(true);
  app.dispose();
  await expect(app.instance.requestLock()).rejects.toThrow('disposed');
});
