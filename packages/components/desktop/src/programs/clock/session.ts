/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { TIME_LOCALE, type TimeLocale } from '../../locale/state.js';
import type { StorePort } from '../../core/ports.js';
import { createValue, type Value } from '../../core/value.js';
import { defaultWorldCities, detectLocalCity, WORLD_CITIES } from './cities.js';
import { ClockSoundPlayer } from './sounds.js';
import {
  buildAlarmNotification,
  buildTimerNotification,
  evaluateClockTick,
  formatAlarmSchedule,
  formatStopwatchMs,
  formatTimerDurationCompact,
  formatTimerRemaining,
  initialClockState,
  nextClockSchedulerDelayMs,
  parsePersistedClock,
  upsertRecentTimer,
} from './storage.js';
import type {
  ActiveTimer,
  ClockAlarm,
  ClockHost,
  ClockModalState,
  ClockPersistedState,
  ClockSoundId,
  ClockState,
  ClockTab,
  ClockViewState,
  RecentTimer,
  RingingAlert,
  StopwatchDisplayMode,
  StopwatchLap,
  WorldCityCatalogEntry,
} from './types.js';

export { formatAlarmSchedule, formatStopwatchMs, formatTimerDurationCompact, formatTimerRemaining };

const SNOOZE_MS = 9 * 60_000;

/**
 * Complete Clock application state, persistence, monotonic stopwatch engine,
 * multi-timer scheduler, background alarm watcher, and notification/audio coordinator.
 */
export class ClockSession {
  private system?: TimeLocale;
  readonly syncTimeLocale = (system: TimeLocale): void => void (this.system = system);
  readonly state: Value<ClockState>;
  readonly view: Value<ClockViewState>;
  readonly sounds: ClockSoundPlayer;
  private readonly store: StorePort;
  private readonly host: ClockHost;
  private readonly now: () => number;
  private readonly perfNow: () => number;
  private scheduler: ReturnType<typeof setTimeout> | null = null;
  private started = false;
  private seq = 0;

  constructor(store: StorePort, host: ClockHost = {}) {
    this.store = store;
    this.host = host;
    this.sounds = new ClockSoundPlayer(host.soundBaseUrl, host.loadSoundAsset);
    this.now = host.now ?? Date.now;
    this.perfNow = host.perfNow ?? (() => performance.now());

    const saved = parsePersistedClock(store.load());
    const seedDefaults = host.seedDefaults !== false;
    const fallbackCities = seedDefaults ? defaultWorldCities() : [detectLocalCity()];
    this.state = createValue<ClockState>(initialClockState(saved, fallbackCities, seedDefaults));
    this.view = createValue<ClockViewState>({
      tab: 'world',
      modal: null,
      timerDraftFocusToken: 0,
    });
  }

  private nextId(prefix: string): string {
    this.seq += 1;
    return `${prefix}-${this.now().toString(36)}-${this.seq}`;
  }

  save(): void {
    const s = this.state.state();
    const persisted: ClockPersistedState = {
      version: 1,
      cities: s.cities,
      alarms: s.alarms,
      timers: s.timers,
      recentTimers: s.recentTimers,
      stopwatchDisplayMode: s.stopwatch.displayMode,
      use24Hour: s.use24Hour,
    };
    this.store.save(JSON.stringify(persisted));
  }

  private commit(change: (prev: ClockState) => ClockState, persist = true): void {
    this.state.set(change);
    if (persist) this.save();
    if (this.started) this.syncScheduler();
  }

  // ---- Navigation & Preferences ----

  setTab(tab: ClockTab): void {
    this.view.set((prev) => ({ ...prev, tab, modal: null }));
  }

  setModal(modal: ClockModalState): void {
    this.view.set((prev) => ({ ...prev, modal }));
  }

  setUse24Hour(use24Hour: boolean): void {
    this.commit((prev) => ({ ...prev, use24Hour }));
  }

