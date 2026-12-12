// @vitest-environment happy-dom
/* SPDX-License-Identifier: Apache-2.0. */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import {
  unavailableAppearance,
  unavailableApplicationMenu,
  unavailableDialogs,
  unavailableInstance,
  unavailableLaunch,
  unavailableNotifications,
  unavailablePower,
  unavailableSecureStorage,
  unavailableTray,
  unavailableWindow,
  type AppHost,
  type ColorScheme,
  type PlatformInfo,
} from '@kgx/app';
import { describe, expect, it } from 'vitest';
import { serviceAccess, type ServiceEntry } from '../src/index.js';
import { fakeHost, settle } from './support.js';

function isServiceList(value: unknown): value is { readonly services: readonly ServiceEntry[] } {
  return (
    typeof value === 'object' && value !== null && Array.isArray(Reflect.get(value, 'services'))
  );
}

const raw: unknown = JSON.parse(
  readFileSync(resolve(import.meta.dirname, '../../../../bindings/catalogue.json'), 'utf8'),
);
if (!isServiceList(raw)) throw new Error('bindings/catalogue.json lists no services');
const catalogue = raw;

/** An `AppHost` with a working clipboard, appearance and lifecycle; the rest unavailable. */
function appHost() {
  const platform: PlatformInfo = { os: 'linux', engine: 'native' };
  const reason = 'not in this test';
  let clipboard: string | null = null;
  const appearance = new Set<(scheme: ColorScheme) => void>();
  const beforeQuit = new Set<() => void | Promise<void>>();
  const host: AppHost = {
    platform,
    window: unavailableWindow(platform, reason),
    clipboard: {
      support: { supported: true },
      readText: async () => clipboard,
      writeText: async (text) => {
        clipboard = text;
      },
    },
    notifications: unavailableNotifications(platform, reason),
    dialogs: unavailableDialogs(platform, reason),
    secureStorage: unavailableSecureStorage(platform, reason),
    appearance: {
      ...unavailableAppearance(platform, reason),
      support: { supported: true },
      colorScheme: async () => 'dark',
      onChange: (listener) => {
        appearance.add(listener);
        return () => appearance.delete(listener);
      },
    },
    lifecycle: {
      support: { supported: true },
      quit: async () => {
        for (const listener of beforeQuit) await listener();
      },
      onBeforeQuit: (listener) => {
        beforeQuit.add(listener);
        return () => beforeQuit.delete(listener);
      },
    },
    instance: unavailableInstance(platform, reason),
    launch: unavailableLaunch(platform, reason),
    applicationMenu: unavailableApplicationMenu(platform, reason),
    tray: unavailableTray(platform, reason),
    power: unavailablePower(platform, reason),
  };
  return { host, appearance };
}

const replies = (messages: readonly { readonly type: string }[], id: number) =>
  messages.filter((message) => 'id' in message && message.id === id);

