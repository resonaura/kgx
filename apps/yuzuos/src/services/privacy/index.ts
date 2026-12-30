/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

export {
  defaultUserTccDbPath,
  openTccDatabase,
  SYSTEM_TCC_DB_PATH,
  type TccDatabase,
  type TccDatabaseOptions,
} from './tcc-db.js';
export {
  createWirePlumberAccessController,
  defaultWirePlumberPolicyPath,
  renderWirePlumberTccPolicy,
  type PipeWireRunner,
  type WirePlumberAccessController,
  type WirePlumberAccessOptions,
} from './wireplumber.js';
export {
  openTccDaemon,
  TCC_BUS_NAME,
  TCC_INTERFACE,
  TCC_OBJECT_PATH,
  type TccDaemon,
  type TccDaemonOptions,
} from './tccd.js';
export {
  inferClientType,
  openPrivacyPortal,
  permissionStoreToTccService,
  PRIVACY_PORTAL_NAME,
  tccServiceToPermissionStore,
  type PrivacyPortalOptions,
  type ScreenCastSessionRecord,
} from './portal.js';
export {
  createPwMonRelevanceFilter,
  openLinuxMediaPrivacyMonitor,
  parsePipeWireCaptureSessions,
  scanProcV4l2Openers,
  scanProcV4l2OpenersAsync,
  type LinuxMediaPrivacyMonitor,
  type MediaMonitorDeps,
  type V4l2ProcessHit,
} from './monitor.js';
export {
  openLinuxPrivacyStack,
  type LinuxPrivacyStack,
  type LinuxPrivacyStackOptions,
} from './runtime.js';
