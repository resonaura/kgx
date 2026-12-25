/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

export { connectShell, type ShellLink, type ShellLinkOptions } from './link/client.js';
export { openLink, type Link, type LinkOptions, type LinkPermission } from './link/server.js';
export { Hub, type HubOptions, type ProgramLook, type ShellServices } from './system/hub.js';
export type { TextStore } from './system/settings.js';
export * from './local/index.js';
