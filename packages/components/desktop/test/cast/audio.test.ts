/* SPDX-License-Identifier: Apache-2.0 */

import { expect, it, vi, afterEach } from 'vitest';
import type { SoundState } from '@kgx/shell';
import { createValue } from '../../src/core/value.js';
import { CastSessions } from '../../src/cast/session.js';
import { WebDemoCastAdapter } from '../../src/cast/web.js';
import { MultiVendorGroupEngine } from '../../src/audio/studio.js';
import {
  AudioSyncEngine,
  arrival,
  calibrated,
  chirp,
  member,
  room,
  lengthLabel,
  travel,
  speakerPosition,
} from '../../src/audio/sync.js';
import { MidiStudio, midiBus, packetInfo, setting } from '../../src/audio/midi.js';
import { HausAudio, hausMember } from '../../src/audio/haus.js';
import { TIME_LOCALE } from '../../src/locale/state.js';

afterEach(() => vi.useRealTimers());
it('publishes a wired, dual-protocol TV and Cast group, aligns and mixes apps independently', () => {
  const sound = {
    ...createValue<SoundState>({
      available: true,
      outputs: [{ id: 'local', name: 'USB', selected: true }],
      volume: 100,
      muted: false,
    }),
    select: vi.fn(),
    mute: vi.fn(),
    setVolume: vi.fn(),
  };
  const cast = new CastSessions(new WebDemoCastAdapter(), sound);
  const close = cast.start();
  const studio = new MultiVendorGroupEngine(cast, sound, (groups) => cast.setGroups(groups));
  const { id } = studio.create('group', 'Room');
  const wireless = studio
    .devices()
    .filter((d) => ['Living Room OLED TV', 'Whole Home Speakers'].includes(d.name));
  expect(wireless.map((d) => d.transport)).toEqual(['airplay', 'cast']);
  for (const d of wireless) studio.toggle(id, d);
  expect(cast.state().groups.map((g) => g.id)).toEqual([id]);
  cast.group(id);
  const p = studio.state().profiles[0];
  const [wired, tv, speaker] = p.members;
  studio.editMembers(p, [
    { ...wired, offset: 0.1, invert: true, filter: 'highpass' },
    tv,
    { ...speaker, filter: 'lowpass' },
  ]);
  const group = studio.route('browser');
  expect(group.members.map((m) => m.delay)).toEqual([345.1, 100, 0]);
  expect(group.members[0]).toMatchObject({ invert: true, filter: 'highpass' });
  expect(group.members[2].filter).toBe('lowpass');
  studio.setMix('clock', { target: 'local', volume: 0.2 });
  studio.setMix('browser', { target: id, volume: 0.8 });
  expect(studio.route('clock').members.map((m) => m.id)).toEqual(['local']);
  expect(studio.route('clock').mix.volume).toBe(0.2);
  expect(studio.route('browser').mix.volume).toBe(0.8);
  studio.remove(id);
  expect(cast.state().output).toBeUndefined();
  expect(studio.route('browser').members.map((m) => m.id)).toEqual(['local']);
  close();
});
it('measures an inverted attenuated chirp and aligns arrivals without counting air propagation twice', () => {
  const a = new AudioSyncEngine();
  const ref = chirp(48000);
  const capture = (id: string, offset: number, scale: number) => {
    const data = new Float32Array(offset + ref.length + 500);
    data.set(
      ref.map((x) => scale * x),
      offset,
    );
    return arrival(id, ref, data, 48000);
  };
  const first = capture('left', 235, 1),
    second = capture('right', 1773, -0.5);
  expect(first.arrival).toBeCloseTo(235 / 48, 3);
  expect(second.arrival).toBeCloseTo(1773 / 48, 3);
  expect(second.inverted).toBe(true);
  const aligned = a.align(calibrated([member('left'), member('right')], [first, second]), {
    ...room,
    auto: true,
  });
  expect(aligned[0].gainDb).toBeCloseTo(-6.0206, 3);
  expect(aligned[0].delay + aligned[0].effective).toBeCloseTo(second.arrival, 4);
  expect(aligned[1]).toMatchObject({ invert: true, delay: 0 });
  expect(() => capture('silent', 100, 0)).toThrow();
  expect(() => arrival('bad', ref, ref, 0)).toThrow();
});
it('converts distance and drift and keeps every delay nonnegative for negative offsets', () => {
  const a = new AudioSyncEngine();
  const left = { ...member('l'), x: 3, y: 1.2, z: 1 },
    right = { ...member('r'), x: 3, y: 1.2, z: 0 };
  const [one, two] = a.align([left, right], { ...room, auto: true });
  expect(one.delay).toBeCloseTo(travel(1));
  expect(two.gainDb).toBeGreaterThan(one.gainDb);
  expect(speakerPosition(left, room.listener)).toMatchObject({ distanceM: 2, azimuthDeg: 0 });
  expect(a.align([{ ...left, offset: -3 }, right], room).map((m) => m.delay)).toEqual([0, 3]);
  expect(a.observe('r', 0, 0)).toBe(0);
  expect(a.observe('r', 1000, 1000.04)).toBeCloseTo(40);
  expect(a.ratio('r')).toBeCloseTo(1 / 1.00004, 8);
  expect(a.telemetry('r')).toMatchObject({ ppm: 40, lock: 'adapting' });
  expect(a.telemetry('l')).toMatchObject({ ppm: 0, lock: 'locked', bufferHealth: 100 });
  const en = { ...TIME_LOCALE, preferredLanguages: ['en'] };
  expect(lengthLabel({ ...en, measurementSystem: 'metric' }, 2)).toContain('2 m');
  for (const measurementSystem of ['us', 'uk'] as const)
    expect(lengthLabel({ ...en, measurementSystem }, 0.3048)).toContain('1 ft');
});
it('routes IAC packets once across cycles and releases held notes and transport on shutdown', () => {
  vi.useFakeTimers();
  const s = new MidiStudio();
  const a = s.add('A'),
    b = s.add('B');
  s.link('keyboard', a.id);
  s.link(a.id, b.id);
  s.link(b.id, a.id);
  const packets: number[][] = [];
  const recv = (e: Event) => {
    if (e instanceof CustomEvent) packets.push(Array.from(e.detail as Uint8Array));
  };
  midiBus.addEventListener(b.id, recv);
  try {
    s.config({ settings: { [a.id]: { ...setting, rx: 1 } } });
    s.send('keyboard', [145, 60, 32]);
    expect(packets).toHaveLength(0);
    s.chord('keyboard');
    expect(packets.map((data) => packetInfo(data).note)).toEqual(['C4', 'E4', 'G4']);
    s.clock(a.id, 120, 'start');
    vi.advanceTimersByTime(100);
    expect(packets.filter(([status]) => status === 248)).toHaveLength(5);
    s.dispose();
    expect(packets.filter(([status]) => status === 128)).toHaveLength(3);
    expect(packets.at(-1)).toEqual([252]);
    expect(vi.getTimerCount()).toBe(0);
  } finally {
    midiBus.removeEventListener(b.id, recv);
    s.dispose();
  }
});
it('restricts Haus offsets and uses the group member and session field names', async () => {
  const send = vi.fn(async () => ({}));
  const h = new HausAudio(send, 'room/1');
  await h.offset('left', 0.1);
  expect(send).toHaveBeenCalledWith('/api/media/routes/room%2F1/sync/offset', {
    deviceId: 'left',
    offsetMs: 0.1,
  });
  expect(() => h.offset('left', Infinity)).toThrow();
  await h.calibrate(['left'], 'desktop-mic');
  expect(send).toHaveBeenCalledWith('/api/media/calibration/sessions', {
    deviceIds: ['left'],
    routeId: 'room/1',
    trialsPerSpeaker: 3,
    captureMode: 'desktop-mic',
  });
  expect(hausMember({ ...member('left'), role: 'FL' })).toMatchObject({
    assignedRoles: ['FL'],
    physicalDeviceId: 'left',
  });
});

