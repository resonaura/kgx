/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

/** The programs of YuzuOS. Each is a bundle and runs in a process of its own. */
const FAMILY = 'com.kazumigx.yuzuos.';

export const appIdOf = (program: string): string => `${FAMILY}${program}`;

/** `notes` for `com.kazumigx.yuzuos.notes`, and nothing for the program of somebody else. */
export const programOf = (appId: string): string | undefined =>
  appId.startsWith(FAMILY) ? appId.slice(FAMILY.length) : undefined;

/** The one that the desktop belongs to. */
export const FILES = appIdOf('files');
/** The one for programs that have no window of their own. */
export const TERMINAL = appIdOf('terminal');
