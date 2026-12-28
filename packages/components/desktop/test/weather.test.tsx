/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

// @vitest-environment happy-dom
import { act } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  buildFallbackSnapshot,
  computeMoonInfo,
  computeSolarArc,
  DEFAULT_WEATHER_LOCATIONS,
  deriveWeatherAlerts,
  describeWmo,
  formatTemp,
  openWeather,
  parseOpenMeteoResponse,
  PrecipitationPhysics,
  resolveLiveScene,
  SkyRenderer,
  WeatherApp,
  type WeatherDataPort,
  type WeatherLocation,
} from '../src/programs/weather/index.js';
import { createCloudProfile } from '../src/programs/weather/palette.js';
import {
  createBoundsRegistry,
  setCardBounds,
  setViewportBounds,
} from '../src/programs/weather/scene.js';
import {
  arcgisDarkBaseTileUrl,
  arcgisDarkRefTileUrl,
  latLonToWorldPx,
  visibleMapTiles,
  worldPxToLatLon,
} from '../src/programs/weather/tiles.js';
import { computeVirtualWindow } from '../src/programs/weather/sidebar.js';
import { resolveTimelineBlend } from '../src/programs/weather/radar-draw.js';
import { createMemoryStore, MockDesktop } from '../src/mocks/index.js';
import { screen, type Screen } from './fixtures/screen.js';

let page: Screen | null = null;

afterEach(() => {
  page?.close();
  page = null;
  vi.useRealTimers();
});

const SAMPLE_CITY: WeatherLocation = {
  id: 'osaka-jp',
  name: 'Osaka',
  region: 'Osaka',
  country: 'Japan',
  countryCode: 'JP',
  latitude: 34.6937,
  longitude: 135.5023,
  timezone: 'Asia/Tokyo',
};

