/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

export { createBrowserCalendarSyncHost } from './browser.js';
export {
  deleteCalDavEvent,
  discoverCalDav,
  pullCalDavCalendar,
  pushCalDavEvent,
  wireUidOf,
  type CalDavAuth,
} from './caldav.js';
export { CalendarSyncManager, defaultProviderLabel } from './engine.js';
export { fetchIcsFeed, normalizeFeedUrl, type FeedSyncResult } from './ics-feed.js';
export {
  CALDAV_PRESETS,
  REFRESH_INTERVALS,
  type AccountSyncStatus,
  type CalDavPreset,
  type CalDavPresetId,
  type CalendarAccount,
  type CalendarAuthMode,
  type CalendarHttpRequest,
  type CalendarHttpResponse,
  type CalendarProviderKind,
  type CalendarSecretsPort,
  type CalendarSyncHost,
  type CalendarSyncMode,
  type CalendarSyncState,
  type LocalFolderFile,
  type NewAccountDraft,
  type RemoteCalendarRef,
} from './types.js';
export {
  decodeXmlText,
  extractNestedHref,
  mapServerHexToHue,
  parseCalendarCollections,
  parseEventResources,
  resolveDavUrl,
  type DavCollectionInfo,
  type DavEventResource,
} from './xml.js';
