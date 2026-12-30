// @vitest-environment happy-dom
/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { act } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createMemoryStore } from '../src/mocks/index.js';
import {
  atNow,
  buildFallbackSnapshot,
  DEFAULT_WEATHER_LOCATIONS,
  openWeather,
  WeatherApp,
  weatherMenus,
  type HourlyPoint,
  type WeatherDataPort,
  type WeatherSnapshot,
} from '../src/programs/weather/index.js';
import { startFrames } from '../src/programs/weather/live/frames.js';
import { screen, type Screen } from './fixtures/screen.js';

const START = Date.UTC(2026, 11, 25, 12, 10);
const HOUR = 3_600_000;
const [home, other] = DEFAULT_WEATHER_LOCATIONS;
if (!home || !other) throw new Error('There are no places.');

/** Three days, each hour of which is one degree warmer than the last. */
function live(location = home!, fetchedAt = START): WeatherSnapshot {
  const base = buildFallbackSnapshot(location);
  const [hour] = base.hourly;
  const [day] = base.daily;
  if (!hour || !day) throw new Error('The example is empty.');
  const midnight = Date.UTC(2026, 11, 25);
  const iso = (at: number): string => new Date(at).toISOString().slice(0, 16);
  const ahead = Array.from({ length: 72 }, (_, i): HourlyPoint => {
    const time = iso(midnight + i * HOUR);
    return { ...hour, time, hour: i % 24, temperature: i, precipitationMm: 0, snowfallCm: 0 };
  });
  const daily = [0, 1, 2].map((i) => ({
    ...day,
    date: iso(midnight + i * 24 * HOUR).slice(0, 10),
  }));
  return {
    ...base,
    source: 'live',
    fetchedAt,
    utcOffsetSeconds: 0,
    localIsoTime: iso(fetchedAt),
    ahead,
    hourly: ahead.slice(12, 36),
    daily,
  };
}

function network() {
  let works = true;
  const asked: string[] = [];
  const api: WeatherDataPort = {
    fetchForecast: async (location) => {
      asked.push(location.id);
      if (!works) throw new Error('There is no network.');
      return live(location, Date.now());
    },
    searchLocations: async () => [],
  };
  return {
    api,
    asked,
    cut: () => {
      works = false;
    },
  };
}

let page: Screen | undefined;
beforeEach(() => {
  vi.useFakeTimers({ now: START });
});
afterEach(() => {
  page?.close();
  page = undefined;
  vi.useRealTimers();
});

describe('a forecast that was read before', () => {
  it('tells of this hour, and not of the one it was read in', () => {
    const now = atNow(live(), START + 14 * HOUR);
    expect(now?.localIsoTime).toBe('2026-12-26T02:10');
    expect(now?.current.temperature).toBe(26);
    expect(now?.hourly[0]?.temperature).toBe(26);
    expect(now?.daily.map(({ date }) => date)).toEqual(['2026-12-26', '2026-12-27']);
  });

  it('keeps what was measured within the hour, and ends with its last day', () => {
    const read = live();
    expect(atNow(read, START + 60_000)?.current).toBe(read.current);
    expect(atNow(read, START + 80 * HOUR)).toBeNull();
  });
});

describe('WeatherSession', () => {
  it('shows the last forecast without a network, also after a new start', async () => {
    const store = createMemoryStore();
    const { api, asked, cut } = network();
    const first = openWeather(store, api);
    await first.refresh();
    first.setMode('wind');
    first.setSidebarOpen(true);
    cut();

    vi.setSystemTime(START + 2 * HOUR);
    const later = openWeather(store, api);
    expect(later.state.state()).toMatchObject({
      mode: 'wind',
      mapLayer: 'wind',
      sidebarOpen: true,
    });
    expect(later.activeSnapshot()).toMatchObject({ source: 'live', current: { temperature: 14 } });
    await later.refresh();
    expect(later.state.state().statusMessage).toMatchObject({
      text: 'Offline · Forecast from {time}',
    });

    // It does not ask all the time then, but a person can.
    const before = asked.length;
    await later.refresh();
    expect(asked).toHaveLength(before);
    await later.refresh(undefined, true);
    expect(asked).toHaveLength(before + 1);
  });

  it('asks anew when the forecast is old, or when the person wants it', async () => {
    const { api, asked } = network();
    const session = openWeather(createMemoryStore(), api);
    await session.refresh();
    await session.refresh();
    expect(asked).toHaveLength(1);
    await session.refresh(undefined, true);
    expect(asked).toHaveLength(2);
    vi.setSystemTime(START + 11 * 60_000);
    session.keepFresh();
    expect(asked).toHaveLength(3);
  });

  it('asks for the land around only of the place that is looked at', async () => {
    const asked: [string, boolean | undefined][] = [];
    const session = openWeather(createMemoryStore(), {
      ...network().api,
      fetchForecast: async (location, _signal, around) => {
        asked.push([location.id, around]);
        return { ...live(location), mapped: around === true };
      },
    });
    await session.refresh();
    await session.refresh(other.id);
    session.selectLocation(other.id);
    expect(asked).toEqual([
      [home.id, true],
      [other.id, false],
      [other.id, true],
    ]);
  });

  it('forgets the forecast of a place with the place', async () => {
    const store = createMemoryStore();
    const session = openWeather(store, network().api);
    await session.refresh(other.id);
    expect(store.load()).toContain('"source":"live"');
    session.removeLocation(other.id);
    expect(session.state.state().snapshots[other.id]).toBeUndefined();
    expect(store.load()).not.toContain('"source":"live"');
  });
});

describe('Weather', () => {
  it('shows the hours of the day that is chosen, and has menus and keys', async () => {
    const session = openWeather(createMemoryStore(), network().api);
    await session.refresh();
    page = screen(<WeatherApp window={{ width: 1060, height: 700 }} session={session} />);
    const text = () => page?.root.textContent ?? '';
    expect(text()).toContain('Now');
    act(() => session.setDay('2026-12-27'));
    expect(text()).toContain('Conditions · Sun');
    expect(text()).toContain('48°');
    act(() => session.setDay(null));
    expect(text()).not.toContain('Conditions · Sun');

    const places = weatherMenus(session).find(({ id }) => id === 'locations');
    expect(places?.items[0]).toMatchObject({ label: home.name, checked: true, shortcut: '⌘1' });
    const app = page.root.querySelector('[data-kgx-kind="weather-app"]');
    act(() => {
      app?.dispatchEvent(new KeyboardEvent('keydown', { key: '2', metaKey: true, bubbles: true }));
    });
    expect(session.state.state().selectedId).toBe(other.id);
  });

  it('draws about once a second behind another window, and not at all after its end', () => {
    vi.stubGlobal('requestAnimationFrame', undefined);
    const lively = { current: true };
    const draw = vi.fn(() => 58);
    const stop = startFrames(draw, lively);
    vi.advanceTimersByTime(505);
    expect(draw).toHaveBeenCalledTimes(11);
    lively.current = false;
    vi.advanceTimersByTime(50);
    draw.mockClear();
    vi.advanceTimersByTime(1600);
    expect(draw).toHaveBeenCalledTimes(2);
    stop();
    draw.mockClear();
    vi.advanceTimersByTime(500);
    expect(draw).not.toHaveBeenCalled();
    vi.unstubAllGlobals();
  });
});
