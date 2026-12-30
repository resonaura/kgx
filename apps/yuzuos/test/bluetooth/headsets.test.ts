/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { connect } from 'node:net';
import { EventEmitter } from 'node:events';
import { PassThrough } from 'node:stream';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { DBusConnection, Variant } from '@kgx/platform-desktop';
import { fakeBus } from '../../../../packages/platform/desktop/test/dbus/daemon.js';
import {
  AGAIN_MS,
  createHeadsets,
  languageOf,
  type HeadsetDevice,
} from '../../src/services/bluetooth/headsets.js';
import {
  createReader,
  framed,
  linesBy,
  type LineEvents,
} from '../../src/services/bluetooth/line.js';
import { HEADSETS, offerHeadsets, readStates } from '../../src/services/bluetooth/shared.js';
import { SONY_SERVICE } from '../../src/services/bluetooth/sony.js';
import { createWearer } from '../../src/services/bluetooth/wearer.js';

const PODS: HeadsetDevice = {
  id: '/hci0/pods',
  address: '02:00:5E:00:00:01',
  modalias: 'bluetooth:v004Cp2014d0B00',
  services: [],
};
const SONY: HeadsetDevice = {
  id: '/hci0/sony',
  address: '02:00:5E:00:00:02',
  modalias: 'usb:v054Cp0D58d0100',
  services: [SONY_SERVICE.toUpperCase()],
};
const NOISE = Uint8Array.of(4, 0, 4, 0, 9, 0, 0x0d, 2, 0, 0, 0);

const report = vi.fn();
const lines: { target: string; events: LineEvents; sent: Uint8Array[]; closed: boolean }[] = [];
const open = () =>
  createHeadsets({
    report,
    openLine: ({ kind, address, port }, events) => {
      const line = {
        target: `${kind} ${address} ${port}`,
        events,
        sent: new Array<Uint8Array>(),
        closed: false,
      };
      lines.push(line);
      return {
        send: (bytes) => void line.sent.push(bytes),
        close: () => {
          line.closed = true;
        },
      };
    },
  });

beforeEach(() => {
  lines.length = 0;
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
  vi.clearAllMocks();
});

it('speaks only with devices whose language it knows', () => {
  expect(languageOf(PODS)).toBe('airpods');
  expect(languageOf(SONY)).toBe('sony');
  // An Apple device that is no pair of headphones, and a stranger.
  expect(languageOf({ ...PODS, modalias: 'bluetooth:v004Cp7000d0000' })).toBeUndefined();
  expect(languageOf({ ...PODS, modalias: '' })).toBeUndefined();
});

it('has one line to a device for as long as it is connected', () => {
  const headsets = open();
  const changed = vi.fn();
  headsets.subscribe(changed);
  headsets.follow([PODS]);
  headsets.follow([PODS]);
  expect(lines.map(({ target }) => target)).toEqual(['l2cap 02:00:5E:00:00:01 4097']);
  lines[0]?.events.open();
  expect(lines[0]?.sent).toHaveLength(3);
  lines[0]?.events.data(NOISE);
  expect(headsets.stateOf(PODS.id)?.settings[0]?.value).toBe('cancel');
  headsets.change(PODS.id, 'listening', 'ambient');
  expect(lines[0]?.sent.at(-1)?.[7]).toBe(3);
  headsets.follow([]);
  expect(lines[0]?.closed).toBe(true);
  expect(headsets.stateOf(PODS.id)).toBeUndefined();
  expect(changed).toHaveBeenCalledTimes(3);
  headsets.stop();
});

it('leaves AirPods alone when they are not wanted, and other headphones as they are', () => {
  const headsets = open();
  headsets.follow([PODS, SONY]);
  expect(lines).toHaveLength(2);
  headsets.useAirPods?.(false);
  expect(lines.map(({ closed }) => closed)).toEqual([true, false]);
  headsets.follow([PODS, SONY]);
  expect(lines).toHaveLength(2);
  headsets.useAirPods?.(true);
  expect(lines).toHaveLength(3);
  headsets.stop();
});

it('tries again when the device does not answer, but not for ever', () => {
  const headsets = open();
  headsets.follow([PODS]);
  for (let count = 0; count < 4; count += 1) {
    lines.at(-1)?.events.close(new Error('connect: Host is down'));
    vi.advanceTimersByTime(AGAIN_MS);
  }
  expect(lines).toHaveLength(4);
  expect(report).toHaveBeenCalledExactlyOnceWith('Headphones do not answer: connect: Host is down');
  headsets.stop();
});

it('asks a device of Sony where its service is, and goes there', () => {
  const headsets = open();
  headsets.follow([SONY]);
  expect(lines[0]?.target).toBe('l2cap 02:00:5E:00:00:02 1');
  lines[0]?.events.open();
  const list = [0x35, 0x13, 0x35, 0x11, 9, 0, 4, 0x35, 0x0c, 0x35, 3, 0x19, 1, 0];
  const rest = [0x35, 5, 0x19, 0, 3, 8, 9];
  lines[0]?.events.data(Uint8Array.of(7, 0, 1, 0, 0, 0, list.length, ...list, 1, 5));
  expect([...(lines[0]?.sent.at(-1)?.slice(-2) ?? [])]).toEqual([1, 5]);
  lines[0]?.events.data(Uint8Array.of(7, 0, 1, 0, 0, 0, rest.length, ...rest, 0));
  expect(lines[0]?.closed).toBe(true);
  expect(lines[1]?.target).toBe('rfcomm 02:00:5E:00:00:02 9');
  headsets.stop();
  expect(lines[1]?.closed).toBe(true);
});

