/*
 * KazumiGX
 * Licensed under the Apache License, Version 2.0; see LICENSE.
 * SPDX-License-Identifier: Apache-2.0.
 */

// OS services for desktop hosts (KazumiGX or Electron main): clipboard, dialogs, context menus,
// single-instance ownership, AppKit quit hooks and the OS keyring.

export * from './clipboard.js';
export * from './dialogs.js';
export * from './keyring.js';
export * from './menus.js';
export * from './owner.js';
export * from './quit.js';
export * from './types.js';