describe('platform services through the protocol', () => {
  it('calls and reads exactly the members the catalogue lists', async () => {
    const { host } = appHost();
    const fake = fakeHost({ components: {}, services: serviceAccess(host, catalogue.services) });
    expect(fake.send({ type: 'hello' })[0]).toMatchObject({
      capabilities: ['patch', 'refs', 'windows', 'services'],
    });
    fake.send({
      type: 'service',
      id: 1,
      service: 'clipboard',
      member: 'writeText',
      args: ['copied'],
    });
    await settle();
    fake.send({ type: 'service', id: 2, service: 'clipboard', member: 'readText' });
    fake.send({ type: 'service', id: 3, service: 'platform', member: 'os' });
    fake.send({ type: 'service', id: 4, service: 'window', member: 'support' });
    fake.send({ type: 'service', id: 5, service: 'window', member: 'setTitle', args: ['x'] });
    fake.send({ type: 'service', id: 6, service: 'clipboard', member: 'constructor' });
    fake.send({ type: 'service', id: 7, service: '__proto__', member: 'polluted' });
    fake.send({ type: 'service', id: 8, service: 'dialogs.files', member: 'open' });
    await settle();
    expect(replies(fake.messages, 1)).toEqual([{ v: 1, type: 'result', id: 1, value: null }]);
    expect(replies(fake.messages, 2)).toEqual([{ v: 1, type: 'result', id: 2, value: 'copied' }]);
    expect(replies(fake.messages, 3)).toEqual([{ v: 1, type: 'result', id: 3, value: 'linux' }]);
    expect(replies(fake.messages, 4)).toEqual([
      { v: 1, type: 'result', id: 4, value: { supported: false, reason: 'not in this test' } },
    ]);
    expect(replies(fake.messages, 5)).toEqual([
      {
        v: 1,
        type: 'error',
        code: 'failed',
        message: 'UnsupportedError: window is not supported on linux (native): not in this test',
        id: 5,
      },
    ]);
    for (const id of [6, 7])
      expect(replies(fake.messages, id)[0]).toMatchObject({ code: 'denied' });
    // Listed in the catalogue, but this host has no portable file dialogs.
    expect(replies(fake.messages, 8)[0]).toMatchObject({
      code: 'failed',
      message: 'this host has no dialogs.files',
    });
  });

  it('streams a subscription until the host unsubscribes', () => {
    const { host, appearance } = appHost();
    const fake = fakeHost({ components: {}, services: serviceAccess(host, catalogue.services) });
    expect(
      fake.send({ type: 'subscribe', id: 1, service: 'appearance', member: 'onChange' }),
    ).toEqual([{ v: 1, type: 'result', id: 1, value: null }]);
    for (const listener of appearance) listener('light');
    expect(fake.messages.at(-1)).toEqual({ v: 1, type: 'stream', id: 1, args: ['light'] });
    expect(
      fake.send({ type: 'subscribe', id: 1, service: 'appearance', member: 'onChange' })[0],
    ).toMatchObject({
      code: 'bad-message',
    });
    fake.send({ type: 'unsubscribe', id: 1 });
    expect(appearance.size).toBe(0);
    expect(fake.send({ type: 'unsubscribe', id: 1 })[0]).toMatchObject({
      code: 'bad-message',
      id: 1,
    });
    expect(
      fake.send({ type: 'subscribe', id: 2, service: 'clipboard', member: 'readText' })[0],
    ).toMatchObject({
      code: 'denied',
    });
  });

  it('holds an awaited listener until the host replies', async () => {
    const { host } = appHost();
    const fake = fakeHost({ components: {}, services: serviceAccess(host, catalogue.services) });
    fake.send({ type: 'subscribe', id: 1, service: 'lifecycle', member: 'onBeforeQuit' });
    let quit = false;
    void host.lifecycle.quit().then(() => {
      quit = true;
    });
    await settle();
    const item = fake.messages.at(-1);
    expect(item).toEqual({ v: 1, type: 'stream', id: 1, args: [], reply: 1 });
    expect(quit).toBe(false);
    fake.send({ type: 'reply', id: 1 });
    await settle();
    expect(quit).toBe(true);
    expect(fake.send({ type: 'reply', id: 1 })[0]).toMatchObject({ code: 'bad-message' });
  });

  it('lets an unsubscribe release a listener still waiting for its reply', async () => {
    const { host } = appHost();
    const fake = fakeHost({ components: {}, services: serviceAccess(host, catalogue.services) });
    fake.send({ type: 'subscribe', id: 1, service: 'lifecycle', member: 'onBeforeQuit' });
    let quit = false;
    void host.lifecycle.quit().then(() => {
      quit = true;
    });
    await settle();
    fake.send({ type: 'unsubscribe', id: 1 });
    await settle();
    expect(quit).toBe(true);
  });

  it('denies every service when the runtime has none', async () => {
    const fake = fakeHost({ components: {} });
    fake.send({ type: 'service', id: 1, service: 'clipboard', member: 'readText' });
    await settle();
    expect(fake.messages.at(-1)).toMatchObject({ code: 'denied', id: 1 });
  });
});
