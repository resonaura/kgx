/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { connect } from 'node:net';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { DBusConnection, Variant } from '@kgx/platform-desktop';
import { fakeBus, type FakeBus } from '../../../../packages/platform/desktop/test/dbus/daemon.js';
import { plain, Service } from '../../src/services/bus.js';
import { openWifi } from '../../src/services/network/manager.js';
import { savedSecurity, securityOf } from '../../src/services/network/settings.js';

const ROOT = '/org/freedesktop/NetworkManager';
const NM = 'org.freedesktop.NetworkManager';
const v = (signature: string, value: unknown): Variant => new Variant(signature, value);
const dict = (values: Readonly<Record<string, unknown>>): ReadonlyMap<string, unknown> =>
  new Map(Object.entries(values));
const ssid = (name: string): Variant => v('ay', [...Buffer.from(name)]);
const point = (name: string, strength: number, flags: number, privacy = 0) => ({
  Ssid: ssid(name),
  Strength: v('y', strength),
  Flags: v('u', privacy),
  WpaFlags: v('u', 0),
  RsnFlags: v('u', flags),
});
const PSK = 0x100;
const SAE = 0x400;

type Answer = { readonly signature: string; readonly body: readonly unknown[] };
let bus: FakeBus;
let client: DBusConnection;
let properties: Record<string, Record<string, Variant>>;
let answers: Record<string, Answer>;
const report = vi.fn();

beforeEach(async () => {
  bus = await fakeBus();
  bus.daemon = ({ member = '', path = '', body = [] }) =>
    member === 'GetAll'
      ? { signature: 'a{sv}', body: [dict(properties[`${path} ${String(body[0])}`] ?? {})] }
      : (answers[`${path} ${member}`] ?? answers[member] ?? { signature: '', body: [] });
  const socket = connect({ path: bus.path });
  await new Promise((resolve) => socket.once('connect', resolve));
  client = await DBusConnection.connect(socket, 1000);
  answers = {
    GetNameOwner: { signature: 's', body: [':1.42'] },
    GetDevices: { signature: 'ao', body: [['/dev/0', '/dev/1']] },
    ListConnections: { signature: 'ao', body: [['/saved/1']] },
    GetSettings: {
      signature: 'a{sa{sv}}',
      body: [
        dict({
          connection: dict({ id: v('s', 'Дім'), autoconnect: v('b', false) }),
          '802-11-wireless': dict({ ssid: ssid('Дім'), 'cloned-mac-address': v('ay', [1, 2]) }),
          '802-11-wireless-security': dict({ 'key-mgmt': v('s', 'sae') }),
        }),
      ],
    },
    ActivateConnection: { signature: 'o', body: ['/active/1'] },
    AddAndActivateConnection: { signature: 'oo', body: ['/saved/2', '/active/1'] },
  };
  properties = {
    [`/dev/0 ${NM}.Device`]: { DeviceType: v('u', 1) },
    [`/dev/1 ${NM}.Device`]: { DeviceType: v('u', 2), Ip4Config: v('o', '/ip/1') },
    [`${ROOT} ${NM}`]: { WirelessEnabled: v('b', true) },
    [`/dev/1 ${NM}.Device.Wireless`]: {
      AccessPoints: v('ao', ['/ap/1', '/ap/2', '/ap/3', '/ap/4']),
      ActiveAccessPoint: v('o', '/ap/3'),
      HwAddress: v('s', '02:00:5E:10:00:02'),
      PermHwAddress: v('s', '02:00:5E:10:00:01'),
      LastScan: v('x', 10n),
    },
    '/active/1 org.freedesktop.NetworkManager.Connection.Active': { State: v('u', 2) },
    [`/ip/1 ${NM}.IP4Config`]: {
      AddressData: v('aa{sv}', [dict({ address: v('s', '192.0.2.24') })]),
      NameserverData: v('aa{sv}', [dict({ address: v('s', '192.0.2.1') })]),
      Gateway: v('s', '192.0.2.1'),
    },
    [`/ap/1 ${NM}.AccessPoint`]: point('Дім', 60, SAE),
    [`/ap/2 ${NM}.AccessPoint`]: point('Cafe', 40, 0),
    [`/ap/3 ${NM}.AccessPoint`]: point('Office', 90, PSK),
    [`/ap/4 ${NM}.AccessPoint`]: point('Locked', 30, PSK | SAE),
  };
});
afterEach(async () => {
  client.close();
  await bus.close();
  vi.clearAllMocks();
});