it('manages RTP-MIDI network sessions/peers and BLE-MIDI virtual ports', () => {
  const s = new MidiStudio();
  expect(s.virtualPorts()).toHaveLength(0);
  const sess = s.addNetworkSession('Stage');
  expect(s.state().sessions.some((x) => x.id === sess.id && x.enabled)).toBe(true);
  s.addNetworkPeer('192.168.1.99:5004');
  const peer = s.state().peers.find((p) => p.host === '192.168.1.99');
  expect(peer?.connected).toBe(true);
  s.toggleBleDevice('ble-roli');
  const ports = s.virtualPorts();
  expect(ports.map((p) => p.kind).sort()).toEqual(['ble', 'rtp']);
  s.dispose();
});

it('automatically aligns Bluetooth codec and AirPlay latency changes without acoustic calibration', () => {
  const sound = {
    ...createValue<SoundState>({
      available: true,
      outputs: [
        { id: 'alsa_output.pci', name: 'Built-in Speakers', selected: true },
        {
          id: 'bluez_output.AA_BB.1',
          name: 'Headphones',
          selected: false,
          transport: 'bluetooth',
          codec: 'ldac',
          latencyMs: 220,
          latencySource: 'profile',
        },
      ],
      volume: 100,
      muted: false,
    }),
    select: vi.fn(),
    mute: vi.fn(),
    setVolume: vi.fn(),
  };
  const cast = new CastSessions(new WebDemoCastAdapter(), sound);
  const close = cast.start();
  const studio = new MultiVendorGroupEngine(cast, sound, (groups) => cast.setGroups(groups));
  const { id } = studio.create('group', 'Hybrid');
  const bt = studio.devices().find((d) => d.id === 'bluez_output.AA_BB.1');
  expect(bt).toMatchObject({ transport: 'bt', latency: 220, codec: 'ldac' });
  if (bt) studio.toggle(id, bt);
  cast.group(id);
  // Wired (5ms) is delayed by 215ms to stay locked with LDAC Bluetooth (220ms).
  expect(studio.route('browser').members.map((m) => [m.id, m.delay])).toEqual([
    ['alsa_output.pci', 215],
    ['bluez_output.AA_BB.1', 0],
  ]);
  // Switching codec dynamically to LE Audio LC3 (35ms) updates group alignment immediately without recalibration.
  sound.set((state) => ({
    ...state,
    outputs: state.outputs.map((o) =>
      o.id === 'bluez_output.AA_BB.1' ? { ...o, codec: 'lc3', latencyMs: 35 } : o,
    ),
  }));
  expect(studio.route('browser').members.map((m) => [m.id, m.delay])).toEqual([
    ['alsa_output.pci', 30],
    ['bluez_output.AA_BB.1', 0],
  ]);
  close();
});
