/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { chmod, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { AirPlayEndpoint, SoundPort } from '@kgx/desktop';
import type { Compositor, CompositorOutput } from '@kgx/spaces';
import { NativeLinuxAirPlayProvider } from '../../src/services/cast/airplay.js';
import { raopSink, SHARED_SINK, SharedSpeaker } from '../../src/services/cast/speaker.js';

const receiver = (change: Partial<AirPlayEndpoint> = {}): AirPlayEndpoint => ({
  protocol: 'airplay',
  id: 'aabbccddeeff',
  name: 'Kitchen',
  model: 'ShairportSync',
  host: 'kitchen.local',
  ipAddress: '10.0.0.7',
  port: 7000,
  mac: 'aabbccddeeff',
  audio: true,
  video: false,
  screen: false,
  group: false,
  features: '',
  flags: 0,
  pin: false,
  password: false,
  buffered: false,
  airplay2: false,
  pi: '',
  srcvers: '',
  raop: { port: 7000, am: 'ShairportSync', cn: '0,1', md: '', vs: '', pk: '' },
  ...change,
});
const output = (id: string, name: string, selected = false) => ({ id, name, selected });
const OUTPUTS = [
  output('alsa_output.pci', 'Speakers', true),
  output('raop_sink.Hub.local.10.0.0.9.30419', 'Living Room'),
  output('raop_sink.Hub.local.10.0.0.9.30374', 'Bedroom'),
  output('raop_sink.kitchen.local.10.0.0.7.7000', 'Kitchen'),
];
const soundAt = (volume: number): SoundPort => ({
  state: () => ({ available: true, volume, muted: false, outputs: OUTPUTS }),
  subscribe: () => () => undefined,
  select: vi.fn(),
  mute: vi.fn(),
  setVolume: vi.fn(),
});

/** PipeWire as far as it is asked here. */
function pactl() {
  const calls: string[] = [];
  let chosen = 'alsa_output.pci';
  let modules = '';
  let nextMod = 77;
  const run = async (...words: string[]): Promise<string> => {
    calls.push(words.join(' '));
    const [tool, order, what = '', name = ''] = words;
    if (tool === 'pw-cli') return '';
    if (order === 'get-default-sink') return chosen;
    if (order === 'set-default-sink') chosen = what;
    if (order === '-f') {
      return JSON.stringify([
        {
          name: 'raop_sink.kitchen.local.10.0.0.7.7000',
          properties: { 'object.id': '51', 'sess.latency.msec': '250' },
        },
        {
          name: SHARED_SINK,
          properties: { 'object.id': '99' },
        },
      ]);
    }
    if (order === 'list') return modules;
    if (order === 'load-module') {
      const id = String(nextMod++);
      modules += `${id}\t${what}\t${name}\t\n`;
      return id;
    }
    if (order === 'unload-module') {
      modules = modules
        .split('\n')
        .filter((line) => !line.startsWith(`${what}\t`))
        .join('\n');
    }
    return '';
  };
  return { run, calls, chosen: () => chosen, left: (text: string) => (modules = text) };
}

describe('the output for a receiver', () => {
  it('is told apart by its port where two share an address', () => {
    const bedroom = receiver({ ipAddress: '10.0.0.9', port: 30374, raop: undefined });
    expect(raopSink(OUTPUTS, bedroom)?.name).toBe('Bedroom');
    expect(raopSink(OUTPUTS, receiver({ ipAddress: '10.0.0.1', host: 'no', name: 'No' }))).toBe(
      undefined,
    );
  });

  it('is one for all of them with automatic latency compensation, and the old one comes back after the last', async () => {
    const wire = pactl();
    wire.left(`12\tmodule-null-sink\tsink_name=${SHARED_SINK}\t`);
    const speaker = new SharedSpeaker(wire.run);
    const [first, second] = await Promise.all([speaker.take(33, 250), speaker.take(33, 2000)]);
    // Concurrent opens still create only one remap + backing bus pair (2 modules total, not 4).
    expect(wire.calls.filter((one) => one.startsWith('pactl load-module'))).toHaveLength(2);
    expect(wire.calls).toContain('pactl unload-module 12');
    expect(wire.calls).toContain(`pactl set-sink-volume ${SHARED_SINK} 33%`);
    expect(wire.calls).toContain('pw-cli set-param 99 ProcessLatency { ns = 250000000 }');
    expect(wire.calls).toContain('pw-cli set-param 99 ProcessLatency { ns = 2000000000 }');
    await first();
    expect(wire.chosen()).toBe(SHARED_SINK);
    await second();
    expect(wire.chosen()).toBe('alsa_output.pci');
    expect(wire.calls.slice(-2)).toEqual(['pactl unload-module 78', 'pactl unload-module 77']);
  });
});

describe('sound by AirPlay', () => {
  let folder: string;
  const { PATH } = process.env;
  const events = () => ({
    disconnected: vi.fn(),
    status: vi.fn(),
    requestPin: vi.fn(async (): Promise<string | undefined> => '4711'),
  });
  /** A sender that writes down how it was called and does what a test wants. */
  const sender = async (script: string): Promise<void> => {
    const file = join(folder, 'doubletake');
    await writeFile(file, `#!/bin/sh\nprintf '%s\\n' "$*" >> "${folder}/calls"\n${script}\n`);
    await chmod(file, 0o755);
  };
  const called = async (): Promise<string[]> =>
    (await readFile(join(folder, 'calls'), 'utf8')).trim().split('\n');
  beforeEach(async () => {
    folder = await mkdtemp(join(tmpdir(), 'airplay-'));
    process.env.PATH = `${folder}:${PATH}`;
  });
  afterEach(async () => {
    process.env.PATH = PATH;
    await rm(folder, { recursive: true, force: true });
  });
  const audio = { id: 'x', purpose: 'audio', protocol: 'airplay' } as const;
  const mac = receiver({ model: 'MacBookPro17,1' });

  it('goes by the old protocol where it is spoken, and no louder than is good', async () => {
    const wire = pactl();
    const provider = new NativeLinuxAirPlayProvider(soundAt(100), vi.fn(), undefined, wire.run);
    const abort = new AbortController();
    const stream = await provider.connect(receiver(), audio, events(), abort.signal);
    expect(typeof stream).toBe('object');
    expect(wire.chosen()).toBe('raop_sink.kitchen.local.10.0.0.7.7000');
    expect(wire.calls).toContain('pw-cli set-param 51 ProcessLatency { ns = 250000000 }');
    expect(wire.calls).toContain('pactl set-sink-volume raop_sink.kitchen.local.10.0.0.7.7000 60%');
    abort.abort();
    await vi.waitFor(() => expect(wire.chosen()).toBe('alsa_output.pci'));
  });

  it('pairs with a code first where the receiver wants to know who speaks', async () => {
    await sender(`case "$*" in
      *-pair*) printf 'Enter the PIN shown on the receiver: '; read code
        [ "$code" = 4711 ] || { echo 'pairing failed: no'; exit 1; }
        touch "${folder}/known"; echo 'mirror session ready'; exec sleep 20;;
      *) [ -e "${folder}/known" ] || { echo 'receiver requires persistent media pairing'; exit 1; }
        echo 'streaming audio to Kitchen'; exec sleep 20;;
    esac`);
    const wire = pactl();
    const provider = new NativeLinuxAirPlayProvider(soundAt(30), vi.fn(), undefined, wire.run);
    const abort = new AbortController();
    const heard = events();
    const stream = await provider.connect(mac, audio, heard, abort.signal);
    expect(typeof stream).toBe('object');
    expect(heard.requestPin).toHaveBeenCalledTimes(1);
    expect(heard.disconnected).not.toHaveBeenCalled();
    expect((await called()).map((one) => one.includes('-pair'))).toEqual([false, true, false]);
    expect(wire.chosen()).toBe(SHARED_SINK);
    abort.abort();
    await vi.waitFor(() => expect(wire.calls.at(-1)).toBe('pactl unload-module 77'));
    expect(wire.chosen()).toBe('alsa_output.pci');
  });

  it('says that a receiver lets only its own person in, and asks for no code', async () => {
    await sender(`case "$*" in
      *-pair*) echo 'warning: failed to trigger PIN display: pair-pin-start: HTTP 403 (body: )'
        printf "Enter the receiver's configured password or pairing PIN: "; read code;;
      *) echo 'requires persistent media pairing'; exit 1;;
    esac`);
    const wire = pactl();
    const provider = new NativeLinuxAirPlayProvider(soundAt(30), vi.fn(), undefined, wire.run);
    const heard = events();
    expect(await provider.connect(mac, audio, heard, new AbortController().signal)).toBe('refused');
    expect(heard.requestPin).not.toHaveBeenCalled();
    await vi.waitFor(() => expect(wire.chosen()).toBe('alsa_output.pci'));
  });

  it('soon says so where this computer guards the clock that sound goes by', async () => {
    await sender(
      "echo 'PTP clock unavailable: bind PTP event port UDP 319: bind: permission denied'; exec sleep 60",
    );
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    try {
      const wire = pactl();
      const provider = new NativeLinuxAirPlayProvider(soundAt(30), vi.fn(), undefined, wire.run);
      const result = provider.connect(mac, audio, events(), new AbortController().signal);
      const patience = setInterval(() => vi.advanceTimersByTime(1000), 20);
      expect(await result).toBe('guarded');
      clearInterval(patience);
    } finally {
      vi.useRealTimers();
    }
  });
});

const MODE = { width: 2560, height: 1600, refreshMhz: 60_000, preferred: true };
const SCREEN: CompositorOutput = {
  name: 'eDP-1',
  identity: 'eDP-1',
  make: '',
  model: '',
  serial: '',
  x: 0,
  y: 0,
  width: 2560,
  height: 1600,
  scale: 2,
  transform: 'normal',
  dpms: true,
  virtual: false,
  currentMode: MODE,
  modes: [MODE],
};

describe('the screen by AirPlay', () => {
  it('lets the sender take it live, by its process, for as long as it runs', async () => {
    const folder = await mkdtemp(join(tmpdir(), 'airplay-screen-'));
    const { PATH } = process.env;
    await writeFile(
      join(folder, 'doubletake'),
      `#!/bin/sh
      echo "$*" >> "${folder}/calls"; echo $$ >> "${folder}/process"
      printf 'Enter the PIN shown on the receiver: '; read code
      [ "$code" = 4711 ] || exit 1
      echo 'mirror session ready'; exec sleep 20`,
    );
    await chmod(join(folder, 'doubletake'), 0o755);
    process.env.PATH = `${folder}:${PATH}`;
    const startCapture = vi.fn();
    const compositor: Partial<Compositor> = {
      state: () => ({ backend: 'drm', outputs: [SCREEN], captures: [], windows: [] }),
      subscribe: () => () => undefined,
      startCapture,
      stopCapture: vi.fn(),
    };
    const abort = new AbortController();
    const disconnected = vi.fn();
    const shares = new Map<number, string>();
    try {
      const provider = new NativeLinuxAirPlayProvider(
        soundAt(30),
        vi.fn(),
        compositor as Compositor,
        undefined,
        shares,
      );
      const stream = await provider.connect(
        receiver({ model: 'AppleTV14,1' }),
        { id: 'x', purpose: 'screen', protocol: 'airplay', mode: 'mirror' },
        { disconnected, status: vi.fn(), requestPin: async () => '4711' },
        abort.signal,
      );
      expect(typeof stream).toBe('object');
      const calls = (await readFile(join(folder, 'calls'), 'utf8')).trim().split('\n');
      expect(calls).toHaveLength(1);
      expect(calls[0]).not.toContain('-video-source');
      const process = Number(await readFile(join(folder, 'process'), 'utf8'));
      expect([...shares]).toEqual([[process, 'eDP-1']]);
      expect(startCapture).not.toHaveBeenCalled();
      expect(disconnected).not.toHaveBeenCalled();
      abort.abort();
      await vi.waitFor(() => expect(shares.size).toBe(0));
    } finally {
      abort.abort();
      process.env.PATH = PATH;
      await rm(folder, { recursive: true, force: true });
    }
  });
});
