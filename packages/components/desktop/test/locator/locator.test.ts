/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { AppleAccount, AppleDevices } from '../../src/programs/sync/index.js';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { TIME_LOCALE } from '../../src/locale/state.js';
import {
  distanceKm,
  estimateDriveMins,
  formatDistance,
  formatFreshness,
  formatReverseAddress,
  geoCacheKey,
  GoogleBridgeProvider,
  LocatorSession,
  MOCK_HOME_COORD,
  MockLocatorProvider,
  ReverseGeocoder,
  YuzuFinddProvider,
} from '../../src/programs/locator/index.js';

describe('Locator geo math & formatting', () => {
  it('computes Haversine distances and driving ETAs cleanly', () => {
    expect(distanceKm(MOCK_HOME_COORD, MOCK_HOME_COORD)).toBeCloseTo(0, 5);
    const toPortCoquitlam = distanceKm(MOCK_HOME_COORD, { lat: 49.2628, lon: -122.7815 });
    expect(toPortCoquitlam).toBeGreaterThan(7);
    expect(toPortCoquitlam).toBeLessThan(9);
    expect(estimateDriveMins(toPortCoquitlam)).toBeGreaterThanOrEqual(8);
  });

  it('formats Nearby, metric km, and imperial miles according to system measurementSystem', () => {
    const metric = { ...TIME_LOCALE, measurementSystem: 'metric' as const };
    const imperial = { ...TIME_LOCALE, measurementSystem: 'us' as const };
    expect(formatDistance(metric, 0.05, 'Nearby')).toBe('Nearby');
    expect(formatDistance(metric, 4.4, 'Nearby')).toContain('4.4');
    expect(formatDistance(metric, 4.4, 'Nearby')).toContain('km');
    expect(formatDistance(imperial, 4.4, 'Nearby')).toContain('mi');
  });

  it('formats relative freshness across Now, mins, hrs, days, and weeks', () => {
    const now = 1_700_000_000_000;
    const labels = {
      now: 'Now',
      mins: (n: number) => `${n} mins ago`,
      hrs: (n: number) => `${n} hrs ago`,
      days: (n: number) => `${n} days ago`,
      wks: (n: number) => `${n} wks ago`,
    };
    expect(formatFreshness(now - 30_000, now, labels)).toBe('Now');
    expect(formatFreshness(now - 24 * 60_000, now, labels)).toBe('24 mins ago');
    expect(formatFreshness(now - 5 * 3_600_000, now, labels)).toBe('5 hrs ago');
    expect(formatFreshness(now - 21 * 86_400_000, now, labels)).toBe('3 wks ago');
  });
});

