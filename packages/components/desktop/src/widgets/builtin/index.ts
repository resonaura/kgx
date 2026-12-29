/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { CalendarSession } from '../../programs/calendar/session.js';
import type { ClockSession } from '../../programs/clock/session.js';
import type { MonitorSession } from '../../programs/monitor/session.js';
import type { NotesSession } from '../../programs/notes/session.js';
import type { WeatherSession } from '../../programs/weather/store.js';
import type { WidgetInstance, WidgetsPort } from '../core/store.js';
import { createCalendarWidgetProvider } from './calendar.js';
import { createClockWidgetProvider } from './clock.js';
import { createMonitorWidgetProvider } from './monitor.js';
import { createNotesWidgetProvider } from './notes.js';
import { createWeatherWidgetProvider } from './weather.js';

export { createCalendarWidgetProvider } from './calendar.js';
export { createClockWidgetProvider } from './clock.js';
export { createMonitorWidgetProvider } from './monitor.js';
export { createStocksWidgetProvider, STOCKS_WIDGET, type StocksSource } from './stocks.js';
export { createNotesWidgetProvider } from './notes.js';
export { toggleNoteChecklistInBackground } from './notes-data.js';
export { createWeatherWidgetProvider } from './weather.js';

/** Default starter widgets placed cleanly on a fresh YuzuOS desktop & Notification Center. */
export const DEFAULT_WIDGET_INSTANCES: readonly WidgetInstance[] = [
  {
    instanceId: 'starter-weather',
    widgetId: 'com.kazumigx.yuzuos.weather.forecast',
    surface: 'desktop',
    family: 'small',
    screenId: 'main',
    col: 0,
    row: 0,
    config: { locationId: 'auto' },
  },
  {
    instanceId: 'starter-clock',
    widgetId: 'com.kazumigx.yuzuos.clock.world',
    surface: 'desktop',
    family: 'small',
    screenId: 'main',
    col: 1,
    row: 0,
    config: { timezone: 'local', face: 'classic', showSeconds: true, showDigital: false },
  },
  {
    instanceId: 'starter-notes',
    widgetId: 'com.kazumigx.yuzuos.notes.checklist',
    surface: 'desktop',
    family: 'medium',
    screenId: 'main',
    col: 0,
    row: 1,
    config: { folder: 'all', showCompleted: true },
  },
  {
    instanceId: 'starter-nc-calendar',
    widgetId: 'com.kazumigx.yuzuos.calendar.upcoming',
    surface: 'notificationCenter',
    family: 'medium',
    order: 0,
    config: { calendarId: 'all', showAllDay: true },
  },
  {
    instanceId: 'starter-nc-clock',
    widgetId: 'com.kazumigx.yuzuos.clock.world',
    surface: 'notificationCenter',
    family: 'small',
    order: 1,
    config: { timezone: 'Asia/Tokyo', face: 'lunar', showSeconds: true, showDigital: false },
  },
  {
    instanceId: 'starter-nc-weather',
    widgetId: 'com.kazumigx.yuzuos.weather.forecast',
    surface: 'notificationCenter',
    family: 'small',
    order: 2,
    config: { locationId: 'auto' },
  },
];

/** Registers the reference built-in widgets onto a `WidgetsPort` instance. */
export function registerBuiltinWidgets(
  port: WidgetsPort,
  sessions: {
    readonly notes?: NotesSession;
    readonly weather?: WeatherSession;
    readonly calendar?: CalendarSession;
    readonly clock?: ClockSession;
    readonly monitor?: MonitorSession;
  } = {},
): () => void {
  const stops = [
    port.register(createClockWidgetProvider(sessions.clock)),
    port.register(createNotesWidgetProvider(sessions.notes)),
    port.register(createWeatherWidgetProvider(sessions.weather)),
    port.register(createCalendarWidgetProvider(sessions.calendar)),
    port.register(createMonitorWidgetProvider(sessions.monitor)),
  ];
  return () => {
    for (const stop of stops) stop();
  };
}
