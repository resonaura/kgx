/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { connect } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DBusConnection, Variant } from '@kgx/platform-desktop';
import { fakeBus, type FakeBus } from '../../../packages/platform/desktop/test/dbus/daemon.js';
import { Service } from '../src/services/bus.js';
import { openNotices, plainBody } from '../src/services/notices.js';
import { batteryOf, openBattery } from '../src/services/power.js';
import { openDisplay, openSession, withRestart } from '../src/services/session.js';
import { openSound, soundOf } from '../src/services/sound.js';

/** The unique name of the services. A real bus sends signals under it, never the known name. */
const OWNER = ':1.42';
const v = (signature: string, value: unknown): Variant => new Variant(signature, value);
const dict = (values: Readonly<Record<string, unknown>>): ReadonlyMap<string, unknown> =>
  new Map(Object.entries(values));

type Answer = { readonly signature: string; readonly body: readonly unknown[] };
let bus: FakeBus;
let client: DBusConnection;
let properties: Record<string, Record<string, Variant>>;
let answers: Record<string, Answer>;
const report = vi.fn();

beforeEach(async () => {
  bus = await fakeBus();
  properties = {};
  answers = { GetNameOwner: { signature: 's', body: [OWNER] } };
  bus.daemon = ({ member = '', path = '', body = [] }) => {
    if (member === 'GetAll') {
      return { signature: 'a{sv}', body: [dict(properties[`${path} ${String(body[0])}`] ?? {})] };
    }
    return answers[`${path} ${member}`] ?? answers[member] ?? { signature: '', body: [] };
  };
  const socket = connect({ path: bus.path });
  await new Promise((resolve) => socket.once('connect', resolve));
  client = await DBusConnection.connect(socket, 1000);
});
afterEach(async () => {
  client.close();
  await bus.close();
  vi.clearAllMocks();
});

const asked = (member: string) => bus.received.filter((call) => call.member === member);
const changed = (sender = OWNER): void =>
  bus.signal({
    sender,
    path: '/any',
    interface: 'org.freedesktop.DBus.Properties',
    member: 'PropertiesChanged',
    signature: 'sa{sv}as',
    body: ['x', new Map(), []],
  });

describe('the battery', () => {
  const DEVICE = '/org/freedesktop/UPower/devices/DisplayDevice org.freedesktop.UPower.Device';
  const PROFILES = '/org/freedesktop/UPower/PowerProfiles org.freedesktop.UPower.PowerProfiles';
  const open = (profiles = true) =>
    openBattery(
      new Service(client, 'org.freedesktop.UPower'),
      profiles ? new Service(client, 'org.freedesktop.UPower.PowerProfiles') : undefined,
      report,
    );

  it('follows the service by the owner of its name, also after a restart', async () => {
    properties[DEVICE] = {
      IsPresent: v('b', true),
      Percentage: v('d', 81.6),
      State: v('u', 2),
      TimeToEmpty: v('x', 7380n),
    };
    const { port, stop } = await open(false);
    expect(port.state()).toEqual({
      available: true,
      level: 82,
      charging: false,
      plugged: false,
      detail: '2 h 3 min left',
    });
    properties[DEVICE] = { ...properties[DEVICE], Percentage: v('d', 50) };
    changed();
    await vi.waitFor(() => expect(port.state().level).toBe(50));
    bus.signal({
      sender: 'org.freedesktop.DBus',
      path: '/org/freedesktop/DBus',
      interface: 'org.freedesktop.DBus',
      member: 'NameOwnerChanged',
      signature: 'sss',
      body: ['org.freedesktop.UPower', OWNER, ':1.99'],
    });
    properties[DEVICE] = { ...properties[DEVICE], Percentage: v('d', 40) };
    await vi.waitFor(() => expect(port.state().level).toBe(40));
    properties[DEVICE] = { ...properties[DEVICE], Percentage: v('d', 30) };
    changed(':1.99');
    await vi.waitFor(() => expect(port.state().level).toBe(30));
    stop();
    expect(report).not.toHaveBeenCalled();
  });

  it('has a saver only where the computer has power profiles', async () => {
    properties[PROFILES] = { ActiveProfile: v('s', 'power-saver') };
    const { port, stop } = await open();
    expect(port.state().lowPower).toBe(true);
    port.setLowPower(false);
    await vi.waitFor(() => expect(asked('Set')).toHaveLength(1));
    expect(asked('Set')[0]?.body?.[2]).toEqual(v('s', 'balanced'));
    stop();
    expect(batteryOf({ State: 4 }, undefined)).toMatchObject({ plugged: true, charging: false });
    expect(batteryOf({}, undefined)).not.toHaveProperty('lowPower');
    expect(
      batteryOf(
        { IsPresent: true, Percentage: 80, Capacity: 93.4, ChargeCycles: 120, EnergyRate: 9.2 },
        undefined,
      ),
    ).toMatchObject({ condition: 'Normal', health: 93, cycles: 120, watts: 9.2 });
    expect(batteryOf({ IsPresent: true, Percentage: 50, Capacity: 74 }, undefined)).toMatchObject({
      condition: 'Service Recommended',
      health: 74,
    });
  });

  it('prefers the performance profile over balanced when available', async () => {
    properties[PROFILES] = {
      ActiveProfile: v('s', 'balanced'),
      Profiles: v('aa{sv}', [
        new Map([['Profile', v('s', 'performance')]]),
        new Map([['Profile', v('s', 'balanced')]]),
        new Map([['Profile', v('s', 'power-saver')]]),
      ]),
    };
    const { port, stop } = await open();
    await vi.waitFor(() => expect(asked('Set')).toHaveLength(1));
    expect(asked('Set')[0]?.body?.[2]).toEqual(v('s', 'performance'));
    port.setLowPower(false);
    await vi.waitFor(() => expect(asked('Set')).toHaveLength(2));
    expect(asked('Set')[1]?.body?.[2]).toEqual(v('s', 'performance'));
    stop();
  });
});