describe('LocatorSession multi-provider & state flows', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('aggregates MockLocatorProvider alongside gracefully degraded Apple/Google bridges', async () => {
    const session = new LocatorSession({
      providers: [
        new MockLocatorProvider(),
        new AppleDevices(new AppleAccount({ get: async () => null, set: async () => {} }, vi.fn())),
        new GoogleBridgeProvider(),
      ],
    });
    await session.refresh();
    const s = session.state();
    expect(s.people.length).toBeGreaterThanOrEqual(4);
    expect(s.devices.length).toBeGreaterThanOrEqual(7);
    expect(s.items.length).toBeGreaterThanOrEqual(4);
    expect(s.providers).toHaveLength(3);
    expect(s.providers.find((p) => p.id === 'yuzu-findd')?.connected).toBe(true);
    expect(s.providers.find((p) => p.id === 'apple-bridge')?.connected).toBe(false);
    expect(s.providers.find((p) => p.id === 'google-bridge')?.installed).toBe(false);
    session.dispose();
  });

  it('handles Play Sound (online -> playing, offline -> pending) and Directions route preview', async () => {
    vi.useFakeTimers();
    const points = [[-122.8, 49.2] as const, [-122.9, 49.25] as const];
    const routes = vi.fn(async () => [
      { id: 'a', mode: 'drive' as const, metres: 12_400, seconds: 1260, points, steps: [], by: '' },
    ]);
    const session = new LocatorSession({ routes });
    await session.refresh();

    // Online device transitions connecting -> playing
    void session.playSound('dev-yuzu-desktop');
    await vi.advanceTimersByTimeAsync(10);
    expect(session.state().devices.find((d) => d.id === 'dev-yuzu-desktop')?.sound).toBe(
      'connecting',
    );
    await vi.advanceTimersByTimeAsync(400);
    expect(session.state().devices.find((d) => d.id === 'dev-yuzu-desktop')?.sound).toBe('playing');
    session.stopActiveSound('dev-yuzu-desktop');
    expect(session.state().devices.find((d) => d.id === 'dev-yuzu-desktop')?.sound).toBe('idle');

    // Offline device transitions connecting -> pending
    void session.playSound('dev-watch');
    await vi.advanceTimersByTimeAsync(450);
    expect(session.state().devices.find((d) => d.id === 'dev-watch')?.sound).toBe('pending');

    // Directions route preview
    const route = session.showDirections('item-luggage');
    expect(route).not.toBeNull();
    expect(route!.distanceKm).toBeGreaterThan(5);
    expect(session.state().route?.targetId).toBe('item-luggage');
    // The way over the streets takes the place of the one as the crow flies.
    await vi.advanceTimersByTimeAsync(0);
    expect(session.state().route).toMatchObject({ distanceKm: 12.4, etaMins: 21, points });
    session.clearRoute();
    expect(session.state().route).toBeNull();
    session.dispose();
  });

  it('enforces Lost Mode, double-confirmed Erase, and what a person adds stays, without a made up place', async () => {
    let savedJson: string | null = null;
    const storage = {
      load: () => savedJson,
      save: (text: string) => {
        savedJson = text;
      },
    };
    const session = new LocatorSession({ storage });
    await session.refresh();

    await session.setLostMode('dev-laptop', {
      active: true,
      phone: '+1 604 555 0101',
      message: 'Please return',
    });
    expect(session.state().devices.find((d) => d.id === 'dev-laptop')?.lost.active).toBe(true);

    await expect(session.eraseDevice('dev-laptop', 'NOPE')).rejects.toThrow();
    await session.eraseDevice('dev-laptop', 'ERASE');
    expect(session.state().devices.find((d) => d.id === 'dev-laptop')?.erased).toBe(true);

    const addedBeacon = session.addBeaconItem('Camera Bag', 'backpack', '04abcd');
    expect(session.state().items.some((i) => i.id === addedBeacon.id)).toBe(true);

    const addedLinux = session.registerHausDevice('Studio Server', 'desktop');
    expect(session.state().devices.some((d) => d.id === addedLinux.id)).toBe(true);

    const addedFriend = session.shareWithFriend('Alex Rivera', 'alex@yuzu.local');
    expect(session.state().people.some((p) => p.id === addedFriend.id)).toBe(true);

    session.setLocationLabel('Work');
    expect(session.state().me.labelPreset).toBe('Work');
    session.removeEntity(addedBeacon.id);
    expect(session.state().items.some((i) => i.id === addedBeacon.id)).toBe(false);
    session.rename('dev-laptop', 'Travel laptop');
    session.removeEntity('dev-watch');
    session.dispose();

    const again = new LocatorSession({ storage });
    expect(again.state().devices.map((one) => one.id)).toEqual([addedLinux.id]);
    expect(again.state().people[0]?.coord).toBeUndefined();
    await again.refresh();
    const { devices, people } = again.state();
    expect(devices.find((one) => one.id === 'dev-laptop')?.name).toBe('Travel laptop');
    expect(devices.some((one) => one.id === 'dev-watch')).toBe(false);
    expect(people.some((one) => one.id === addedFriend.id)).toBe(true);
    again.dispose();
  });

  it('takes the place of this computer from where it was found, not from the last time', async () => {
    let coord = { lat: 10, lon: 20, accuracyM: 30 };
    const storage = {
      load: () => JSON.stringify({ me: { coord: { lat: 1, lon: 2 } } }),
      save: vi.fn(),
    };
    const session = new LocatorSession({
      storage,
      providers: [
        {
          id: 'yuzu-findd',
          name: 'Here',
          snapshot: async () => ({
            people: [],
            devices: [],
            items: [],
            me: { coord },
            health: {
              id: 'yuzu-findd',
              name: 'Here',
              installed: true,
              connected: true,
              detail: '',
            },
          }),
          playSound: async () => 'pending',
        },
      ],
    });
    expect(session.state().meKnown).toBe(false);
    await session.refresh();
    expect(session.state()).toMatchObject({ meKnown: true, me: { coord }, flyTarget: coord });
    coord = { lat: 11, lon: 21, accuracyM: 30 };
    await session.refresh();
    expect(session.state().me.coord).toEqual(coord);
    session.dispose();
  });

  it('gracefully handles unconfigured YuzuFinddProvider RPC', async () => {
    const provider = new YuzuFinddProvider();
    const snap = await provider.snapshot();
    expect(snap.health.connected).toBe(false);
    expect(snap.health.installed).toBe(false);
    expect(await provider.playSound('x')).toBe('pending');
  });

  it('reverse-geocodes coordinates with Nominatim formatting, Photon fallback, and grid cache', async () => {
    expect(
      formatReverseAddress({ house_number: '123', road: 'Main St', city: 'Vancouver', state_code: 'BC' }),
    ).toBe('123 Main St, Vancouver');
    expect(formatReverseAddress({ city: 'Port Coquitlam', state_code: 'BC' })).toBe(
      'Port Coquitlam, BC',
    );
    expect(geoCacheKey({ lat: 49.28271, lon: -123.12074 })).toBe('v2:49.2827,-123.1207');

    let calls = 0;
    const geocoder = new ReverseGeocoder(undefined, async (url) => {
      calls += 1;
      const href = String(url);
      if (href.includes('nominatim')) return new Response('rate limited', { status: 429 });
      return new Response(
        JSON.stringify({ features: [{ properties: { street: 'Robson St', city: 'Vancouver' } }] }),
        { status: 200, headers: { 'content-type': 'application/json' } },
      );
    });
    const first = await geocoder.resolve({ lat: 49.2827, lon: -123.1207 });
    const second = await geocoder.resolve({ lat: 49.28272, lon: -123.12068 });
    expect(first).toBe('Robson St, Vancouver');
    expect(second).toBe('Robson St, Vancouver');
    expect(calls).toBe(2);
  });

  it('prefers the closest building street over a closer bare road centerline', async () => {
    const geocoder = new ReverseGeocoder(undefined, async (url) => {
      const href = String(url);
      if (href.includes('nominatim')) {
        // Nominatim snapped to an adjacent side street without a house number.
        return new Response(
          JSON.stringify({
            address: { road: 'Alley Way', city: 'Langford' },
            display_name: 'Alley Way, Langford, BC, Canada',
          }),
          { status: 200, headers: { 'content-type': 'application/json' } },
        );
      }
      return new Response(
        JSON.stringify({
          features: [
            {
              geometry: { coordinates: [-123.4926, 48.4675] },
              properties: {
                type: 'house',
                housenumber: '10',
                street: 'Alley Way',
                city: 'Langford',
              },
            },
            {
              geometry: { coordinates: [-123.49226, 48.46741] },
              properties: {
                type: 'house',
                housenumber: '561',
                street: 'Bellamy Close',
                city: 'Langford',
              },
            },
          ],
        }),
        { status: 200, headers: { 'content-type': 'application/json' } },
      );
    });
    expect(
      await geocoder.resolve({ lat: 48.4674, lon: -123.49226, accuracyM: 20 }),
    ).toBe('561 Bellamy Close, Langford');
  });
});
