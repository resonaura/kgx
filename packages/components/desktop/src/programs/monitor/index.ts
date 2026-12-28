/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

export { MonitorApp } from './app.js';
export { monitor as monitorIcon } from './icon.js';
export { monitorMenus } from './menus.js';
export { BrowserMonitor, type BrowserMonitorOptions, type RunningApp } from './page/backend.js';
export { pageMeter } from './page/meter.js';
export type {
  CpuTimes,
  EndResult,
  GpuStat,
  MemoryStat,
  OpenThings,
  PageStat,
  PowerStat,
  ProcessStat,
  ProcessState,
  Reading,
  SocketStat,
  SystemMonitorBackend,
  Traffic,
} from './model/types.js';
export { MonitorSession, openMonitor, type MonitorHost, type MonitorPart } from './session.js';
export { LiveIcon } from './view/live.js';
export { MonitorPartWindow, partSize, samePart } from './view/parts.js';