describe('weather astronomy, WMO telemetry, and Open-Meteo parsing', () => {
  it('computes accurate moon phases and solar arc elevations offline', () => {
    const newMoon = computeMoonInfo(new Date(Date.UTC(2000, 0, 6, 18, 14, 0)));
    expect(newMoon.name).toBe('New Moon');
    expect(newMoon.illumination).toBeLessThanOrEqual(2);

    const fullMoon = computeMoonInfo(new Date(Date.UTC(2000, 0, 21, 4, 40, 0)), {
      latitude: 49.2827,
      longitude: -123.1207,
      utcOffsetSeconds: -28800,
    });
    expect(fullMoon.name).toBe('Full Moon');
    expect(fullMoon.illumination).toBeGreaterThanOrEqual(98);

    // Rising Moon in Northern Hemisphere tilts counter-clockwise; Southern Hemisphere flips orientation.
    const north = computeMoonInfo(new Date('2026-12-25T05:00:00Z'), {
      latitude: 49.2827,
      longitude: -123.1207,
      utcOffsetSeconds: -28800,
    });
    expect(north.name).toBe('Waning Gibbous');
    expect(north.rotationDeg).toBeLessThan(-20);

    const midday = computeSolarArc(
      '2026-06-21T13:00',
      '2026-06-21T05:15',
      '2026-06-21T21:15',
      48.5,
    );
    expect(midday.isDaylight).toBe(true);
    expect(midday.elevationDeg).toBeGreaterThan(40);
    expect(midday.nextLabel).toBe('SUNSET');

    const midnight = computeSolarArc(
      '2026-12-24T22:30',
      '2026-12-24T08:04',
      '2026-12-24T16:24',
      48.5,
    );
    expect(midnight.isDaylight).toBe(false);
    expect(midnight.elevationDeg).toBeLessThan(0);
    expect(midnight.nextLabel).toBe('SUNRISE');
  });

  it('resolves live sky scenes including golden-hour sunset and formats units', () => {
    const clearDay = buildFallbackSnapshot(DEFAULT_WEATHER_LOCATIONS[2]!);
    expect(resolveLiveScene(clearDay.current, 32)).toBe('clear-day');
    expect(resolveLiveScene(clearDay.current, 4)).toBe('sunset');
    expect(describeWmo(95).label).toBe('Thunderstorm');
    expect(formatTemp(4, 'c')).toBe('4°');
    expect(formatTemp(4, 'f')).toBe('39°');
  });

  it('parses Open-Meteo forecast and air-quality payloads without API keys', () => {
    const hours = Array.from({ length: 72 }, (_, i) => {
      const day = 23 + Math.floor(i / 24);
      const hr = i % 24;
      return `2026-12-${String(day).padStart(2, '0')}T${String(hr).padStart(2, '0')}:00`;
    });
    const days = Array.from({ length: 10 }, (_, i) => `2026-12-${String(24 + i).padStart(2, '0')}`);

    const snapshot = parseOpenMeteoResponse(
      SAMPLE_CITY,
      {
        utc_offset_seconds: 32400,
        timezone: 'Asia/Tokyo',
        elevation: 12,
        current: {
          time: '2026-12-24T12:00',
          temperature_2m: 6.4,
          apparent_temperature: 4.8,
          relative_humidity_2m: 91,
          dew_point_2m: 5,
          is_day: 1,
          precipitation: 2.6,
          rain: 2.6,
          snowfall: 0,
          weather_code: 63,
          cloud_cover: 95,
          pressure_msl: 1004,
          wind_speed_10m: 18,
          wind_direction_10m: 190,
          wind_gusts_10m: 62,
          visibility: 4800,
        },
        minutely_15: {
          precipitation: [0.6, 0.8, 0.5, 0.4, 0.2],
          snowfall: [0, 0, 0, 0, 0],
        },
        hourly: {
          time: hours,
          temperature_2m: hours.map(() => 6),
          apparent_temperature: hours.map(() => 4.5),
          relative_humidity_2m: hours.map(() => 90),
          precipitation_probability: hours.map(() => 85),
          precipitation: hours.map(() => 1.2),
          snowfall: hours.map(() => 0),
          weather_code: hours.map(() => 63),
          pressure_msl: hours.map((_, i) => 1010 - i * 0.15),
          cloud_cover: hours.map(() => 92),
          wind_speed_10m: hours.map(() => 18),
          wind_direction_10m: hours.map(() => 190),
          wind_gusts_10m: hours.map(() => 34),
          uv_index: hours.map(() => 1),
          is_day: hours.map((_, i) => (i % 24 >= 8 && i % 24 <= 16 ? 1 : 0)),
        },
        daily: {
          time: days,
          weather_code: days.map(() => 63),
          temperature_2m_max: days.map(() => 9),
          temperature_2m_min: days.map(() => 4),
          sunrise: days.map((d) => `${d}T08:05`),
          sunset: days.map((d) => `${d}T16:22`),
          daylight_duration: days.map(() => 29800),
          uv_index_max: days.map(() => 1.5),
          precipitation_sum: days.map(() => 14),
          precipitation_probability_max: days.map(() => 90),
          wind_speed_10m_max: days.map(() => 24),
          wind_gusts_10m_max: days.map(() => 62),
          wind_direction_10m_dominant: days.map(() => 185),
        },
      },
      {
        current: {
          us_aqi: 112,
          european_aqi: 74,
          pm2_5: 38.4,
          pm10: 52.1,
          ozone: 48,
          nitrogen_dioxide: 14,
        },
        hourly: { us_aqi: [64] },
      },
      null,
    );

    expect(snapshot.source).toBe('live');
    expect(snapshot.current.temperature).toBe(6.4);
    expect(snapshot.current.pressureTrend).toBe('steady');
    expect(snapshot.minutely).toHaveLength(30);
    expect(snapshot.hourly).toHaveLength(24);
    expect(snapshot.daily).toHaveLength(10);
    expect(snapshot.daily[0]?.precipSlots).toHaveLength(12);
    expect(snapshot.airQuality.usAqi).toBe(112);

    const alerts = deriveWeatherAlerts(snapshot.current, snapshot.daily, snapshot.airQuality);
    expect(alerts.map((a) => a.id)).toContain('heavy-rain');
    expect(alerts.map((a) => a.id)).toContain('wind-advisory');
    expect(alerts.map((a) => a.id)).toContain('air-quality');
  });
});

