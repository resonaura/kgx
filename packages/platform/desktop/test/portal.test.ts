/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { connect } from 'node:net';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  DBusConnection,
  NoPortalError,
  pickPortalColor,
  promptPortalSave,
  promptSaveFilePath,
} from '../src/index.js';
import { Variant } from '../src/dbus/wire.js';
import { fakeBus, type FakeBus } from './dbus/daemon.js';

let bus: FakeBus;
beforeEach(async () => {
  bus = await fakeBus();
});
afterEach(() => bus.close());

const open = async (): Promise<DBusConnection> => {
  const socket = connect({ path: bus.path });
  await new Promise((resolve) => socket.once('connect', resolve));
  return DBusConnection.connect(socket, 1000);
};
/** A portal that answers at once with these results. */
const answers = (code: number, uris: readonly string[]): void => {
  bus.daemon = ({ member, body = [] }) => {
    if (member !== 'SaveFile') return { signature: '', body: [] };
    const options = body[2];
    const token = options instanceof Map ? options.get('handle_token') : undefined;
    const path = `/org/freedesktop/portal/desktop/request/1_7/${String(token?.value)}`;
    bus.signal({
      sender: ':1.9',
      path,
      interface: 'org.freedesktop.portal.Request',
      member: 'Response',
      signature: 'ua{sv}',
      body: [code, new Map([['uris', new Variant('as', uris)]])],
    });
    return { signature: 'o', body: [path] };
  };
};
const options = {
  title: 'Save',
  defaultName: 'a.png',
  defaultDirectory: '/home/me',
  filters: [{ name: 'Pictures', extensions: ['png'] }],
};

it('asks the desktop where to save', async () => {
  answers(0, ['file:///home/me/%D1%87%D0%B0%D0%B9.png']);
  expect(await promptPortalSave(options, open)).toBe('/home/me/чай.png');
  const call = bus.received.find(({ member }) => member === 'SaveFile');
  const given = call?.body?.[2];
  if (!(given instanceof Map)) throw new Error('No options came.');
  expect(given.get('current_name').value).toBe('a.png');
  expect(given.get('filters').value).toEqual([['Pictures', [[0, '*.[pP][nN][gG]']]]]);
});

it('gives nothing when the person cancels', async () => {
  answers(1, []);
  expect(await promptPortalSave(options, open)).toBeNull();
});

it('leaves it to the tools of the desktop where there is no portal', async () => {
  bus.daemon = ({ member }) =>
    member === 'SaveFile'
      ? { error: 'org.freedesktop.DBus.Error.ServiceUnknown' }
      : { signature: '', body: [] };
  await expect(promptPortalSave(options, open)).rejects.toThrow(NoPortalError);
  const runCommand = vi.fn(async () => ({ code: 0, stdout: '/home/me/b.png' }));
  const promptPortal = () => promptPortalSave(options, open);
  const deps = { runCommand, promptPortalSave: promptPortal };
  expect(await promptSaveFilePath(options, 'linux', deps)).toBe('/home/me/b.png');
});

describe('a color of the screen', () => {
  const reply = (code: number, color?: readonly unknown[]): void => {
    bus.daemon = ({ member, body = [] }) => {
      if (member !== 'PickColor') return { signature: '', body: [] };
      const token = body[1] instanceof Map ? body[1].get('handle_token') : undefined;
      const path = `/org/freedesktop/portal/desktop/request/1_7/${String(token?.value)}`;
      bus.signal({
        sender: ':1.9',
        path,
        interface: 'org.freedesktop.portal.Request',
        member: 'Response',
        signature: 'ua{sv}',
        body: [code, new Map(color ? [['color', new Variant('(ddd)', color)]] : [])],
      });
      return { signature: 'o', body: [path] };
    };
  };
  it('comes from the portal', async () => {
    reply(0, [1, 0.5, 0]);
    expect(await pickPortalColor(open)).toEqual([1, 0.5, 0]);
  });
  it('is none when the person cancels, and an error when it is missing', async () => {
    reply(1);
    expect(await pickPortalColor(open)).toBeNull();
    reply(2);
    await expect(pickPortalColor(open)).rejects.toThrow('could not be read');
  });
});
