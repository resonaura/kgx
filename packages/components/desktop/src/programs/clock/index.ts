/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

export { ClockApp } from './app.js';
export {
  WORLD_CITIES,
  defaultWorldCities,
  detectLocalCity,
  detectLocalTimeZone,
  formatClockDigits,
  formatRelativeHours,
  formatUtcOffset,
  searchWorldCities,
  zoneTimeInfo,
  type ZoneTimeInfo,
} from './cities.js';
export { clockMenus } from './menus.js';
export {
  ClockSession,
  formatAlarmSchedule,
  formatStopwatchMs,
  formatTimerDurationCompact,
  formatTimerRemaining,
  openClock,
} from './session.js';
export {
  ALARM_SOUNDS,
  CHIME_SOUNDS,
  CLASSIC_SOUNDS,
  CLOCK_SOUNDS,
  ClockSoundPlayer,
  isMelodySound,
  MELODY_SOUNDS,
  soundLabelOf,
  soundOptionOf,
} from './sounds.js';
export { SoundPickerPanel, SoundPickerSheet, SoundTriggerButton } from './sound-picker.js';
export type {
  ActiveTimer,
  ClockAlarm,
  ClockChimeSoundId,
  ClockClassicSoundId,
  ClockHost,
  ClockMelodySoundId,
  ClockModalState,
  ClockNotificationSpec,
  ClockPersistedState,
  ClockSoundCategory,
  ClockSoundId,
  ClockSoundOption,
  ClockState,
  ClockTab,
  ClockViewState,
  RecentTimer,
  RingingAlert,
  StopwatchDisplayMode,
  StopwatchLap,
  StopwatchState,
  WorldCityCatalogEntry,
  WorldCityEntry,
} from './types.js';
export { WorldDayNightMap, type WorldDayNightMapProps } from './world-map.js';
export {
  CONTINENT_POLYGONS,
  WORLD_MAP_ASPECT,
  computeSubsolarPoint,
  fitWorldMapViewport,
  projectLonLat,
  solarNightOpacity,
  terminatorLatAtLon,
  type LonLat,
  type MapViewport,
  type SubsolarPoint,
} from './world-map-data.js';