describe('rain-bounce glass card collision physics and sky simulation', () => {
  it('bounces falling raindrops upward off glass card top rims and tracks scroll offset', () => {
    const physics = new PrecipitationPhysics();
    const card = { id: 'next-hour', x: 120, contentY: 280, width: 320, height: 140, radius: 18 };
    const scrollTop = 60; // Live top rim sits at y = 220

    // Seed a drop right above the card's scrolled top rim heading downward.
    physics.drops.push({
      x: 240,
      y: 214,
      vx: 10,
      vy: 600,
      len: 16,
      width: 1.2,
      alpha: 0.5,
      depth: 0.85,
      isSnow: false,
      phase: 0,
    });

    physics.step(0.02, 960, 640, 'rain', 14, [card], scrollTop, 1);

    expect(physics.splashes.length).toBeGreaterThanOrEqual(1);
    expect(physics.splashes[0]?.y).toBe(220);
    expect(physics.bounces.length).toBeGreaterThanOrEqual(1);
    expect(physics.bounces.every((drop) => drop.vy < 0)).toBe(true);

    // Switching from rain to clear smoothly fades precipitation intensity instead of snapping to zero.
    physics.step(0.05, 960, 640, 'clear-day', 8, [card], scrollTop, 1.05);
    expect(physics.currentIntensity).toBeGreaterThan(0.5);
    expect(physics.currentIntensity).toBeLessThan(1);
  });

  it('re-projects child card bounds accurately when cards mount before viewport bounds settle', () => {
    const reg = createBoundsRegistry();
    // Child card mounts first (window sits at desktop x=140, y=85).
    setCardBounds(reg, 'ten-day', { x: 180, y: 340, width: 300, height: 420 }, 18);
    expect(reg.cards.size).toBe(0);

    // Parent WeatherApp viewport bounds arrive immediately after.
    setViewportBounds(reg, { x: 140, y: 85, width: 1020, height: 700 });
    const projected = reg.cards.get('ten-day');
    expect(projected).toEqual({
      id: 'ten-day',
      x: 40,
      contentY: 255,
      width: 300,
      height: 420,
      radius: 18,
    });
  });

  it('smoothly transitions sky scenes and computes accurate dark OSM Mercator tiles', () => {
    const sky = new SkyRenderer();
    sky.step(0.05, 264, 166, 'rain', 16);
    expect(sky.currentStarOpacity).toBe(0);

    // Transition from rain to clear-night should smoothly interpolate stars rather than snapping.
    sky.step(0.05, 264, 166, 'clear-night', 10);
    expect(sky.isTransitioning).toBe(true);
    expect(sky.currentStarOpacity).toBeGreaterThan(0);
    expect(sky.currentStarOpacity).toBeLessThan(0.95);
    for (let i = 0; i < 40; i++) sky.step(0.05, 264, 166, 'clear-night', 10);
    expect(sky.currentStarOpacity).toBeCloseTo(1, 2);

    // Distinct seeds produce distinct randomized cloud profiles within realistic bounds.
    const profA = createCloudProfile(101);
    const profB = createCloudProfile(909);
    expect(profA.originX).not.toBeCloseTo(profB.originX, 2);
    expect(profA.macroScale).toBeGreaterThanOrEqual(0.86);
    expect(profA.macroScale).toBeLessThanOrEqual(1.16);

    // Switching cities smoothly engages cloud sweep transition.
    sky.step(0.05, 264, 166, 'overcast', 12, 'vancouver-ca');
    sky.step(0.05, 264, 166, 'overcast', 12, 'tokyo-jp');
    expect(sky.isTransitioning).toBe(true);

    // Continuous radar timeline interpolates smoothly between 2h frames and across the +12h -> Now wrap.
    const mid = resolveTimelineBlend(2.5);
    expect(mid.s0).toBe(2);
    expect(mid.s1).toBe(3);
    expect(mid.t).toBeCloseTo(0.5, 4);
    const wrap = resolveTimelineBlend(6.3);
    expect(wrap.s0).toBe(6);
    expect(wrap.s1).toBe(0);
    expect(wrap.t).toBeCloseTo(0.5, 4);

    // Web Mercator round-trip and keyless ArcGIS World Dark Gray Canvas tile layout around Vancouver.
    const world = latLonToWorldPx(49.2827, -123.1207, 8);
    const back = worldPxToLatLon(world.x, world.y, 8);
    expect(back.lat).toBeCloseTo(49.2827, 4);
    expect(back.lon).toBeCloseTo(-123.1207, 4);
    const tiles = visibleMapTiles(49.2827, -123.1207, 8, 340, 222);
    expect(tiles.length).toBeGreaterThanOrEqual(4);
    expect(arcgisDarkBaseTileUrl(tiles[0]!.z, tiles[0]!.x, tiles[0]!.y)).toBe(
      `https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Dark_Gray_Base/MapServer/tile/8/${tiles[0]!.y}/${tiles[0]!.x}`,
    );
    expect(arcgisDarkRefTileUrl(tiles[0]!.z, tiles[0]!.x, tiles[0]!.y)).toBe(
      `https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Dark_Gray_Reference/MapServer/tile/8/${tiles[0]!.y}/${tiles[0]!.x}`,
    );
  });
});

