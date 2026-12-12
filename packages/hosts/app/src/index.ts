/* SPDX-License-Identifier: Apache-2.0. */
// Browser-safe entry: no Node imports. Build plugins live in `@kgx/app/bun`, `/vite` and `/metro`;
// engine adapters in `@kgx/app/native`, `/electron`, `/web` and `/mobile`.
export {
  ENGINES,
  OPERATING_SYSTEMS,
  SUFFIXED_ENGINES,
  allPlatformSuffixes,
  isEngine,
  isOperatingSystem,
  operatingSystemOf,
  parseTarget,
  platformConditions,
  platformSuffixes,
  type Engine,
  type OperatingSystem,
  type Target,
} from './target.js';
export {
  configurePlatform,
  currentPlatform,
  detectPlatform,
  has,
  platform,
  registerCapabilities,
  resetPlatform,
  type PlatformInfo,
} from './platform.js';
export {
  SERVICE_NAMES,
  UnsupportedError,
  type AppHost,
  type AppNotification,
  type AppearanceService,
  type ClipboardService,
  type ColorScheme,
  type DialogService,
  type EdgeInsets,
  type NotificationResponse,
  type NotificationService,
  type OpenDialogOptions,
  type SaveDialogOptions,
  type SecureStorageService,
  type ServiceName,
  type Support,
  type WindowService,
  type WindowState,
} from './port/services.js';
export {
  unavailableAppearance,
  unavailableClipboard,
  unavailableDialogs,
  unavailableNotifications,
  unavailableSecureStorage,
  unavailableInstance,
  unavailableLaunch,
  unavailableLifecycle,
  unavailableWindow,
} from './port/unavailable.js';
export {
  LaunchQueue,
  MAX_PENDING_LAUNCHES,
  QuitListeners,
  parseSecondLaunch,
  type InstanceService,
  type LaunchRequest,
  type LaunchService,
  type LifecycleService,
  type SecondLaunch,
} from './port/lifecycle.js';
export {
  fileDialogs,
  unavailableFileDialogs,
  type FileDialogService,
  type OpenFilesOptions,
  type PickedFile,
  type SavedFile,
} from './port/files.js';
