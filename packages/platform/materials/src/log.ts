/*
 * KazumiGX
 * Licensed under the Apache License, Version 2.0; see LICENSE.
 * SPDX-License-Identifier: Apache-2.0.
 */

import { createLogger } from '@kgx/log';

/** Where material diagnostics go. Defaults to `@kgx/log`; apps can route it to their own logger. */
export interface PlatformLogger {
  info(message: string, ...detail: unknown[]): void;
  warn(message: string, ...detail: unknown[]): void;
}

const defaultLogger = createLogger('materials');

function formatDetail(detail: readonly unknown[]): unknown {
  if (detail.length === 0) return undefined;
  return detail.length === 1 ? detail[0] : detail;
}

const consoleLogger: PlatformLogger = {
  info: (message, ...detail) => defaultLogger.info(message, formatDetail(detail)),
  warn: (message, ...detail) => defaultLogger.warn(message, formatDetail(detail)),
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