describe('notifications', () => {
  const PATH = '/org/freedesktop/Notifications';
  const NAME = 'org.freedesktop.Notifications';
  const notify = async (replaces: number, title: string, body = ''): Promise<unknown> => {
    const reply = await bus.call({
      path: PATH,
      interface: NAME,
      member: 'Notify',
      signature: 'susssasa{sv}i',
      body: [
        'Mail',
        replaces,
        '',
        title,
        body,
        ['default', 'Open', 'reply', 'Reply'],
        dict({ 'desktop-entry': v('s', 'org.example.Mail') }),
        -1,
      ],
    });
    return reply.body?.[0];
  };

  it('takes them from programs and tells what the person did', async () => {
    answers.RequestName = { signature: 'u', body: [1] };
    const { port, stop } = await openNotices(
      client,
      (id) => id,
      () => '9:41',
    );
    expect(await notify(0, 'Hello', '<b>1 &lt; 2</b>')).toBe(1);
    expect(port.state()).toEqual([
      {
        id: '1',
        appId: 'org.example.Mail',
        appName: 'Mail',
        title: 'Hello',
        body: '1 < 2',
        time: '9:41',
        actions: [{ id: 'reply', label: 'Reply' }],
      },
    ]);
    expect(await notify(1, 'Hello again')).toBe(1);
    expect(await notify(0, 'Second')).toBe(2);
    expect(port.state().map(({ title }) => title)).toEqual(['Second', 'Hello again']);
    port.act('1', 'reply');
    await vi.waitFor(() => expect(asked('ActionInvoked')[0]?.body).toEqual([1, 'reply']));
    await vi.waitFor(() => expect(asked('NotificationClosed')[0]?.body).toEqual([1, 2]));
    await bus.call({
      path: PATH,
      interface: NAME,
      member: 'CloseNotification',
      signature: 'u',
      body: [2],
    });
    expect(port.state()).toEqual([]);
    expect(asked('NotificationClosed')[1]?.body).toEqual([2, 3]);
    stop();
  });

  it('leaves them to another program that has them', async () => {
    answers.RequestName = { signature: 'u', body: [3] };
    await expect(
      openNotices(
        client,
        (id) => id,
        () => '',
      ),
    ).rejects.toThrow(/Another program/);
  });

  it('keeps words that only look like markup', () => {
    expect(plainBody('a < b > c &amp;lt; <a href="x">link</a>')).toBe('a < b > c &lt; link');
  });
});

