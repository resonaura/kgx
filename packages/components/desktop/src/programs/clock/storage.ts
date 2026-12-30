/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { TIME_LOCALE, type TimeLocale } from '../../locale/state.js';
import { wallDate } from '../../locale/zones.js';
import { timeText } from '../../locale/time/hours.js';
import { ALARM_SOUNDS, CLOCK_SOUNDS } from './sounds.js';
import type {
  ActiveTimer,
  ClockAlarm,
  ClockNotificationSpec,
  ClockPersistedState,
  ClockSoundId,
  ClockState,
  RecentTimer,
  WorldCityEntry,
} from './types.js';
import { isMessage, say, type Message } from '../../locale/messages.js';

const VALID_SOUNDS = new Set<string>(CLOCK_SOUNDS.map((s) => s.id));
const VALID_ALARM_SOUNDS = new Set<string>(ALARM_SOUNDS.map((s) => s.id));

export const DEFAULT_ALARMS: readonly ClockAlarm[] = [
  {
    id: 'alarm-wake',
    hour: 7,
    minute: 0,
    label: 'Wake Up',
    repeatDays: [1, 2, 3, 4, 5],
    sound: 'sunrise',
    snooze: true,
    enabled: false,
  },
  {
    id: 'alarm-standup',
    hour: 10,
    minute: 0,
    label: 'Standup',
    repeatDays: [1, 2, 3, 4, 5],
    sound: 'komorebi',
    snooze: true,
    enabled: false,
  },
];

export const DEFAULT_RECENTS: readonly RecentTimer[] = [
  { id: 'recent-tea', label: 'Tea', durationMs: 4 * 60_000, sound: 'furin' },
  { id: 'recent-focus', label: 'Focus Sprint', durationMs: 25 * 60_000, sound: 'sunrise' },
  { id: 'recent-pasta', label: 'Pasta', durationMs: 10 * 60_000, sound: 'siren' },
];

export function detectDefault24Hour(): boolean {
  return TIME_LOCALE.is24HourTime;
}

export function initialClockState(
  saved: Partial<ClockPersistedState> | null,
  fallbackCities: readonly WorldCityEntry[],
  seedDefaults = true,
): ClockState {
  return {
    cities: saved?.cities ?? fallbackCities,
    alarms: saved?.alarms ?? (seedDefaults ? DEFAULT_ALARMS : []),
    stopwatch: {
      running: false,
      accumulatedMs: 0,
      startedPerfMs: null,
      currentLapOriginMs: 0,
      laps: [],
      displayMode: saved?.stopwatchDisplayMode ?? 'digital',
    },
    timers: saved?.timers ?? [],
    recentTimers: saved?.recentTimers ?? (seedDefaults ? DEFAULT_RECENTS : []),
    ringing: [],
    use24Hour: saved?.use24Hour ?? detectDefault24Hour(),
  };
}

export function nextClockSchedulerDelayMs(
  alarms: readonly ClockAlarm[],
  timers: readonly ActiveTimer[],
  nowMs: number,
): number | null {
  if (timers.some((t) => t.running)) return 1_000;
  let hasEnabled = false;
  for (const a of alarms) {
    if (!a.enabled) continue;
    if (a.snoozedUntil !== undefined) return 1_000;
    hasEnabled = true;
  }
  return hasEnabled ? Math.min(15_000, 60_000 - (nowMs % 60_000) + 25) : null;
}

export function minuteBucketOf(date: Date): string {
  const y = date.getFullYear();
  const mo = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  const h = String(date.getHours()).padStart(2, '0');
  const mi = String(date.getMinutes()).padStart(2, '0');
  return `${y}-${mo}-${d} ${h}:${mi}`;
}

export function formatAlarmSchedule(repeatDays: readonly number[]): string {
  const uniq = [...new Set(repeatDays.filter((d) => d >= 0 && d <= 6))].sort((a, b) => a - b);
  if (uniq.length === 0) return 'One-time';
  if (uniq.length === 7) return 'Every day';
  if (uniq.length === 5 && uniq.every((d, i) => d === i + 1)) return 'Weekdays';
  if (uniq.length === 2 && uniq[0] === 0 && uniq[1] === 6) return 'Weekends';
  const names = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'] as const;
  return uniq.map((d) => names[d]).join(', ');
}

export function formatStopwatchMs(ms: number): string {
  const clamped = Math.max(0, Math.floor(ms));
  const totalSec = Math.floor(clamped / 1_000);
  const hours = Math.floor(totalSec / 3_600);
  const minutes = Math.floor((totalSec % 3_600) / 60);
  const seconds = totalSec % 60;
  const centis = Math.floor((clamped % 1_000) / 10);
  const mm = String(minutes).padStart(2, '0');
  const ss = String(seconds).padStart(2, '0');
  const cc = String(centis).padStart(2, '0');
  return hours > 0 ? `${hours}:${mm}:${ss}.${cc}` : `${mm}:${ss}.${cc}`;
}

