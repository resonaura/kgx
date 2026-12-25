/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

export { MockDesktop, type MockDesktopProps, type MockParts } from './desktop.js';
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
  saveMediaBytes,
} from './page.js';
export { createMockFiles, createMockMediaBridge } from './disk.js';
export { createPrograms, type ProgramFiles } from './programs.js';
export type { SettingsPage } from '../programs/settings.js';
export { bindKeyboard, PAGE_KEYS } from './keyboard.js';
export { createPageTerminal, type ShellDisk } from './shell/index.js';