  /** Context-aware `+` / `Cmd+N` action for the active tab. */
  triggerPrimaryAdd(): void {
    const { tab } = this.view.state();
    if (tab === 'world') this.setModal({ kind: 'add-city' });
    else if (tab === 'alarms') this.setModal({ kind: 'edit-alarm', alarmId: null });
    else if (tab === 'timers') {
      this.view.set((prev) => ({
        ...prev,
        modal: null,
        timerDraftFocusToken: prev.timerDraftFocusToken + 1,
      }));
    }
  }

  // ---- World Clock ----

  addCity(city: WorldCityCatalogEntry): void {
    if (this.state.state().cities.some((c) => c.id === city.id)) {
      this.setModal(null);
      return;
    }
    this.commit((prev) => ({ ...prev, cities: [...prev.cities, city] }));
    this.setModal(null);
    this.host.onCitiesChange?.();
  }

  addCityById(id: string): void {
    const found = WORLD_CITIES.find((c) => c.id === id);
    if (found) this.addCity(found);
  }

  removeCity(id: string): void {
    this.commit((prev) => ({ ...prev, cities: prev.cities.filter((c) => c.id !== id) }));
    this.host.onCitiesChange?.();
  }

  moveCity(fromIndex: number, toIndex: number): void {
    const list = this.state.state().cities;
    if (
      fromIndex === toIndex ||
      fromIndex < 0 ||
      toIndex < 0 ||
      fromIndex >= list.length ||
      toIndex >= list.length
    ) {
      return;
    }
    const next = [...list];
    const [moved] = next.splice(fromIndex, 1);
    if (!moved) return;
    next.splice(toIndex, 0, moved);
    this.commit((prev) => ({ ...prev, cities: next }));
    this.host.onCitiesChange?.();
  }

  // ---- Alarms ----

  saveAlarm(
    draft: Omit<ClockAlarm, 'id' | 'enabled' | 'snoozedUntil' | 'lastFiredKey'>,
    existingId: string | null,
  ): ClockAlarm {
    let saved: ClockAlarm;
    if (existingId) {
      const existing = this.state.state().alarms.find((a) => a.id === existingId);
      saved = {
        ...(existing ?? { id: existingId, enabled: true }),
        ...draft,
        id: existingId,
        enabled: true,
        snoozedUntil: undefined,
      };
      this.commit((prev) => ({
        ...prev,
        alarms: prev.alarms.map((a) => (a.id === existingId ? saved : a)),
      }));
    } else {
      saved = { ...draft, id: this.nextId('alarm'), enabled: true };
      this.commit((prev) => ({ ...prev, alarms: [...prev.alarms, saved] }));
    }
    this.setModal(null);
    return saved;
  }

  toggleAlarm(id: string, enabled?: boolean): void {
    this.commit((prev) => ({
      ...prev,
      alarms: prev.alarms.map((a) => {
        if (a.id !== id) return a;
        const nextEnabled = enabled ?? !a.enabled;
        return { ...a, enabled: nextEnabled, ...(nextEnabled ? {} : { snoozedUntil: undefined }) };
      }),
    }));
  }

  deleteAlarm(id: string): void {
    this.commit((prev) => ({ ...prev, alarms: prev.alarms.filter((a) => a.id !== id) }));
    const active = this.state.state().ringing.find((r) => r.kind === 'alarm' && r.sourceId === id);
    if (active) this.stopAlert(active.id);
  }

  // ---- High-Precision Monotonic Stopwatch ----

  stopwatchElapsedMs(): number {
    const sw = this.state.state().stopwatch;
    if (!sw.running || sw.startedPerfMs === null) return sw.accumulatedMs;
    return sw.accumulatedMs + Math.max(0, this.perfNow() - sw.startedPerfMs);
  }

  stopwatchCurrentLapMs(): number {
    return Math.max(0, this.stopwatchElapsedMs() - this.state.state().stopwatch.currentLapOriginMs);
  }

  toggleStopwatch(): void {
    const sw = this.state.state().stopwatch;
    if (sw.running) {
      const elapsed = this.stopwatchElapsedMs();
      this.commit(
        (prev) => ({
          ...prev,
          stopwatch: {
            ...prev.stopwatch,
            running: false,
            accumulatedMs: elapsed,
            startedPerfMs: null,
          },
        }),
        false,
      );
    } else {
      const anchor = this.perfNow();
      this.commit(
        (prev) => ({
          ...prev,
          stopwatch: { ...prev.stopwatch, running: true, startedPerfMs: anchor },
        }),
        false,
      );
    }
  }