export function formatTimerRemaining(ms: number): string {
  const totalSec = Math.max(0, Math.ceil(ms / 1_000));
  const hours = Math.floor(totalSec / 3_600);
  const minutes = Math.floor((totalSec % 3_600) / 60);
  const seconds = totalSec % 60;
  return `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
}

export function formatTimerDurationCompact(ms: number): string {
  const totalSec = Math.max(1, Math.round(ms / 1_000));
  const h = Math.floor(totalSec / 3_600);
  const m = Math.floor((totalSec % 3_600) / 60);
  const s = totalSec % 60;
  const parts: string[] = [];
  if (h > 0) parts.push(`${h}h`);
  if (m > 0) parts.push(`${m}m`);
  if (s > 0 || parts.length === 0) parts.push(`${s}s`);
  return parts.join(' ');
}

function isRecord(value: unknown): value is Readonly<Record<string, unknown>> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** Validates and parses persisted Clock JSON state safely across versions. */
export function parsePersistedClock(raw: string | null): Partial<ClockPersistedState> | null {
  if (!raw) return null;
  try {
    const data: unknown = JSON.parse(raw);
    if (!isRecord(data)) return null;
    const cities: WorldCityEntry[] = [];
    if (Array.isArray(data.cities)) {
      for (const item of data.cities) {
        if (
          isRecord(item) &&
          typeof item.id === 'string' &&
          typeof item.name === 'string' &&
          typeof item.country === 'string' &&
          typeof item.code === 'string' &&
          typeof item.timezone === 'string' &&
          typeof item.latitude === 'number' &&
          typeof item.longitude === 'number'
        ) {
          cities.push({
            id: item.id,
            name: item.name,
            country: item.country,
            code: item.code,
            timezone: item.timezone,
            latitude: item.latitude,
            longitude: item.longitude,
            ...(item.isLocal === true ? { isLocal: true } : {}),
          });
        }
      }
    }
    const alarms: ClockAlarm[] = [];
    if (Array.isArray(data.alarms)) {
      for (const item of data.alarms) {
        if (
          isRecord(item) &&
          typeof item.id === 'string' &&
          typeof item.hour === 'number' &&
          typeof item.minute === 'number' &&
          typeof item.label === 'string' &&
          typeof item.enabled === 'boolean'
        ) {
          const sound =
            typeof item.sound === 'string' && VALID_ALARM_SOUNDS.has(item.sound)
              ? (item.sound as Exclude<ClockSoundId, 'stop-playing'>)
              : 'sunrise';
          const repeatDays = Array.isArray(item.repeatDays)
            ? item.repeatDays.filter((d): d is number => typeof d === 'number' && d >= 0 && d <= 6)
            : [];
          alarms.push({
            id: item.id,
            hour: Math.max(0, Math.min(23, Math.floor(item.hour))),
            minute: Math.max(0, Math.min(59, Math.floor(item.minute))),
            label: item.label,
            repeatDays,
            sound,
            snooze: item.snooze !== false,
            enabled: item.enabled,
            ...(typeof item.snoozedUntil === 'number' ? { snoozedUntil: item.snoozedUntil } : {}),
            ...(typeof item.lastFiredKey === 'string' ? { lastFiredKey: item.lastFiredKey } : {}),
          });
        }
      }
    }
    const timers: ActiveTimer[] = [];
    if (Array.isArray(data.timers)) {
      for (const item of data.timers) {
        if (
          isRecord(item) &&
          typeof item.id === 'string' &&
          typeof item.label === 'string' &&
          typeof item.durationMs === 'number' &&
          typeof item.remainingMs === 'number' &&
          typeof item.running === 'boolean'
        ) {
          const sound =
            typeof item.sound === 'string' && VALID_SOUNDS.has(item.sound)
              ? (item.sound as ClockSoundId)
              : 'sunrise';
          timers.push({
            id: item.id,
            label: item.label,
            durationMs: Math.max(1_000, item.durationMs),
            remainingMs: Math.max(0, item.remainingMs),
            endsAt: typeof item.endsAt === 'number' ? item.endsAt : null,
            running: item.running,
            sound,
            createdAt: typeof item.createdAt === 'number' ? item.createdAt : Date.now(),
          });
        }
      }
    }
    const recentTimers: RecentTimer[] = [];
    if (Array.isArray(data.recentTimers)) {
      for (const item of data.recentTimers) {
        if (
          isRecord(item) &&
          typeof item.id === 'string' &&
          typeof item.label === 'string' &&
          typeof item.durationMs === 'number'
        ) {
          const sound =
            typeof item.sound === 'string' && VALID_SOUNDS.has(item.sound)
              ? (item.sound as ClockSoundId)
              : 'sunrise';
          recentTimers.push({
            id: item.id,
            label: item.label,
            durationMs: Math.max(1_000, item.durationMs),
            sound,
          });
        }
      }
    }
    return {
      ...(cities.length > 0 ? { cities } : {}),
      ...(Array.isArray(data.alarms) ? { alarms } : {}),
      ...(Array.isArray(data.timers) ? { timers } : {}),
      ...(Array.isArray(data.recentTimers) ? { recentTimers } : {}),
      ...(data.stopwatchDisplayMode === 'analog' || data.stopwatchDisplayMode === 'digital'
        ? { stopwatchDisplayMode: data.stopwatchDisplayMode }
        : {}),
      ...(typeof data.use24Hour === 'boolean' ? { use24Hour: data.use24Hour } : {}),
    };
  } catch {
    return null;
  }
}

export interface ClockTickResult {
  readonly changed: boolean;
  readonly alarms: readonly ClockAlarm[];
  readonly timers: readonly ActiveTimer[];
  readonly firedAlarms: readonly ClockAlarm[];
  readonly finishedTimers: readonly ActiveTimer[];
}

/** Pure scheduler step evaluating due alarms and finished timers at `nowMs`. */
export function evaluateClockTick(
  alarms: readonly ClockAlarm[],
  timers: readonly ActiveTimer[],
  nowMs: number,
  system?: import('../../locale/state.js').TimeLocale,
): ClockTickResult {
  // Wall alarms follow the configured zone. Timers and snoozes measure elapsed time.
  const nowDate = system
    ? wallDate(
        new Date(nowMs + (system.autoTime ? 0 : system.manualDateTimeOffsetMs)),
        system.timeZone,
      )
    : new Date(nowMs);
  const bucket = system
    ? nowDate.toISOString().slice(0, 16).replace('T', ' ')
    : minuteBucketOf(nowDate);
  const dow = system ? nowDate.getUTCDay() : nowDate.getDay();
  const curH = system ? nowDate.getUTCHours() : nowDate.getHours();
  const curM = system ? nowDate.getUTCMinutes() : nowDate.getMinutes();

  let changed = false;
  const firedAlarms: ClockAlarm[] = [];
  const nextAlarms = alarms.map((alarm) => {
    if (!alarm.enabled) return alarm;
    if (alarm.snoozedUntil !== undefined && nowMs >= alarm.snoozedUntil) {
      changed = true;
      const updated: ClockAlarm = { ...alarm, snoozedUntil: undefined, lastFiredKey: bucket };
      firedAlarms.push(updated);
      return updated;
    }
    if (alarm.hour === curH && alarm.minute === curM && alarm.lastFiredKey !== bucket) {
      if (alarm.repeatDays.length === 0 || alarm.repeatDays.includes(dow)) {
        changed = true;
        const updated: ClockAlarm = {
          ...alarm,
          lastFiredKey: bucket,
          snoozedUntil: undefined,
          enabled: alarm.repeatDays.length > 0,
        };
        firedAlarms.push(updated);
        return updated;
      }
    }
    return alarm;
  });

  const finishedTimers: ActiveTimer[] = [];
  const nextTimers: ActiveTimer[] = [];
  for (const timer of timers) {
    if (timer.running && timer.endsAt !== null && timer.endsAt <= nowMs) {
      changed = true;
      finishedTimers.push(timer);
    } else {
      nextTimers.push(timer);
    }
  }
  return { changed, alarms: nextAlarms, timers: nextTimers, firedAlarms, finishedTimers };
}

/** Deduplicates a newly started timer into the top of the recents list (max 12). */
export function upsertRecentTimer(
  prev: readonly RecentTimer[],
  entry: RecentTimer,
): readonly RecentTimer[] {
  const trimmed = entry.label.toLowerCase();
  const deduped = prev.filter(
    (r) => !(r.durationMs === entry.durationMs && r.label.toLowerCase() === trimmed),
  );
  return [entry, ...deduped].slice(0, 12);
}

/** What the person wrote, or the name that the system gave, in their language. */
export function labelOf(label: string, otherwise: Message, system: TimeLocale): string {
  const text = label.trim();
  if (text !== '' && !isMessage(text)) return text;
  return say(system.preferredLanguages, isMessage(text) ? text : otherwise);
}

/** Builds notification payload for a fired alarm. */
export function buildAlarmNotification(
  alarm: ClockAlarm,
  system: TimeLocale,
): ClockNotificationSpec {
  const t = (key: Message): string => say(system.preferredLanguages, key);
  return {
    title: labelOf(alarm.label, 'Alarm', system),
    body: timeText(system, alarm.hour * 60 + alarm.minute),
    actions: alarm.snooze
      ? [
          { id: 'snooze', label: t('Snooze') },
          { id: 'stop', label: t('Stop') },
        ]
      : [{ id: 'stop', label: t('Stop') }],
  };
}

/** Builds notification payload for a completed timer. */
export function buildTimerNotification(
  timer: ActiveTimer,
  system: TimeLocale,
): ClockNotificationSpec {
  const t = (key: Message, values?: Readonly<Record<string, string>>): string =>
    say(system.preferredLanguages, key, values);
  const time = formatTimerDurationCompact(timer.durationMs);
  if (timer.sound === 'stop-playing') {
    return {
      title: labelOf(timer.label, 'Timer Done', system),
      body: t('{time} · Playback stopped', { time }),
      actions: [{ id: 'repeat', label: t('Repeat') }],
    };
  }
  return {
    title: labelOf(timer.label, 'Timer', system),
    body: t('{time} finished', { time }),
    actions: [
      { id: 'repeat', label: t('Repeat') },
      { id: 'stop', label: t('Stop') },
    ],
  };
}
