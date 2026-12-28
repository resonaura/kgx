/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */
// @vitest-environment happy-dom

import * as React from 'react';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { KgxUiProvider } from '@kgx/ui';
import { mizu } from '@kgx/theme-mizu';
import { createMemoryStore } from '../src/mocks/system.js';
import {
  CHIME_SOUNDS,
  CLASSIC_SOUNDS,
  ClockApp,
  clockMenus,
  CONTINENT_POLYGONS,
  computeSubsolarPoint,
  formatAlarmSchedule,
  formatStopwatchMs,
  formatTimerRemaining,
  MELODY_SOUNDS,
  openClock,
  searchWorldCities,
  solarNightOpacity,
  ClockSoundPlayer,
  SoundPickerPanel,
  SoundTriggerButton,
  terminatorLatAtLon,
  WORLD_CITIES,
  zoneTimeInfo,
} from '../src/programs/clock/index.js';
import { createClockWidgetProvider } from '../src/widgets/builtin/clock.js';

describe('Clock app: cartography, cities, alarms, stopwatch, timers, and widgets', () => {
  it('decodes Natural Earth 110m coastlines and computes accurate solar terminator points', () => {
    expect(CONTINENT_POLYGONS.length).toBeGreaterThanOrEqual(100);
    const totalVertices = CONTINENT_POLYGONS.reduce((sum, ring) => sum + ring.length, 0);
    expect(totalVertices).toBeGreaterThan(3000);

    const summerNoon = computeSubsolarPoint(new Date(Date.UTC(2026, 5, 21, 12, 0, 0)));
    expect(summerNoon.latitude).toBeGreaterThan(22.5);
    expect(Math.abs(summerNoon.longitude)).toBeLessThan(2);

    const winterNoon = computeSubsolarPoint(new Date(Date.UTC(2026, 11, 21, 12, 0, 0)));
    expect(winterNoon.latitude).toBeLessThan(-22.5);
    expect(Math.abs(winterNoon.longitude)).toBeLessThan(2);

    const lat = terminatorLatAtLon(0, winterNoon, 0);
    expect(lat).toBeGreaterThan(60);

    // Horizon, civil (-6 deg), and nautical (-12 deg) twilight curves must be smooth across all 360 deg.
    for (const elev of [0, -6, -12]) {
      let prev = terminatorLatAtLon(-180, winterNoon, elev);
      for (let lon = -179; lon <= 180; lon += 1) {
        const cur = terminatorLatAtLon(lon, winterNoon, elev);
        expect(Math.abs(cur - prev)).toBeLessThan(3.5);
        prev = cur;
      }
    }

    // Smooth continuous twilight gradient: 0 in full day, ~0.5 in civil twilight, 1 in deep night.
    expect(solarNightOpacity(Math.sin((10 * Math.PI) / 180))).toBe(0);
    expect(solarNightOpacity(Math.sin((-6 * Math.PI) / 180))).toBeGreaterThan(0.4);
    expect(solarNightOpacity(Math.sin((-6 * Math.PI) / 180))).toBeLessThan(0.6);
    expect(solarNightOpacity(Math.sin((-20 * Math.PI) / 180))).toBe(1);
  });

  it('searches world cities by name, country, and UTC offset and persists reordered cities', () => {
    const refDate = new Date(Date.UTC(2026, 0, 15, 12, 0, 0));
    expect(searchWorldCities('tokyo', refDate).some((c) => c.id === 'tokyo')).toBe(true);
    expect(searchWorldCities('ukraine', refDate).some((c) => c.id === 'kyiv')).toBe(true);
    expect(searchWorldCities('UTC+9', refDate).some((c) => c.id === 'tokyo')).toBe(true);

    const info = zoneTimeInfo(refDate, 'Asia/Tokyo', true);
    expect(info.hour).toBe(21);
    expect(info.isDay).toBe(false);
    expect(info.utcLabel).toBe('UTC+9');

    const store = createMemoryStore();
    const onCitiesChange = vi.fn();
    const session = openClock(store, { onCitiesChange });
    const sydney = WORLD_CITIES.find((c) => c.id === 'sydney')!;
    session.addCity(sydney);
    expect(onCitiesChange).toHaveBeenCalledTimes(1);
    expect(session.state.state().cities.some((c) => c.id === 'sydney')).toBe(true);

    const beforeOrder = session.state.state().cities.map((c) => c.id);
    session.moveCity(0, 1);
    expect(session.state.state().cities[1]?.id).toBe(beforeOrder[0]);

    const restored = openClock(store);
    expect(restored.state.state().cities.map((c) => c.id)).toEqual(
      session.state.state().cities.map((c) => c.id),
    );
  });

  it('fires background alarms, supports 9-minute Snooze and Stop notification actions', () => {
    let wallNow = new Date(2026, 0, 5, 7, 29, 50).getTime(); // Monday 07:29:50 local
    const notifications: {
      readonly id: string;
      readonly title: string;
      readonly actions: readonly { readonly id: string }[];
    }[] = [];
    const store = createMemoryStore();
    const session = openClock(store, {
      now: () => wallNow,
      notify: (spec) => {
        const id = `n-${notifications.length + 1}`;
        notifications.push({ id, title: spec.title, actions: spec.actions });
        return id;
      },
    });

    const alarm = session.saveAlarm(
      {
        hour: 7,
        minute: 30,
        label: 'Morning Run',
        repeatDays: [1, 3, 5],
        sound: 'furin',
        snooze: true,
      },
      null,
    );
    expect(formatAlarmSchedule(alarm.repeatDays)).toBe('Mon, Wed, Fri');
    expect(formatAlarmSchedule([1, 2, 3, 4, 5])).toBe('Weekdays');
    expect(formatAlarmSchedule([])).toBe('One-time');

    session.tick();
    expect(notifications).toHaveLength(0);

    // Advance into 07:30 -> alarm fires once and dispatches Snooze/Stop notification.
    wallNow = new Date(2026, 0, 5, 7, 30, 5).getTime();
    session.tick();
    expect(notifications).toHaveLength(1);
    expect(notifications[0]?.title).toBe('Morning Run');
    expect(notifications[0]?.actions.map((a) => a.id)).toEqual(['snooze', 'stop']);
    expect(session.state.state().ringing).toHaveLength(1);

    // Same minute does not double-fire.
    wallNow = new Date(2026, 0, 5, 7, 30, 40).getTime();
    session.tick();
    expect(notifications).toHaveLength(1);

    // Snooze via system notification action -> rings again after 9 minutes.
    expect(session.handleNotificationAction(notifications[0]!.id, 'snooze')).toBe(true);
    expect(session.state.state().ringing).toHaveLength(0);
    wallNow += 9 * 60_000 + 500;
    session.tick();
    expect(notifications).toHaveLength(2);
    expect(session.state.state().ringing).toHaveLength(1);

    // Stop via notification action.
    expect(session.handleNotificationAction(notifications[1]!.id, 'stop')).toBe(true);
    expect(session.state.state().ringing).toHaveLength(0);
    session.dispose();
  });

  it('tracks monotonic stopwatch elapsed time and lap splits without drift', () => {
    let perf = 1_000;
    const session = openClock(createMemoryStore(), { perfNow: () => perf });

    session.toggleStopwatch();
    perf += 12_340;
    expect(session.stopwatchElapsedMs()).toBe(12_340);
    expect(formatStopwatchMs(12_340)).toBe('00:12.34');

    session.recordLap();
    perf += 8_500;
    session.recordLap();
    perf += 15_000;
    session.recordLap();
    session.toggleStopwatch();

    const { laps } = session.state.state().stopwatch;
    expect(laps.map((l) => l.splitMs)).toEqual([15_000, 8_500, 12_340]);
    expect(session.stopwatchElapsedMs()).toBe(35_840);

    session.resetStopwatch();
    expect(session.stopwatchElapsedMs()).toBe(0);
    expect(session.state.state().stopwatch.laps).toHaveLength(0);
  });

  it('runs multiple concurrent timers, handles Pause/Resume/Repeat/Stop Playing, and persists', () => {
    let wallNow = 1_700_000_000_000;
    const onStopMedia = vi.fn();
    const notes: { readonly id: string; readonly title: string }[] = [];
    const store = createMemoryStore();
    const session = openClock(store, {
      now: () => wallNow,
      onStopMedia,
      notify: (spec) => {
        const id = `t-${notes.length + 1}`;
        notes.push({ id, title: spec.title });
        return id;
      },
    });

    const tea = session.startTimer(60_000, 'Tea', 'sunrise')!;
    const media = session.startTimer(30_000, 'Sleep', 'stop-playing')!;
    expect(session.state.state().timers).toHaveLength(2);
    expect(formatTimerRemaining(60_000)).toBe('00:01:00');

    // Pause tea at 40s remaining; advance 30s -> sleep timer finishes & stops media while tea stays paused.
    wallNow += 20_000;
    session.toggleTimerPause(tea.id);
    expect(
      session.timerRemainingMs(session.state.state().timers.find((t) => t.id === tea.id)!),
    ).toBe(40_000);

    wallNow += 15_000;
    session.tick();
    expect(onStopMedia).toHaveBeenCalledTimes(1);
    expect(session.state.state().timers.some((t) => t.id === media.id)).toBe(false);
    expect(session.state.state().timers.some((t) => t.id === tea.id)).toBe(true);

    // Resume tea and let it complete -> dispatches Repeat/Stop notification.
    session.toggleTimerPause(tea.id);
    wallNow += 41_000;
    session.tick();
    expect(notes.some((n) => n.title === 'Tea')).toBe(true);
    const teaNote = notes.find((n) => n.title === 'Tea')!;
    expect(session.handleNotificationAction(teaNote.id, 'repeat')).toBe(true);
    expect(session.state.state().timers).toHaveLength(1);
    session.dispose();
  });

  it('renders all four Clock tabs, 3D wheel modals, menus, and small/medium/large widgets cleanly', () => {
    const session = openClock(createMemoryStore());
    expect(clockMenus(session).map((m) => m.label)).toEqual(['File', 'View', 'Controls']);

    for (const tab of ['world', 'alarms', 'stopwatch', 'timers'] as const) {
      session.setTab(tab);
      const html = renderToStaticMarkup(
        <KgxUiProvider design={mizu} mode="dark">
          <ClockApp window={{ width: 860, height: 620 }} session={session} />
        </KgxUiProvider>,
      );
      expect(html).toContain('World Clock');
      expect(html).toContain('Alarms');
      expect(html).toContain('Stopwatch');
      expect(html).toContain('Timers');
    }

    // Alarm modal renders native 3D wheel pickers.
    session.setTab('alarms');
    session.setModal({ kind: 'edit-alarm', alarmId: null });
    const modalHtml = renderToStaticMarkup(
      <KgxUiProvider design={mizu} mode="light">
        <ClockApp window={{ width: 860, height: 620 }} session={session} />
      </KgxUiProvider>,
    );
    expect(modalHtml).toContain('Add Alarm');
    expect(modalHtml).toContain('Snooze (9 min)');

    // Three-category Sound Picker renders Melodies, Studio synths, and dry Classic alarms cleanly.
    expect(MELODY_SOUNDS).toHaveLength(11);
    expect(CHIME_SOUNDS).toHaveLength(8);
    expect(CLASSIC_SOUNDS).toHaveLength(6);
    expect(MELODY_SOUNDS.every((s) => s.asset.endsWith('.m4a'))).toBe(true);
    session.sounds.togglePreview('sunrise');
    expect(session.sounds.playingSound()).toBe('sunrise');
    session.sounds.togglePreview('sunrise');
    expect(session.sounds.playingSound()).toBeNull();
    session.sounds.preview('digital-beep');
    expect(session.sounds.playingSound()).toBe('digital-beep');
    session.sounds.stop();

    const pickerHtml = renderToStaticMarkup(
      <KgxUiProvider design={mizu} mode="dark">
        <SoundPickerPanel
          value="sunrise"
          sounds={session.sounds}
          allowStopPlaying
          onSelect={() => undefined}
        />
      </KgxUiProvider>,
    );
    expect(pickerHtml).toContain('Melodies (11)');
    expect(pickerHtml).toContain('Studio (8)');
    expect(pickerHtml).toContain('Classic (6)');
    expect(pickerHtml).toContain('Sunrise');
    expect(pickerHtml).toContain('Trailer Riff Hits Harder');
    expect(pickerHtml).toContain('Stop Playing');

    // Widget provider supports small, medium, and large families cleanly.
    const provider = createClockWidgetProvider(session);
    expect(provider.manifest.supportedFamilies).toEqual(['small', 'medium', 'large']);
    const largeHtml = renderToStaticMarkup(
      <KgxUiProvider design={mizu} mode="dark">
        {provider.render({
          instanceId: 'w-large',
          widgetId: provider.manifest.id,
          family: 'large',
          surface: 'desktop',
          renderingMode: 'fullColor',
          tintColor: '#0a84ff',
          dark: true,
          config: { timezone: 'local', face: 'classic', showSeconds: true, showDigital: true },
          data: { generatedAt: Date.now() },
          now: Date.now(),
          openDeepLink: () => undefined,
          runIntent: async () => ({ ok: true }),
        })}
      </KgxUiProvider>,
    );
    expect(largeHtml).toContain('World Clock solar day and night map');
    session.dispose();
  });

  it('plays short previews from the speaker button and full tracks inside the ringtone list', async () => {
    const stops: number[] = [];
    const origAudioCtx = (globalThis as { AudioContext?: unknown }).AudioContext;
    const origFetch = globalThis.fetch;

    class FakeAudioContext {
      state = 'running';
      currentTime = 0;
      destination = {};
      resume = vi.fn(async () => undefined);
      close = vi.fn(async () => undefined);
      decodeAudioData = vi.fn(async () => ({ duration: 22.0 }) as AudioBuffer);
      createGain = () => ({
        gain: {
          value: 1,
          setValueAtTime: vi.fn(),
          linearRampToValueAtTime: vi.fn(),
          cancelScheduledValues: vi.fn(),
        },
        connect: vi.fn(),
      });
      createBufferSource = () => ({
        buffer: null,
        connect: vi.fn(),
        start: vi.fn(),
        stop: vi.fn((when: number) => stops.push(when)),
      });
    }

    (globalThis as { AudioContext?: unknown }).AudioContext = FakeAudioContext;
    globalThis.fetch = vi.fn(
      async () =>
        ({
          ok: true,
          arrayBuffer: async () => new ArrayBuffer(8),
        }) as Response,
    );
    Reflect.set(globalThis, 'IS_REACT_ACT_ENVIRONMENT', true);

    try {
      const player = new ClockSoundPlayer('/sounds/alarms');

      // Default preview / speaker button caps melody playback at 6.8s (+0.02 start + 0.05 pad).
      player.togglePreview('faded-down');
      await new Promise((resolve) => setTimeout(resolve, 0));
      expect(stops[stops.length - 1]).toBeCloseTo(6.87, 2);

      // Full playback inside the list runs for the entire 22s buffer duration.
      player.preview('faded-down', { full: true });
      await new Promise((resolve) => setTimeout(resolve, 0));
      expect(stops[stops.length - 1]).toBeCloseTo(22.07, 2);
      player.stop();

      // Verify UI wiring: speaker button uses short preview, list row uses `{ full: true }`.
      const previewSpy = vi.spyOn(player, 'preview');
      const host = document.createElement('div');
      document.body.append(host);
      const root = createRoot(host);

      await act(async () => {
        root.render(
          <KgxUiProvider design={mizu} mode="dark">
            <SoundTriggerButton value="faded-down" sounds={player} onOpen={() => undefined} />
            <SoundPickerPanel value="faded-down" sounds={player} onSelect={() => undefined} />
          </KgxUiProvider>,
        );
      });

      const speakerBtn = [...host.querySelectorAll('button')].find(
        (b) => b.getAttribute('aria-label') === 'Preview Faded Down',
      );
      expect(speakerBtn).toBeDefined();
      await act(async () => {
        speakerBtn?.dispatchEvent(new MouseEvent('click', { bubbles: true }));
      });
      expect(previewSpy).toHaveBeenLastCalledWith('faded-down');

      await act(async () => {
        player.stop();
      });
      const rowBtn = [...host.querySelectorAll('[role="button"], button')].find(
        (b) => b.getAttribute('aria-label') === 'Select Faded Down',
      );
      expect(rowBtn).toBeDefined();
      await act(async () => {
        rowBtn?.dispatchEvent(new MouseEvent('click', { bubbles: true }));
      });
      expect(previewSpy).toHaveBeenLastCalledWith('faded-down', { full: true });

      await act(async () => {
        root.unmount();
      });
      host.remove();
      player.dispose();
    } finally {
      (globalThis as { AudioContext?: unknown }).AudioContext = origAudioCtx;
      globalThis.fetch = origFetch;
    }
  });
});