describe('the end of a session and the light of the screen', () => {
  it('offers what logind allows and does it', async () => {
    const yes = { signature: 's', body: ['yes'] };
    Object.assign(answers, {
      CanSuspend: yes,
      CanReboot: yes,
      CanPowerOff: { ...yes, body: ['no'] },
    });
    const leave = vi.fn();
    const session = await openSession(new Service(client, 'org.freedesktop.login1'), leave, report);
    expect(session.can).toEqual(['log-out', 'sleep', 'restart']);
    session.end('shut-down');
    session.end('sleep');
    await vi.waitFor(() => expect(asked('Suspend')[0]?.body).toEqual([true]));
    expect(asked('PowerOff')).toHaveLength(0);
    session.end('log-out');
    expect(leave).toHaveBeenCalledOnce();
  });

  it('offers to begin the shell anew only where something starts it again', () => {
    const [end, restart] = [vi.fn(), vi.fn()];
    const plain = { can: ['log-out'], end } as const;
    expect(withRestart(plain, undefined).can).toEqual(['log-out']);
    const session = withRestart(plain, restart);
    expect(session.can).toEqual(['log-out', 'restart-shell']);
    session.end('restart-shell');
    session.end('log-out');
    expect(restart).toHaveBeenCalledOnce();
    expect(end.mock.calls).toEqual([['log-out']]);
  });

  it('changes the backlight but never to black', async () => {
    const folder = await mkdtemp(join(tmpdir(), 'light-'));
    const none = await openDisplay(undefined, report, folder);
    expect(none.state()).toEqual({});
    await mkdir(join(folder, 'intel'));
    await writeFile(join(folder, 'intel/max_brightness'), '200\n');
    await writeFile(join(folder, 'intel/brightness'), '100\n');
    const light = await openDisplay(new Service(client, 'org.freedesktop.login1'), report, folder);
    expect(light.state()).toEqual({ brightness: 50 });
    light.setBrightness(0);
    await vi.waitFor(() =>
      expect(asked('SetBrightness')[0]?.body).toEqual(['backlight', 'intel', 2]),
    );
    await rm(folder, { recursive: true });
  });
});

describe('sound', () => {
  const sinks = JSON.stringify([
    {
      name: 'speakers',
      description: 'Speakers',
      mute: false,
      volume: { 'front-left': { value_percent: '40%' }, 'front-right': { value_percent: '55%' } },
    },
    { name: 'hdmi', description: 'Screen', mute: true, volume: {} },
  ]);

  it('reads the outputs and asks for changes in order', async () => {
    const calls: string[] = [];
    let changedOutside = (): void => undefined;
    let chosen = 'speakers\n';
    const { port } = await openSound(
      report,
      async (args) => {
        calls.push(args.join(' '));
        return args[0] === 'get-default-sink' ? chosen : args[0] === '-f' ? sinks : '';
      },
      (changed) => {
        changedOutside = changed;
        return () => undefined;
      },
    );
    expect(port.state()).toMatchObject({ available: true, volume: 55, muted: false });
    calls.length = 0;
    port.setVolume(130);
    expect(port.state().volume).toBe(100);
    port.mute(true);
    port.select('hdmi');
    await vi.waitFor(() =>
      expect(calls).toEqual([
        'set-sink-volume @DEFAULT_SINK@ 100%',
        'set-sink-mute @DEFAULT_SINK@ 1',
        'set-default-sink hdmi',
      ]),
    );
    chosen = 'hdmi';
    changedOutside();
    await vi.waitFor(() => expect(port.state().muted).toBe(true));
    expect(soundOf('[]', '').available).toBe(false);
    const sources = JSON.stringify([
      {
        name: 'alsa_output.pci.monitor',
        description: 'Monitor',
        properties: { 'device.class': 'monitor' },
      },
      { name: 'alsa_input.pci-0000_00_1f.analog', description: 'Built-in Microphone' },
      { name: 'alsa_input.usb-Blue_Yeti.mono', description: 'USB Yeti Mic' },
    ]);
    const parsed = soundOf(sinks, 'speakers', sources, 'alsa_input.usb-Blue_Yeti.mono');
    expect(parsed.inputs).toEqual([
      {
        id: 'alsa_input.pci-0000_00_1f.analog',
        name: 'Built-in Microphone',
        kind: 'builtin',
        selected: false,
      },
      { id: 'alsa_input.usb-Blue_Yeti.mono', name: 'USB Yeti Mic', kind: 'usb', selected: true },
    ]);
    port.selectInput?.('alsa_input.pci-0000_00_1f.analog');
    await vi.waitFor(() =>
      expect(calls.at(-1)).toBe('set-default-source alsa_input.pci-0000_00_1f.analog'),
    );
  });
});