const asked = (member: string) => bus.received.filter((call) => call.member === member);
const open = async () => {
  const { port, stop } = await openWifi(new Service(client, NM), report);
  if (!port.more) throw new Error('The host can do nothing more');
  return { port, stop, more: port.more };
};

it('shows networks, what is saved of them and the address of the device', async () => {
  const { port, stop } = await open();
  const { networks, saved, address } = port.state();
  expect(address).toBe('02:00:5e:10:00:01');
  expect(saved).toEqual([{ name: 'Дім', security: 'wpa3', autoJoin: false }]);
  expect(networks.map(({ name, connected, known, security }) => [name, connected, known, security]))
    // The order is by what is connected and near.
    .toEqual(
      expect.arrayContaining([
        ['Office', true, false, 'wpa2'],
        ['Дім', false, true, 'wpa3'],
        ['Cafe', false, false, 'none'],
        ['Locked', false, false, 'wpa2-wpa3'],
      ]),
    );
  stop();
});

it('joins what it can, and asks for a password where it has none', async () => {
  const { port, stop, more } = await open();
  port.connect('/ap/1');
  await vi.waitFor(() =>
    expect(asked('ActivateConnection')[0]?.body).toEqual(['/saved/1', '/dev/1', '/ap/1']),
  );
  port.connect('/ap/2');
  await vi.waitFor(() => expect(asked('AddAndActivateConnection')).toHaveLength(1));
  port.connect('/ap/4');
  await vi.waitFor(() => expect(port.state().asking).toMatchObject({ wrong: false }));
  await more.join({ name: 'Locked', security: 'wpa2-wpa3', password: 'made for a test' });
  expect(port.state().asking).toBeUndefined();
  const [settings, device, near] = asked('AddAndActivateConnection')[1]?.body ?? [];
  expect([device, near]).toEqual(['/dev/1', '/ap/4']);
  expect(plain(settings)).toMatchObject({
    connection: { id: 'Locked', type: '802-11-wireless' },
    '802-11-wireless-security': { 'key-mgmt': 'wpa-psk', psk: 'made for a test' },
  });
  expect(asked('Delete')).toHaveLength(0);
  stop();
});

it('forgets a password that the network refused, and asks again for one that is saved', async () => {
  properties['/active/1 org.freedesktop.NetworkManager.Connection.Active'] = { State: v('u', 4) };
  const { port, stop, more } = await open();
  await expect(
    more.join({ name: 'Locked', security: 'wpa2', password: 'not the right one' }),
  ).rejects.toThrow('did not take');
  expect(asked('Delete').map(({ path }) => path)).toEqual(['/saved/2']);
  port.connect('/ap/1');
  await vi.waitFor(() => expect(port.state().asking).toMatchObject({ wrong: true }));
  more.dismiss();
  expect(port.state().asking).toBeUndefined();
  stop();
});

it('changes one setting and gives all others back with their types', async () => {
  const { stop, more } = await open();
  await more.setAutoJoin('Дім', true);
  const [first] = asked('Update')[0]?.body ?? [];
  expect(plain(first)).toMatchObject({
    connection: { id: 'Дім', autoconnect: true },
    '802-11-wireless': { 'cloned-mac-address': [1, 2] },
    '802-11-wireless-security': { 'key-mgmt': 'sae' },
  });
  await more.setPrivacy('Дім', 'rotating');
  const [second] = asked('Update')[1]?.body ?? [];
  expect(plain(second)).toMatchObject({ '802-11-wireless': { 'assigned-mac-address': 'random' } });
  expect(plain(second)).not.toHaveProperty(['802-11-wireless', 'cloned-mac-address']);
  await more.forget('Дім');
  expect(asked('Delete')[0]?.path).toBe('/saved/1');
  await expect(more.forget('Nowhere')).rejects.toThrow('not saved');
  stop();
});