  recordLap(): void {
    const sw = this.state.state().stopwatch;
    if (!sw.running) return;
    const totalMs = this.stopwatchElapsedMs();
    const lap: StopwatchLap = {
      number: sw.laps.length + 1,
      splitMs: Math.max(0, totalMs - sw.currentLapOriginMs),
      totalMs,
    };
    this.commit(
      (prev) => ({
        ...prev,
        stopwatch: {
          ...prev.stopwatch,
          currentLapOriginMs: totalMs,
          laps: [lap, ...prev.stopwatch.laps],
        },
      }),
      false,
    );
  }

  resetStopwatch(): void {
    if (this.state.state().stopwatch.running) return;
    this.commit(
      (prev) => ({
        ...prev,
        stopwatch: {
          ...prev.stopwatch,
          accumulatedMs: 0,
          startedPerfMs: null,
          currentLapOriginMs: 0,
          laps: [],
        },
      }),
      false,
    );
  }

  setStopwatchMode(displayMode: StopwatchDisplayMode): void {
    this.commit((prev) => ({ ...prev, stopwatch: { ...prev.stopwatch, displayMode } }));
  }

  // ---- Concurrent Timers ----

  timerRemainingMs(timer: ActiveTimer): number {
    if (!timer.running || timer.endsAt === null) return Math.max(0, timer.remainingMs);
    return Math.max(0, timer.endsAt - this.now());
  }

  startTimer(durationMs: number, label = '', sound: ClockSoundId = 'sunrise'): ActiveTimer | null {
    const safeMs = Math.max(1_000, Math.round(durationMs));
    const now = this.now();
    const trimmed = label.trim();
    const timer: ActiveTimer = {
      id: this.nextId('timer'),
      label: trimmed,
      durationMs: safeMs,
      remainingMs: safeMs,
      endsAt: now + safeMs,
      running: true,
      sound,
      createdAt: now,
    };
    const recentEntry: RecentTimer = {
      id: this.nextId('recent'),
      label: trimmed,
      durationMs: safeMs,
      sound,
    };
    this.commit((prev) => ({
      ...prev,
      timers: [timer, ...prev.timers],
      recentTimers: upsertRecentTimer(prev.recentTimers, recentEntry),
    }));
    return timer;
  }

  toggleTimerPause(id: string): void {
    const now = this.now();
    this.commit((prev) => ({
      ...prev,
      timers: prev.timers.map((t) => {
        if (t.id !== id) return t;
        if (t.running) {
          return {
            ...t,
            running: false,
            remainingMs: Math.max(0, (t.endsAt ?? now) - now),
            endsAt: null,
          };
        }
        const rem = Math.max(1_000, t.remainingMs);
        return { ...t, running: true, remainingMs: rem, endsAt: now + rem };
      }),
    }));
  }

  cancelTimer(id: string): void {
    this.commit((prev) => ({ ...prev, timers: prev.timers.filter((t) => t.id !== id) }));
  }

  deleteRecentTimer(id: string): void {
    this.commit((prev) => ({
      ...prev,
      recentTimers: prev.recentTimers.filter((r) => r.id !== id),
    }));
  }

  // ---- Background Scheduler & Alert Lifecycle ----

  /** Evaluates due alarms and expired timers at the current timestamp. */
  tick(): void {
    const s = this.state.state();
    const res = evaluateClockTick(s.alarms, s.timers, this.now(), this.system);
    if (!res.changed) return;
    this.commit((prev) => ({ ...prev, alarms: res.alarms, timers: res.timers }));
    for (const alarm of res.firedAlarms) this.fireAlarm(alarm);
    for (const timer of res.finishedTimers) this.fireTimer(timer);
  }

