/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

export type ClockTab = 'world' | 'alarms' | 'stopwatch' | 'timers';

export type StopwatchDisplayMode = 'digital' | 'analog';

export type ClockSoundCategory = 'melody' | 'chime' | 'classic' | 'action';

export type ClockMelodySoundId =
  | 'sunrise'
  | 'komorebi'
  | 'faded-down'
  | 'wind'
  | 'party'
  | '808'
  | 'trailer-riff'
  | 'trailer-riff-harder'
  | 'over-the-rain'
  | 'time'
  | 'busy-morning';

export type ClockChimeSoundId =
  'citrus' | 'siren' | 'lantern' | 'furin' | 'spark' | 'stardust' | 'dewdrop' | 'velvet';

export type ClockClassicSoundId =
  'classic-bell' | 'digital-beep' | 'quartz' | 'retro-watch' | 'buzzer' | 'desk-tone';

export type ClockSoundId =
  ClockMelodySoundId | ClockChimeSoundId | ClockClassicSoundId | 'stop-playing';

export interface ClockSoundOption {
  readonly id: ClockSoundId;
  readonly label: string;
  readonly category: ClockSoundCategory;
  readonly subtitle: string;
  /** Filename under `soundBaseUrl` for M4A melody tracks. */
  readonly asset?: string;
  /** Mastered duration in seconds (for melody display & smooth loop scheduling). */
  readonly durationSec?: number;
  readonly timerOnly?: boolean;
}

export interface WorldCityCatalogEntry {
  readonly id: string;
  readonly name: string;
  readonly country: string;
  readonly code: string;
  readonly timezone: string;
  readonly latitude: number;
  readonly longitude: number;
}

export interface WorldCityEntry extends WorldCityCatalogEntry {
  readonly isLocal?: boolean;
}

export interface ClockAlarm {
  readonly id: string;
  /** Hour in 0..23. */
  readonly hour: number;
  /** Minute in 0..59. */
  readonly minute: number;
  readonly label: string;
  /** Days of week (0 = Sunday .. 6 = Saturday). Empty means one-time alarm. */
  readonly repeatDays: readonly number[];
  readonly sound: Exclude<ClockSoundId, 'stop-playing'>;
  readonly snooze: boolean;
  readonly enabled: boolean;
  /** Epoch ms until which a snoozed alarm should ring again. */
  readonly snoozedUntil?: number;
  /** Minute bucket (`YYYY-MM-DD HH:MM`) last fired, preventing double-fire in the same minute. */
  readonly lastFiredKey?: string;
}

export interface StopwatchLap {
  readonly number: number;
  readonly splitMs: number;
  readonly totalMs: number;
}

export interface StopwatchState {
  readonly running: boolean;
  /** Accumulated elapsed ms prior to the current active run segment. */
  readonly accumulatedMs: number;
  /** Monotonic `performance.now()` anchor when `running === true`. */
  readonly startedPerfMs: number | null;
  /** Total elapsed ms at the start of the current lap. */
  readonly currentLapOriginMs: number;
  readonly laps: readonly StopwatchLap[];
  readonly displayMode: StopwatchDisplayMode;
}

export interface ActiveTimer {
  readonly id: string;
  readonly label: string;
  readonly durationMs: number;
  readonly remainingMs: number;
  /** Wall-clock epoch ms when this timer finishes (set while running). */
  readonly endsAt: number | null;
  readonly running: boolean;
  readonly sound: ClockSoundId;
  readonly createdAt: number;
}

export interface RecentTimer {
  readonly id: string;
  readonly label: string;
  readonly durationMs: number;
  readonly sound: ClockSoundId;
}

export interface RingingAlert {
  readonly id: string;
  readonly kind: 'alarm' | 'timer';
  readonly sourceId: string;
  readonly title: string;
  readonly body: string;
  readonly sound: ClockSoundId;
  readonly notificationId?: string;
  readonly snoozeAllowed?: boolean;
  readonly repeatDurationMs?: number;
  readonly repeatLabel?: string;
}

export interface ClockState {
  readonly cities: readonly WorldCityEntry[];
  readonly alarms: readonly ClockAlarm[];
  readonly stopwatch: StopwatchState;
  readonly timers: readonly ActiveTimer[];
  readonly recentTimers: readonly RecentTimer[];
  readonly ringing: readonly RingingAlert[];
  readonly use24Hour: boolean;
}

export type ClockModalState =
  | null
  | { readonly kind: 'add-city' }
  | { readonly kind: 'edit-alarm'; readonly alarmId: string | null };

export interface ClockViewState {
  readonly tab: ClockTab;
  readonly modal: ClockModalState;
  readonly timerDraftFocusToken: number;
}

export interface ClockPersistedState {
  readonly version: 1;
  readonly cities: readonly WorldCityEntry[];
  readonly alarms: readonly ClockAlarm[];
  readonly timers: readonly ActiveTimer[];
  readonly recentTimers: readonly RecentTimer[];
  readonly stopwatchDisplayMode: StopwatchDisplayMode;
  readonly use24Hour: boolean;
}

export interface ClockNotificationSpec {
  readonly title: string;
  readonly body: string;
  readonly actions: readonly { readonly id: string; readonly label: string }[];
}

export interface ClockHost {
  /** Dispatches a system notification and returns its notification ID (for action routing). */
  readonly notify?: (spec: ClockNotificationSpec) => string | undefined;
  /** Stops active media playback when a timer finishes with "Stop Playing". */
  readonly onStopMedia?: () => void;
  /** Called whenever World Clock cities change so desktop widgets refresh immediately. */
  readonly onCitiesChange?: () => void;
  /** Base URL path serving converted `.m4a` alarm melodies (defaults to `/sounds/alarms`). */
  readonly soundBaseUrl?: string;
  /** Optional native asset loader (e.g. local disk readFile when `fetch('file://...')` is unsupported). */
  readonly loadSoundAsset?: (asset: string) => Promise<ArrayBuffer | null>;
  /** Seed demo world cities, starter alarms, and recent timers when empty (true for browser demo). */
  readonly seedDefaults?: boolean;
  readonly now?: () => number;
  readonly perfNow?: () => number;
}
