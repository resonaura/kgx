/* SPDX-License-Identifier: Apache-2.0. */
import { connect } from 'node:net';
import type { Duplex } from 'node:stream';
import { afterEach, describe, expect, it } from 'vitest';
import { DBusConnection } from '../../src/dbus/bus.js';
import { NO_REPLY_EXPECTED } from '../../src/dbus/message.js';
import { DBusError } from '../../src/dbus/objects.js';
import { Variant } from '../../src/dbus/wire.js';
import { fakeBus, type FakeBus } from './daemon.js';

let bus: FakeBus | undefined;
let client: DBusConnection | undefined;

afterEach(async () => {
  client?.close();
  await bus?.close();
  client = undefined;
  bus = undefined;
});

function socket(path: string): Promise<Duplex> {
  return new Promise((resolve, reject) => {
    const s = connect({ path }, () => resolve(s));
    s.once('error', reject);
  });
}

async function start(): Promise<[FakeBus, DBusConnection]> {
  bus = await fakeBus();
  client = await DBusConnection.connect(await socket(bus.path), 1000);
  return [bus, client];
}

const face = {
  name: 'org.example.Echo',
  methods: {
    Echo: { in: 's', out: 's', call: ([text]: readonly unknown[]) => [`${String(text)}!`] },
    Fail: {
      in: '',
      out: '',
      call: () => {
        throw new DBusError('org.example.Error.Nope', 'no');
      },
    },
  },
  properties: { Size: { signature: 'u', get: () => 3 } },
  signals: { Changed: 'u' },
};