it('puts messages together from what the program gives', () => {
  const got: number[][] = [];
  const read = createReader((message) => void got.push([...message]));
  const all = [...framed(Uint8Array.of(1, 2, 3)), 0, 0, ...framed(Uint8Array.of(4))];
  for (const value of all) read(Uint8Array.of(value));
  read(Uint8Array.from(all));
  expect(got).toEqual([[1, 2, 3], [], [4], [1, 2, 3], [], [4]]);
  expect(() => framed(new Uint8Array(0x1_0000))).toThrow(RangeError);

  const child = Object.assign(new EventEmitter(), {
    stdin: new PassThrough(),
    stdout: new PassThrough(),
    stderr: new PassThrough(),
    kill: vi.fn(),
  });
  const events = { open: vi.fn(), data: vi.fn(), close: vi.fn() };
  const line = linesBy('line', () => child)(
    { kind: 'l2cap', address: PODS.address, port: 1 },
    events,
  );
  child.stdout.emit('data', Uint8Array.of(0, 0, 0, 1, 7));
  expect(events.open).toHaveBeenCalledOnce();
  expect(events.data).toHaveBeenCalledExactlyOnceWith(Uint8Array.of(7));
  child.stderr.emit('data', Buffer.from('line: Connection reset\n'));
  child.emit('close', 1);
  child.emit('close', 1);
  expect(events.close).toHaveBeenCalledExactlyOnceWith(new Error('line: Connection reset'));
  line.close();
  expect(child.kill).toHaveBeenCalledOnce();
});

it('checks what comes from another program', () => {
  const written = JSON.stringify({
    a: {
      charge: { left: { level: 80 }, right: { level: 800 } },
      settings: [
        { id: 'listening', kind: 'choice', value: 'off', options: ['off', 4] },
        { id: 'loud', kind: 'switch', value: 'yes' },
        7,
      ],
      version: 3,
    },
    b: null,
  });
  expect(readStates(written)).toEqual(
    new Map([
      [
        'a',
        {
          charge: { left: { level: 80 } },
          settings: [{ id: 'listening', kind: 'choice', value: 'off', options: ['off'] }],
        },
      ],
      ['b', { settings: [] }],
    ]),
  );
  expect(readStates('{')).toEqual(new Map());
});

it('lets other programs see and change them', async () => {
  vi.useRealTimers();
  const bus = await fakeBus();
  bus.daemon = () => ({ signature: 'u', body: [1] });
  const socket = connect({ path: bus.path });
  await new Promise((resolve) => socket.once('connect', resolve));
  const client = await DBusConnection.connect(socket, 1000);
  const headsets = open();
  headsets.follow([PODS]);
  lines[0]?.events.open();
  const stop = await offerHeadsets(client, headsets, () => [PODS.id]);
  const ask = (member: string, signature: string, body: readonly unknown[]) =>
    bus.call({ path: '/org/yuzuos/Headsets', interface: HEADSETS, member, signature, body });
  lines[0]?.events.data(NOISE);
  await vi.waitFor(() =>
    expect(bus.received.some(({ kind, member }) => kind === 'signal' && member === 'Changed')).toBe(
      true,
    ),
  );
  const reply = await ask('States', '', []);
  expect(readStates(String(reply.body?.[0])).get(PODS.id)?.settings[0]?.value).toBe('cancel');
  await ask('Change', 'ssv', [PODS.id, 'listening', new Variant('s', 'off')]);
  expect(headsets.stateOf(PODS.id)?.settings[0]?.value).toBe('off');
  stop();
  headsets.stop();
  client.close();
  await bus.close();
});

it('pauses while an earbud is out, and lowers the sound while the person speaks', async () => {
  let volume = 50;
  const setVolume = vi.fn((next: number) => void (volume = next));
  const players = { pause: vi.fn(async () => ['one']), play: vi.fn(async () => undefined) };
  const sound = {
    state: () => ({ available: true, volume, muted: false, outputs: [] }),
    setVolume,
  };
  const { notice } = createWearer({ sound, players, report });
  const ear = (value: boolean) => ({ id: 'earDetection', kind: 'switch', value }) as const;
  notice({ settings: [ear(true)], worn: true });
  notice({ settings: [ear(true)], worn: false });
  expect(players.pause).toHaveBeenCalledOnce();
  notice({ settings: [ear(true)], worn: true });
  await vi.waitFor(() => expect(players.play).toHaveBeenCalledExactlyOnceWith(['one']));
  // Whoever has turned it off is left alone.
  notice({ settings: [ear(false)], worn: true });
  notice({ settings: [ear(false)], worn: false });
  expect(players.pause).toHaveBeenCalledOnce();

  notice({ settings: [], talk: 0.2 });
  expect(volume).toBe(10);
  notice({ settings: [], talk: 0.6 });
  notice({ settings: [], talk: 1 });
  expect(volume).toBe(50);
  notice({ settings: [], talk: 0.2 });
  volume = 33;
  notice({ settings: [], talk: 0.6 });
  notice({ settings: [], talk: 1 });
  expect(volume).toBe(33);
});