describe('WeatherSession persistence and WeatherApp UI', () => {
  it('persists added cities and temperature units through StorePort', async () => {
    const store = createMemoryStore();
    const api: WeatherDataPort = {
      fetchForecast: async (loc) => ({ ...buildFallbackSnapshot(loc), source: 'live' }),
      searchLocations: async (q) => (q.toLowerCase().includes('osa') ? [SAMPLE_CITY] : []),
    };

    const first = openWeather(store, api);
    first.setUnit('f');
    first.addLocation(SAMPLE_CITY, true);
    await vi.waitFor(() => expect(first.activeSnapshot().source).toBe('live'));

    const restored = openWeather(store, api);
    expect(restored.state.state().unit).toBe('f');
    expect(restored.activeLocation().id).toBe(SAMPLE_CITY.id);
  });

  it('renders the full atmospheric dashboard, switches modes and units, and searches cities', async () => {
    const api: WeatherDataPort = {
      fetchForecast: async (loc) => ({ ...buildFallbackSnapshot(loc), source: 'live' }),
      searchLocations: async (q) => (q.toLowerCase().includes('osa') ? [SAMPLE_CITY] : []),
    };
    const session = openWeather(createMemoryStore(), api);

    page = screen(<WeatherApp window={{ width: 1060, height: 700 }} session={session} />);
    await act(async () => {
      await Promise.resolve();
    });

    // Core hero and cards present on initial render (Vancouver coastal rain).
    expect(page.root.textContent).toContain('Vancouver');
    expect(page.root.textContent).toContain('10-Day Forecast');
    expect(page.root.textContent).toContain('Air Quality');
    expect(page.root.textContent).toContain('Pressure');
    expect(page.all('[data-kgx-kind="weather-precipitation"]').length).toBe(1);

    // The region decides until the person does: the United States read °F.
    expect(session.state.state().unit).toBeUndefined();
    const unitBtn = page.root.querySelector('[aria-label="Switch temperature unit"]');
    if (!unitBtn) throw new Error('missing unit switch');
    expect(unitBtn.textContent).toBe('°F');
    page.click(unitBtn);
    expect(session.state.state().unit).toBe('c');
    page.click(unitBtn);
    expect(session.state.state().unit).toBe('f');
    expect(page.root.textContent).toContain('°F');

    // Switch forecast mode to Wind and confirm synchronized Map update.
    act(() => session.setMode('wind'));
    expect(page.root.textContent).toContain('Wind Map');

    // Switch atmosphere preview to Clear Sky Day and confirm rain overlay hides.
    act(() => session.setAtmosphere('clear-day'));
    expect(page.all('[data-kgx-kind="weather-precipitation"]').length).toBe(0);

    // Open locations sidebar and verify virtualized live mini-skies mount.
    const sidebarBtn = page.root.querySelector('[aria-label="Show locations sidebar"]');
    if (!sidebarBtn) throw new Error('missing sidebar toggle');
    page.click(sidebarBtn);
    expect(page.all('[data-kgx-kind="weather-sidebar"]').length).toBe(1);
    expect(page.all('[data-kgx-kind="weather-mini-sky"]').length).toBeGreaterThanOrEqual(1);

    // Virtual window clamps rendered region count when many cities are saved.
    expect(computeVirtualWindow(40, 0, 360)).toEqual([0, 5]);
    expect(computeVirtualWindow(40, 900, 360)).toEqual([9, 15]);

    session.dispose();
  });

  it('draws what lies over the sky alike on a light and a dark desktop', () => {
    const looks = (['light', 'dark'] as const).map((mode) => {
      const session = openWeather(createMemoryStore(), {
        fetchForecast: () => new Promise(() => undefined),
        searchLocations: async () => [],
      });
      const shown = screen(
        <WeatherApp window={{ width: 1060, height: 700 }} session={session} />,
        mode,
      );
      const styles = [
        shown.named('Switch temperature unit'),
        shown.named('Forecast layer mode', 'radiogroup'),
      ].flatMap((part) =>
        [part, ...part.querySelectorAll('*')].map((el) => el.getAttribute('style')),
      );
      shown.close();
      session.dispose();
      return styles;
    });
    expect(looks[0]).toEqual(looks[1]);
  });

  it('opens Weather cleanly from the YuzuOS desktop dock', () => {
    vi.useFakeTimers();
    const fetchSpy = vi
      .spyOn(globalThis, 'fetch')
      .mockRejectedValue(new Error('offline test environment'));
    try {
      page = screen(
        <MockDesktop
          startMs={0}
          screens={[{ id: 'main', frame: { x: 0, y: 0, width: 1280, height: 800 }, scale: 1 }]}
        />,
      );
      const tile = page.root.querySelector('[data-kgx-kind="dock-tile"][data-dock-id="weather"]');
      if (!tile) throw new Error('weather tile missing from dock');
      page.click(tile);
      act(() => void vi.advanceTimersByTime(30));
      const win = page.root.querySelector('[data-kgx-kind="desktop-window"][data-app="weather"]');
      expect(win).not.toBeNull();
      expect(win?.querySelector('[data-kgx-kind="weather-app"]')).not.toBeNull();
    } finally {
      fetchSpy.mockRestore();
    }
  });
});