describe('D-Bus connection', () => {
  it('logs in as the Unix user and takes its unique name', async () => {
    const [daemon, connection] = await start();
    expect(daemon.login()).toBe(`AUTH EXTERNAL ${Buffer.from('1000').toString('hex')}`);
    expect(connection.name).toBe(':1.7');
  });

  it('turns error replies into DBusError', async () => {
    const [daemon, connection] = await start();
    daemon.daemon = () => ({ error: 'org.freedesktop.DBus.Error.AccessDenied' });
    await expect(
      connection.call({
        destination: 'org.freedesktop.DBus',
        path: '/org/freedesktop/DBus',
        member: 'X',
      }),
    ).rejects.toMatchObject({
      type: 'org.freedesktop.DBus.Error.AccessDenied',
      message: 'refused',
    });
  });

  it('answers calls to exported objects, with errors for the rest', async () => {
    const [daemon, connection] = await start();
    connection.export('/org/example', face);
    const reply = await daemon.call({
      path: '/org/example',
      interface: 'org.example.Echo',
      member: 'Echo',
      signature: 's',
      body: ['hi'],
    });
    expect(reply).toMatchObject({ kind: 'return', body: ['hi!'] });
    const errors = await Promise.all([
      daemon.call({ path: '/org/example', interface: 'org.example.Echo', member: 'Fail' }),
      daemon.call({ path: '/org/example', member: 'Echo', signature: 'u', body: [1] }),
      daemon.call({ path: '/org/example', interface: 'org.example.Other', member: 'Echo' }),
      daemon.call({ path: '/nowhere', member: 'Echo' }),
      daemon.call({ path: '/org/example', member: 'Missing' }),
    ]);
    expect(errors.map((message) => message.errorName)).toEqual([
      'org.example.Error.Nope',
      'org.freedesktop.DBus.Error.InvalidArgs',
      'org.freedesktop.DBus.Error.UnknownInterface',
      'org.freedesktop.DBus.Error.UnknownObject',
      'org.freedesktop.DBus.Error.UnknownMethod',
    ]);
  });

  it('serves properties, introspection and Ping', async () => {
    const [daemon, connection] = await start();
    connection.export('/org/example', face);
    const properties = 'org.freedesktop.DBus.Properties';
    const get = await daemon.call({
      path: '/org/example',
      interface: properties,
      member: 'Get',
      signature: 'ss',
      body: ['org.example.Echo', 'Size'],
    });
    expect(get.body).toEqual([new Variant('u', 3)]);
    const all = await daemon.call({
      path: '/org/example',
      interface: properties,
      member: 'GetAll',
      signature: 's',
      body: ['org.example.Echo'],
    });
    expect(all.body).toEqual([new Map([['Size', new Variant('u', 3)]])]);
    const set = await daemon.call({
      path: '/org/example',
      interface: properties,
      member: 'Set',
      signature: 'ssv',
      body: ['org.example.Echo', 'Size', new Variant('u', 4)],
    });
    expect(set.errorName).toBe('org.freedesktop.DBus.Error.PropertyReadOnly');
    const xml = await daemon.call({
      path: '/org/example',
      interface: 'org.freedesktop.DBus.Introspectable',
      member: 'Introspect',
    });
    expect(xml.body?.[0]).toContain(
      '<method name="Echo"><arg type="s" direction="in"/><arg type="s" direction="out"/></method>',
    );
    expect(xml.body?.[0]).toContain('<signal name="Changed"><arg type="u"/></signal>');
    const parent = await daemon.call({
      path: '/org',
      interface: 'org.freedesktop.DBus.Introspectable',
      member: 'Introspect',
    });
    expect(parent.body?.[0]).toContain('<node name="example"/>');
    const ping = await daemon.call({
      path: '/',
      interface: 'org.freedesktop.DBus.Peer',
      member: 'Ping',
    });
    expect(ping.kind).toBe('return');
  });

  it('sends no reply to a caller that wants none', async () => {
    const [daemon, connection] = await start();
    let calls = 0;
    connection.export('/org/example', {
      name: 'org.example.Count',
      methods: {
        Hit: {
          in: '',
          out: '',
          call: () => {
            calls += 1;
            return [];
          },
        },
      },
    });
    void daemon.call({ path: '/org/example', member: 'Hit', flags: NO_REPLY_EXPECTED });
    const echo = await daemon.call({
      path: '/',
      interface: 'org.freedesktop.DBus.Peer',
      member: 'Ping',
    });
    expect(echo.kind).toBe('return');
    expect(calls).toBe(1);
    expect(daemon.received.filter((message) => message.kind !== 'call')).toHaveLength(1);
  });

  it('delivers matching signals and asks the bus for them', async () => {
    const [daemon, connection] = await start();
    const seen: unknown[] = [];
    const stop = await connection.subscribe(
      { interface: 'org.example.Echo', member: 'Changed', arg0: 'a' },
      (body, sender) => seen.push([...body, sender]),
    );
    const addMatch = daemon.received.find((message) => message.member === 'AddMatch');
    expect(addMatch?.body).toEqual([
      "type='signal',interface='org.example.Echo',member='Changed',arg0='a'",
    ]);
    daemon.signal({
      path: '/x',
      interface: 'org.example.Echo',
      member: 'Changed',
      signature: 's',
      body: ['b'],
      sender: ':1.3',
    });
    daemon.signal({
      path: '/x',
      interface: 'org.example.Echo',
      member: 'Changed',
      signature: 's',
      body: ['a'],
      sender: ':1.3',
    });
    await connection.call({
      destination: 'org.freedesktop.DBus',
      path: '/org/freedesktop/DBus',
      member: 'Ping',
    });
    expect(seen).toEqual([['a', ':1.3']]);
    await stop();
    expect(daemon.received.some((message) => message.member === 'RemoveMatch')).toBe(true);
  });

  it('fails waiting calls when the bus goes away', async () => {
    const [daemon, connection] = await start();
    daemon.daemon = () => undefined;
    const waiting = connection.call({
      destination: 'org.freedesktop.DBus',
      path: '/org/freedesktop/DBus',
      member: 'Silent',
    });
    const closed = new Promise<void>((resolve) => connection.onClose(() => resolve()));
    const failed = expect(waiting).rejects.toThrow(/closed/);
    await daemon.close();
    bus = undefined;
    await failed;
    await closed;
    expect(connection.closed).toBe(true);
  });
});