it('tells where the network leads, and gives a password only when it is asked for', async () => {
  answers.GetSecrets = {
    signature: 'a{sa{sv}}',
    body: [dict({ '802-11-wireless-security': dict({ psk: v('s', 'made for a test') }) })],
  };
  const { stop, more } = await open();
  await expect(more.details('Office')).resolves.toEqual({
    privacy: 'off',
    address: '02:00:5e:10:00:02',
    ip: '192.0.2.24',
    router: '192.0.2.1',
    dns: ['192.0.2.1'],
  });
  expect(asked('GetSecrets')).toHaveLength(0);
  await expect(more.password('Дім')).resolves.toBe('made for a test');
  stop();
});

it('looks for networks until the device says that it has looked', async () => {
  const { port, stop, more } = await open();
  more.scan();
  more.scan();
  expect(port.state().scanning).toBe(true);
  await vi.waitFor(() => expect(asked('RequestScan')).toHaveLength(1));
  const at = `/dev/1 ${NM}.Device.Wireless`;
  properties[at] = { ...properties[at], LastScan: v('x', 20n) };
  bus.signal({
    sender: ':1.42',
    path: '/dev/1',
    interface: 'org.freedesktop.DBus.Properties',
    member: 'PropertiesChanged',
    signature: 'sa{sv}as',
    body: ['x', new Map(), []],
  });
  await vi.waitFor(() => expect(port.state()).not.toHaveProperty('scanning'));
  port.enable(false);
  await vi.waitFor(() => expect(asked('Set')[0]?.body?.[2]).toEqual(v('b', false)));
  stop();
  expect(report).not.toHaveBeenCalled();
});

it('is not there without a wireless device', async () => {
  answers.GetDevices = { signature: 'ao', body: [['/dev/0']] };
  const { port, stop } = await open();
  expect(port.state().available).toBe(false);
  stop();
});

it('knows how networks are protected', () => {
  expect(securityOf({ Flags: 1, WpaFlags: 0, RsnFlags: 0 })).toBe('wep');
  expect(securityOf({ Flags: 1, WpaFlags: 0, RsnFlags: SAE })).toBe('wpa3');
  expect(securityOf({ Flags: 0, WpaFlags: 0, RsnFlags: 0x800 })).toBe('owe');
  expect(securityOf({ Flags: 1, WpaFlags: 0x200, RsnFlags: 0 })).toBe('enterprise');
  expect(savedSecurity({ '802-11-wireless-security': { 'key-mgmt': 'none' } })).toBe('wep');
  expect(savedSecurity({})).toBe('none');
});

it('knows the cable, also without a wireless device, but not one that leads elsewhere', async () => {
  properties[`/dev/0 ${NM}.Device`] = {
    DeviceType: v('u', 1),
    State: v('u', 100),
    Interface: v('s', 'enp3s0'),
    Ip4Config: v('o', '/ip/1'),
  };
  properties[`/dev/0 ${NM}.Device.Wired`] = { Speed: v('u', 1000) };
  const primary = (type: string) => {
    properties[`${ROOT} ${NM}`] = { PrimaryConnectionType: v('s', type) };
  };
  primary('802-11-wireless');
  const radio = await open();
  expect(radio.port.state()).not.toHaveProperty('cable');
  radio.stop();
  primary('802-3-ethernet');
  answers.GetDevices = { signature: 'ao', body: [['/dev/0']] };
  const wired = await open();
  expect(wired.port.state()).toEqual({
    available: false,
    enabled: false,
    networks: [],
    cable: {
      name: 'enp3s0',
      speed: 1000,
      ip: '192.0.2.24',
      router: '192.0.2.1',
      dns: ['192.0.2.1'],
    },
  });
  wired.stop();
});
