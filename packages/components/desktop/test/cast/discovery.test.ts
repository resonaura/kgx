/* SPDX-License-Identifier: Apache-2.0 */

import { afterEach, expect, it, vi } from 'vitest';
import {
  CastDeviceRegistry,
  classifyCastDevice,
  parseService,
  deduplicateDevices,
} from '../../src/cast/discovery.js';
import { CastSessions } from '../../src/cast/session.js';
import { demoRecords, WebDemoCastAdapter } from '../../src/cast/web.js';
import { createPageDisplays } from '../../src/mocks/displays.js';
import { createValue } from '../../src/core/value.js';
import type { SoundState } from '@kgx/shell';

const records = demoRecords();
const [tv, lg, , hub, , raop, beam, sonos, group] = records;
const read = (...list: typeof records) => new CastDeviceRegistry().ingest(list);
it('merges six named receivers from nine services regardless of input order', () => {
  const all = read(...records);
  expect(read(...records.toReversed())).toEqual(all);
  expect(all.map((d) => [d.name, d.category])).toEqual([
    ['Bedroom Apple TV 4K', 'apple_tv'],
    ['Kitchen Nest Hub', 'smart_display'],
    ['Living Room OLED TV', 'tv'],
    ['Office Sonos Beam', 'soundbar'],
    ['Studio HomePod', 'speaker'],
    ['Whole Home Speakers', 'speaker_group'],
  ]);
  expect(all[2].preferredProtocolFor).toEqual({
    audio: 'airplay',
    screen: 'airplay',
    media: 'airplay',
  });
  expect(all[3].preferredProtocolFor).toEqual({ audio: 'airplay', screen: null, media: null });
  expect(all[4].endpoints.airplay).toMatchObject({
    buffered: true,
    raop: { port: 5000, cn: '0,1,2' },
  });
  expect(all[5].capabilities.screenMirror).toBe(false);
  expect(read({ ...tv, ipAddress: hub.ipAddress }, hub, group)).toHaveLength(2);
});
it('selects AirPlay audio and Cast video on the same receiver', () => {
  const a = parseService(beam),
    c = parseService({ ...sonos, txt: { ...sonos.txt, ca: '5' } });
  if (a.protocol !== 'airplay' || c.protocol !== 'cast') throw new Error('wrong service');
  const devices = deduplicateDevices([a], [c]);
  expect(devices).toHaveLength(1);
  expect(devices[0].preferredProtocolFor).toEqual({
    audio: 'airplay',
    screen: 'cast',
    media: 'cast',
  });
});
it('uses the host, normalized name in subnet, canonical IPv6, hardware suffix or neighbor MAC', () => {
  const other = { ...hub, ipAddress: '10.0.0.1' };
  expect(read(tv, other)).toHaveLength(2);
  expect(read(tv, { ...other, host: tv.host })).toHaveLength(1);
  const named = { ...other, txt: { ...other.txt, fn: 'Living-Room OLED (Cast)' } };
  expect(read(tv, named)).toHaveLength(2);
  expect(read(tv, { ...named, ipAddress: hub.ipAddress })).toHaveLength(1);
  expect(read({ ...tv, ipAddress: 'fd00:0::1' }, { ...other, ipAddress: 'fd00::1' })).toHaveLength(
    1,
  );
  expect(read(tv, { ...other, mac: '02:00:00:00:00:21' })).toHaveLength(1);
  expect(
    read(tv, { ...other, txt: { ...other.txt, id: 'aaaaaaaa-aabb-020000000021' } }),
  ).toHaveLength(1);
  for (const ipAddress of ['127.0.0.1', '::1'])
    expect(read({ ...tv, ipAddress }, { ...hub, ipAddress })).toHaveLength(2);
  expect(
    read({ ...tv, host: 'homebridge.local' }, { ...hub, ipAddress: tv.ipAddress }),
  ).toHaveLength(2);
  expect(read(raop, beam)).toHaveLength(2);
});
it('retains the identity while either service is missing', () => {
  const r = new CastDeviceRegistry();
  const id = r.ingest([lg])[0].id;
  expect(r.ingest([lg, tv])[0].id).toBe(id);
  expect(r.ingest([tv])[0].id).toBe(id);
});
it.each([
  ['AppleTV14,1', 'apple_tv'],
  ['Chromecast Ultra', 'set_top_box'],
  ['LGwebOSTV', 'tv'],
  ['BRAVIA', 'tv'],
  ['Bose Soundbar', 'soundbar'],
  ['Sonos Arc', 'soundbar'],
  ['Google Cast Group', 'speaker_group'],
  ['Nest Hub', 'smart_display'],
  ['MacBookPro18,1', 'computer'],
  ['UxPlay', 'computer'],
  ['AudioAccessory6,1', 'speaker'],
  ['Nest Mini', 'speaker'],
  ['unknown', 'generic'],
])('classifies %s', (model, kind) => expect(classifyCastDevice({ model })).toBe(kind));
afterEach(() => vi.useRealTimers());
it('pairs, changes modes, routes multiple speakers, overrides protocol and tears down on loss', async () => {
  vi.useFakeTimers();
  const { port } = createPageDisplays([
    { id: 'main', scale: 1, frame: { x: 0, y: 0, width: 1280, height: 800 } },
  ]);
  const local = {
    ...createValue<SoundState>({ available: true, outputs: [], volume: 50, muted: false }),
    select: vi.fn(),
    mute: vi.fn(),
    setVolume: vi.fn(),
  };
  const s = new CastSessions(new WebDemoCastAdapter(), local, port.virtual);
  const end = s.start(),
    [bed, , living, , studio] = s.state().devices;
  s.screen(bed.id);
  await vi.advanceTimersByTimeAsync(0);
  expect(s.state().pairing?.errors).toBe(0);
  s.pin('9999');
  await vi.advanceTimersByTimeAsync(0);
  expect(s.state().pairing?.errors).toBe(1);
  s.pin('1234');
  await vi.advanceTimersByTimeAsync(300);
  expect(s.state().screen?.mode).toBe('mirror');
  s.screen(bed.id, 'extend');
  await vi.advanceTimersByTimeAsync(300);
  expect(port.state().displays[1].name).toBe(bed.name);
  s.audio(living.id);
  s.audio(studio.id, undefined, true);
  await vi.advanceTimersByTimeAsync(300);
  expect(s.state().audio).toHaveLength(2);
  s.control(studio.id, 'audio', { action: 'volume', value: 0.32 });
  expect(s.state().devices[4].volume).toBe(0.32);
  s.local('phones');
  expect(local.select).toHaveBeenCalledWith('phones');
  expect(s.state().audio).toHaveLength(0);
  s.castMedia(living.id, { title: 'Track', url: 'https://example.org/test.mp4' }, 'cast');
  await vi.advanceTimersByTimeAsync(300);
  expect(s.state().media?.protocol).toBe('cast');
  s.control(living.id, 'media', { action: 'seek', value: 9 });
  expect(s.state().media?.position).toBe(9);
  s.demoNetwork(false);
  expect(port.state().displays).toHaveLength(1);
  expect(s.state().media).toBeUndefined();
  expect(s.state().screen).toBeUndefined();
  s.demoNetwork(true);
  s.toggleExtraDemo(true);
  expect(
    s.state().devices.some((d) => d.name === 'Studio MacBook Pro' && d.category === 'computer'),
  ).toBe(true);
  s.toggleExtraDemo(false);
  expect(s.state().devices.some((d) => d.name === 'Studio MacBook Pro')).toBe(false);
  s.setReceiver({
    airplayEnabled: true,
    allowFor: 'same_network',
    requirePassword: true,
    password: 'yuzu',
  });
  expect(s.state().receiver).toMatchObject({
    airplayEnabled: true,
    allowFor: 'same_network',
    requirePassword: true,
    password: 'yuzu',
  });
  s.screen(living.id, 'extend');
  s.stop('screen');
  await vi.advanceTimersByTimeAsync(300);
  expect(port.state().displays).toHaveLength(1);
  end();
  expect(vi.getTimerCount()).toBe(0);
});
it('knows no receiver of AirPlay while it is turned off, and ends what is shown on one', async () => {
  vi.useFakeTimers();
  const local = {
    ...createValue<SoundState>({ available: true, outputs: [], volume: 50, muted: false }),
    select: vi.fn(),
    mute: vi.fn(),
    setVolume: vi.fn(),
  };
  const s = new CastSessions(new WebDemoCastAdapter(), local);
  const end = s.start();
  const studio = s.state().devices.find((d) => d.name === 'Studio HomePod');
  if (!studio) throw new Error('no speaker');
  s.audio(studio.id);
  await vi.advanceTimersByTimeAsync(300);
  expect(s.state().audio).toHaveLength(1);
  s.setReceiver({ airplayEnabled: true });
  s.useAirPlay(false);
  expect(s.state().devices.every((d) => !d.endpoints.airplay)).toBe(true);
  expect(s.state().devices.length).toBeGreaterThan(0);
  expect(s.state().audio).toHaveLength(0);
  expect(s.state().receiver.airplayEnabled).toBe(false);
  s.useAirPlay(true);
  expect(s.state().devices.some((d) => d.id === studio.id)).toBe(true);
  end();
});
