/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

export { MockDesktop, type MockDesktopProps, type MockParts } from './desktop.js';
export {
  createHotProgramRegistry,
  type HotProgramRegistry,
  type HotProgramRenderer,
  type NativeStandHooks,
} from './guarded.js';
export {
  createBrowserHostImporter,
  createVfsCalendarHost,
  createVfsEditorHost,
  createVfsFontPicker,
  createVfsMediaIO,
  createVfsNotesHost,
  createVfsWallpaperHost,
  type VfsBytes,
} from './dialogs.js';
export {
  createMemoryStore,
  createMockSystem,
  type MockOptions,
  type MockSystem,
} from './system.js';
export {
  chooseMediaFiles,
  createPageEditorHost,
  createPageHost,
  createPageStore,
  createPageWallpaperHost,
  decodeWallpaperBytes,
  saveMediaBytes,
} from './page.js';
export { createMockFiles, createMockMediaBridge } from './disk.js';
export { createPageFontsHost, type PageFontsOptions } from './fonts.js';
export { createPrograms, type ProgramFiles } from './programs.js';
export type { SettingsPage } from '../programs/settings.js';
export { bindKeyboard, PAGE_KEYS } from './keyboard.js';
export {
  CAPTURED_KEY_CODES,
  installBrowserCapture,
  shouldBlockBrowserKey,
  type BrowserCaptureHandle,
  type BrowserCaptureOptions,
} from './capture.js';
export { createPageTerminal, type ShellDisk } from './shell/index.js';
export { WebPlatformLockAdapter } from '../lock/web.js';
export { webPeople } from '../settings/account/people.js';
export { BiometricsSettings } from '../lock/biometrics.js';
export { createPageDisplays, type PageDisplays } from './displays.js';