  private fireAlarm(alarm: ClockAlarm): void {
    const spec = buildAlarmNotification(
      alarm,
      this.system ?? { ...TIME_LOCALE, is24HourTime: this.state.state().use24Hour },
    );
    const notificationId = this.host.notify?.(spec);
    this.pushRingingAlert({
      id: this.nextId('ring'),
      kind: 'alarm',
      sourceId: alarm.id,
      title: spec.title,
      body: spec.body,
      sound: alarm.sound,
      ...(notificationId ? { notificationId } : {}),
      snoozeAllowed: alarm.snooze,
    });
  }

  private fireTimer(timer: ActiveTimer): void {
    const spec = buildTimerNotification(timer, this.system ?? TIME_LOCALE);
    if (timer.sound === 'stop-playing') {
      this.host.onStopMedia?.();
      this.host.notify?.(spec);
      return;
    }
    const notificationId = this.host.notify?.(spec);
    this.pushRingingAlert({
      id: this.nextId('ring'),
      kind: 'timer',
      sourceId: timer.id,
      title: spec.title,
      body: spec.body,
      sound: timer.sound,
      ...(notificationId ? { notificationId } : {}),
      repeatDurationMs: timer.durationMs,
      repeatLabel: timer.label,
    });
  }

  private pushRingingAlert(alert: RingingAlert): void {
    this.commit((prev) => ({ ...prev, ringing: [alert, ...prev.ringing] }), false);
    this.sounds.startLoop(alert.sound);
  }

  stopAlert(alertId: string): void {
    const remaining = this.state.state().ringing.filter((r) => r.id !== alertId);
    this.commit((prev) => ({ ...prev, ringing: remaining }), false);
    if (remaining.length === 0) this.sounds.stop();
    else this.sounds.startLoop(remaining[0]!.sound);
  }

  snoozeAlert(alertId: string): void {
    const alert = this.state.state().ringing.find((r) => r.id === alertId);
    if (!alert || alert.kind !== 'alarm') return;
    const until = this.now() + SNOOZE_MS;
    this.commit((prev) => ({
      ...prev,
      alarms: prev.alarms.map((a) =>
        a.id === alert.sourceId ? { ...a, enabled: true, snoozedUntil: until } : a,
      ),
    }));
    this.stopAlert(alertId);
  }

  repeatTimerAlert(alertId: string): void {
    const alert = this.state.state().ringing.find((r) => r.id === alertId);
    if (!alert || alert.kind !== 'timer') return;
    this.stopAlert(alertId);
    if (alert.repeatDurationMs) {
      this.startTimer(alert.repeatDurationMs, alert.repeatLabel ?? '', alert.sound);
    }
  }

  /** Routes interactive system notification action clicks (`snooze`, `repeat`, `stop`). */
  handleNotificationAction(notificationId: string, actionId: string): boolean {
    const alert = this.state.state().ringing.find((r) => r.notificationId === notificationId);
    if (!alert) return false;
    if (actionId === 'snooze' && alert.kind === 'alarm') return (this.snoozeAlert(alert.id), true);
    if (actionId === 'repeat' && alert.kind === 'timer')
      return (this.repeatTimerAlert(alert.id), true);
    if (actionId === 'stop') return (this.stopAlert(alert.id), true);
    return false;
  }

  private syncScheduler(): void {
    if (this.scheduler !== null) clearTimeout(this.scheduler);
    this.scheduler = null;
    if (!this.started) return;
    const s = this.state.state();
    const delayMs = nextClockSchedulerDelayMs(s.alarms, s.timers, this.now());
    if (delayMs === null) return;
    this.scheduler = setTimeout(() => {
      this.scheduler = null;
      if (!this.started) return;
      this.tick();
      this.syncScheduler();
    }, delayMs);
  }

  /** Starts the demand-driven alarm & timer daemon (zero idle wakeups when nothing is armed). */
  start(): () => void {
    if (this.started) return () => this.stop();
    this.started = true;
    this.tick();
    this.syncScheduler();
    return () => this.stop();
  }
  stop(): void {
    this.started = false;
    if (this.scheduler !== null) clearTimeout(this.scheduler);
    this.scheduler = null;
    this.sounds.stop();
  }
  dispose(): void {
    this.stop();
    this.sounds.dispose();
  }
}
export const openClock = (store: StorePort, host: ClockHost = {}): ClockSession =>
  new ClockSession(store, host);
