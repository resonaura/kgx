/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { connect } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { DBusConnection, Variant } from '@kgx/platform-desktop';
import { fakeBus, type FakeBus } from '../../../../packages/platform/desktop/test/dbus/daemon.js';
import { AGENT_PATH } from '../../src/services/bluetooth/agent.js';
import { openBluetooth } from '../../src/services/bluetooth/manager.js';
import { kindOf, modelOf } from '../../src/services/bluetooth/models.js';
import { Service } from '../../src/services/bus.js';

const v = (signature: string, value: unknown): Variant => new Variant(signature, value);
const dict = (values: Readonly<Record<string, unknown>>): ReadonlyMap<string, unknown> =>
  new Map(Object.entries(values));
const device = (values: Readonly<Record<string, Variant>>, charge?: number) =>
  dict({
    'org.bluez.Device1': dict(values),
    ...(charge === undefined ? {} : { 'org.bluez.Battery1': dict({ Percentage: v('y', charge) }) }),
  });

type Answer = { readonly signature: string; readonly body: readonly unknown[] };
let bus: FakeBus;
let client: DBusConnection;
let power: string;
let radio: Record<string, Variant>;
let devices: Record<string, ReadonlyMap<string, unknown>>;
let answers: Record<string, () => Answer | Promise<Answer>>;
const report = vi.fn();

beforeEach(async () => {
  power = await mkdtemp(join(tmpdir(), 'power-'));
  bus = await fakeBus();
  radio = { Powered: v('b', true), Alias: v('s', 'Desk') };
  devices = {
    '/hci0/a': device(
      {
        Paired: v('b', true),
        Connected: v('b', false),
        Alias: v('s', 'Headphones'),
        Icon: v('s', 'audio-headset'),
        Address: v('s', '02:00:5E:00:00:01'),
      },
      80,
    ),
    '/hci0/b': device({
      Paired: v('b', false),
      Name: v('s', 'Stranger'),
      Alias: v('s', 'Stranger'),
      RSSI: v('n', -40),
    }),
    '/hci0/c': device({ Paired: v('b', false), Alias: v('s', '02-00-5E'), RSSI: v('n', -40) }),
  };
  answers = { GetNameOwner: () => ({ signature: 's', body: [':1.42'] }) };
  bus.daemon = ({ member = '' }) =>
    member === 'GetManagedObjects'
      ? {
          signature: 'a{oa{sa{sv}}}',
          body: [dict({ '/hci0': dict({ 'org.bluez.Adapter1': dict(radio) }), ...devices })],
        }
      : (answers[member]?.() ?? { signature: '', body: [] });
  const socket = connect({ path: bus.path });
  await new Promise((resolve) => socket.once('connect', resolve));
  client = await DBusConnection.connect(socket, 1000);
});
afterEach(async () => {
  client.close();
  await bus.close();
  await rm(power, { recursive: true });
  vi.clearAllMocks();
});

const asked = (member: string) => bus.received.filter((call) => call.member === member);
const open = async () => {
  const { port, stop } = await openBluetooth(new Service(client, 'org.bluez'), report, { power });
  if (!port.more) throw new Error('The host can do nothing more');
  return { port, stop, more: port.more };
};
const toAgent = (member: string, signature: string, body: readonly unknown[]) =>
  bus.call({ path: AGENT_PATH, interface: 'org.bluez.Agent1', member, signature, body });

it('shows paired devices, connects them and turns the radio off', async () => {
  const { port, stop } = await open();
  expect(port.state()).toEqual({
    available: true,
    enabled: true,
    devices: [
      {
        id: '/hci0/a',
        name: 'Headphones',
        connected: false,
        kind: 'headphones',
        address: '02:00:5E:00:00:01',
        charge: { whole: { level: 80 } },
      },
    ],
  });
  port.connect('/hci0/a', true);
  expect(port.state().devices[0]?.busy).toBe(true);
  await vi.waitFor(() => expect(asked('Connect')[0]?.path).toBe('/hci0/a'));
  await vi.waitFor(() => expect(port.state().devices[0]).not.toHaveProperty('busy'));
  port.enable(false);
  await vi.waitFor(() =>
    expect(asked('Set').at(-1)).toMatchObject({
      path: '/hci0',
      body: ['org.bluez.Adapter1', 'Powered', v('b', false)],
    }),
  );
  stop();
});

it('looks for devices and is seen only while somebody looks', async () => {
  const { port, stop, more } = await open();
  expect(port.state()).not.toHaveProperty('nearby');
  radio = { ...radio, Discovering: v('b', true), Discoverable: v('b', true) };
  const first = more.search();
  const second = more.search();
  await vi.waitFor(() => expect(asked('StartDiscovery')).toHaveLength(1));
  expect(port.state()).toMatchObject({ searching: true, visible: 'Desk' });
  // One that does not tell its name is not shown by its address.
  expect(port.state().nearby?.map(({ name }) => name)).toEqual(['Stranger']);
  first();
  first();
  expect(asked('StopDiscovery')).toHaveLength(0);
  second();
  await vi.waitFor(() => expect(asked('StopDiscovery')).toHaveLength(1));
  const seen = () =>
    asked('Set')
      .filter(({ body }) => body?.[1] === 'Discoverable')
      .map(({ body }) => body?.[2]);
  await vi.waitFor(() => expect(seen()).toEqual([v('b', true), v('b', false)]));
  stop();
});

