/*
 * KazumiGX
 * Licensed under the GNU General Public License v3.0 or later; see LICENSE.
 * SPDX-License-Identifier: GPL-3.0-or-later.
 */

/** Where material diagnostics go. Defaults to the console; apps route it to their own logger. */
export interface PlatformLogger {
  info(message: string, ...detail: unknown[]): void;
  warn(message: string, ...detail: unknown[]): void;
}

const consoleLogger: PlatformLogger = {
  info: (message, ...detail) => console.info(`[materials] ${message}`, ...detail),
  warn: (message, ...detail) => console.warn(`[materials] ${message}`, ...detail),
};

let sink: PlatformLogger = consoleLogger;

/** Routes material diagnostics to `logger`; pass `undefined` to restore the console. */
export function configurePlatformLogger(logger: PlatformLogger | undefined): void {
  sink = logger ?? consoleLogger;
}

/** The logger the extracted Haus modules call (`sidebarLog.warn(…)`). */
export const sidebarLog: PlatformLogger = {
  info: (message, ...detail) => sink.info(message, ...detail),
  warn: (message, ...detail) => sink.warn(message, ...detail),
};
