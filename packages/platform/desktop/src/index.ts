/*
 * KazumiGX
 * Licensed under the Apache License, Version 2.0; see LICENSE.
 * SPDX-License-Identifier: Apache-2.0.
 */

// OS services for desktop hosts (KazumiGX or Electron main): clipboard, dialogs, context menus,
// single-instance ownership, AppKit quit hooks, the OS keyring, and on Linux a D-Bus client with
// the application menu for global menu bars.

export * from './app-icon.js';
export * from './clipboard.js';
export { DBusConnection, type DBusCall, type DBusSignal, type SignalMatch } from './dbus/bus.js';
export { DBUSMENU, SystemMenu, type SystemMenuEntry } from './dbus/menu.js';
export { DBusError, type DBusInterface, type DBusMethod } from './dbus/objects.js';
export {
  APPMENU_REGISTRAR,
  MenuRegistration,
  openSystemMenuBar,
  processMenuWindowId,
  type SystemMenuBar,
  type SystemMenuBarOptions,
} from './dbus/registrar.js';
export { Variant } from './dbus/wire.js';
export * from './dialogs.js';
export * from './keyring.js';
export * from './macos-file-drag.js';
export * from './macos-tap.js';
export { openMacAccessibilitySettings } from './macos-trust.js';
export * from './menus.js';
export * from './owner.js';
export * from './pointer-capture.js';
export * from './portal.js';
export * from './quit.js';
export * from './types.js';