it('pairs after the person has compared the code, and trusts the device then', async () => {
  const { port, stop, more } = await open();
  expect(asked('RegisterAgent')[0]?.body).toEqual([AGENT_PATH, 'KeyboardDisplay']);
  answers.Pair = async () => {
    const reply = await toAgent('RequestConfirmation', 'ou', ['/hci0/b', 4821]);
    if (reply.kind === 'error') throw new Error('The person did not agree');
    return { signature: '', body: [] };
  };
  const paired = more.pair('/hci0/b');
  await vi.waitFor(() =>
    expect(port.state().asking).toEqual({ device: 'Stranger', kind: 'compare', code: '004821' }),
  );
  more.answer(true);
  await paired;
  expect(port.state()).not.toHaveProperty('asking');
  expect(asked('Set').at(-1)).toMatchObject({
    path: '/hci0/b',
    body: ['org.bluez.Device1', 'Trusted', v('b', true)],
  });
  expect(asked('Connect').at(-1)?.path).toBe('/hci0/b');
  stop();
});

it('gives a device no more than the person allows', async () => {
  const { port, stop, more } = await open();
  const pin = toAgent('RequestPinCode', 'o', ['/hci0/b']);
  await vi.waitFor(() => expect(port.state().asking?.kind).toBe('enter'));
  more.answer(true, '1234');
  expect((await pin).body).toEqual(['1234']);
  const key = toAgent('RequestPasskey', 'o', ['/hci0/b']);
  await vi.waitFor(() => expect(port.state().asking?.kind).toBe('enter'));
  more.answer(true, 'letters');
  expect((await key).kind).toBe('error');
  // A paired device uses what it offers, and a stranger has to ask.
  expect((await toAgent('AuthorizeService', 'os', ['/hci0/a', 'x'])).kind).toBe('return');
  const stranger = toAgent('AuthorizeService', 'os', ['/hci0/b', 'x']);
  await vi.waitFor(() => expect(port.state().asking?.kind).toBe('allow'));
  more.answer(false);
  expect((await stranger).kind).toBe('error');
  await toAgent('DisplayPasskey', 'ouq', ['/hci0/b', 77, 0]);
  expect(port.state().asking).toEqual({ device: 'Stranger', kind: 'show', code: '000077' });
  await toAgent('Cancel', '', []);
  expect(port.state()).not.toHaveProperty('asking');
  stop();
});

it('forgets and renames, and reads what the kernel knows of a controller', async () => {
  const folder = join(power, 'xpadneo_battery_0');
  await mkdir(join(folder, 'device'), { recursive: true });
  await Promise.all([
    writeFile(join(folder, 'scope'), 'Device\n'),
    writeFile(join(folder, 'capacity_level'), 'Normal\n'),
    writeFile(join(folder, 'status'), 'Charging\n'),
    writeFile(
      join(folder, 'device', 'uevent'),
      'HID_ID=0005:0000045E\nHID_UNIQ=02:00:5e:00:00:09\n',
    ),
  ]);
  devices['/hci0/d'] = device({
    Paired: v('b', true),
    Connected: v('b', true),
    Alias: v('s', 'Controller'),
    Address: v('s', '02:00:5E:00:00:09'),
    Icon: v('s', 'input-gaming'),
    Modalias: v('s', 'usb:v045Ep0B13d0509'),
  });
  const { port, stop, more } = await open();
  expect(port.state().devices.find(({ id }) => id === '/hci0/d')).toMatchObject({
    kind: 'gamepad',
    maker: 'Microsoft',
    model: 'Xbox Wireless Controller',
    charge: { whole: { level: 55, charging: true } },
  });
  await more.rename('/hci0/d', 'Couch');
  expect(asked('Set').at(-1)?.body).toEqual(['org.bluez.Device1', 'Alias', v('s', 'Couch')]);
  await more.forget('/hci0/d');
  expect(asked('RemoveDevice')[0]).toMatchObject({ path: '/hci0', body: ['/hci0/d'] });
  stop();
});

it('knows what a device is by its numbers and its class', () => {
  expect(modelOf('bluetooth:v004Cp2014d0B00')).toEqual({
    maker: 'Apple',
    model: 'AirPods Pro 2',
    kind: 'earbuds',
  });
  expect(modelOf('usb:v046Dp1234d0001')).toEqual({ maker: 'Logitech' });
  expect(modelOf('bluetooth:v045Ep0B13d0509')).toEqual({});
  expect(modelOf('')).toEqual({});
  expect(kindOf('', 0x240414)).toBe('speaker');
  expect(kindOf('audio-card')).toBe('audio');
  expect(kindOf('scanner')).toBe('other');
});
