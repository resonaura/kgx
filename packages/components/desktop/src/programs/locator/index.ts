/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

export { LocatorApp } from './app.js';
export { locatorIcon } from './icon.js';
export { locatorMenus } from './menus.js';
export { LocatorSession, type LocatorState } from './session.js';
export {
  createMockDevices,
  createMockItems,
  createMockMe,
  createMockPeople,
  MOCK_HOME_COORD,
  MockLocatorProvider,
} from './mock-provider.js';
export { GoogleBridgeProvider, YuzuFinddProvider, type FinddRpcClient } from './providers.js';
export {
  NativeAppleLocatorProvider,
  type NativeAppleAuthRpc,
  type NativeAppleAuthStatus,
  type NativeApplePhone,
} from './native-apple.js';
export {
  createAdaptivePoller,
  LOCATOR_ACTIVE_POLL_MS,
  LOCATOR_BACKGROUND_POLL_MS,
  LOCATOR_MANUAL_COOLDOWN_MS,
  type AdaptivePollController,
} from './polling.js';
export { distanceKm, estimateDriveMins, formatDistance, formatFreshness } from './geo.js';
export { formatReverseAddress, geoCacheKey, ReverseGeocoder } from './map/geocode.js';
export { compactCached } from './additions.js';
export type {
  BatteryState,
  BeaconKeyConfig,
  DeviceForm,
  GeoCoord,
  ItemForm,
  LocationLabelPreset,
  LocatorDevice,
  LocatorEntity,
  LocatorItem,
  LocatorMeState,
  LocatorPerson,
  LocatorProvider,
  LocatorProviderKind,
  LocatorTab,
  LostModeConfig,
  MapStyle,
  ProviderDiagnostics,
  ProviderHealth,
  ProviderSnapshot,
  RoutePreview,
  SoundAlertPhase,
} from './types.js';
