/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

/** The programs of YuzuOS. Each has a desktop entry of its own and runs in a process of its own. */
const FAMILY = 'com.kazumigx.yuzuos.';

export const appIdOf = (program: string): string => `${FAMILY}${program}`;

/** `notes` for `com.kazumigx.yuzuos.notes`, and nothing for the program of somebody else. */
export const programOf = (appId: string): string | undefined =>
  appId.startsWith(FAMILY) ? appId.slice(FAMILY.length) : undefined;

/** The one that the desktop belongs to. */
export const FILES = appIdOf('files');
/** Starts a program that waits for the first window until it is asked for one. */
export const WAIT = '--wait';
export const TERMINAL = appIdOf('terminal');
/** The one that has the notes of the person open. */
export const NOTES = appIdOf('notes');
