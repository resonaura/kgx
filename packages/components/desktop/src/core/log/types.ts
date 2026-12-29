/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { Said } from '../../locale/phrase.js';

/** From what must never happen to what only its author wants to know. */
export const LOG_LEVELS = ['fault', 'error', 'default', 'info', 'debug'] as const;
export type LogLevel = (typeof LOG_LEVELS)[number];

export interface LogEntry {
  readonly level: LogLevel;
  readonly time: number;
  readonly process: string;
  readonly pid?: number;
  /** The file of the program that said it. */
  readonly library?: string;
  readonly subsystem: string;
  readonly category: string;
  readonly message: string;
  /** Of one piece of work, whose messages have the same. */
  readonly activity?: string;
  /** All else that is known of it. */
  readonly more?: Readonly<Record<string, string>>;
}

export const REPORT_KINDS = ['crash', 'spin', 'log', 'diagnostic', 'system'] as const;
export type ReportKind = (typeof REPORT_KINDS)[number];

export interface LogReport {
  readonly id: string;
  readonly kind: ReportKind;
  readonly name: string;
  readonly process?: string;
  readonly time: number;
  readonly bytes?: number;
  /** Where it lies, on a computer that has it as a file. */
  readonly path?: string;
}

export interface LogWatcher {
  readonly entries: (entries: readonly LogEntry[]) => void;
  /** Why nothing comes, or not all that there is. */
  readonly trouble: (trouble: Said) => void;
}

/** The messages of a computer and the reports of what went wrong in it. */
export interface LogPort {
  readonly device: { readonly name: string; readonly kind: 'computer' | 'browser' };
  /** Gives what was said lately and then all that comes, until it is stopped. */
  readonly follow: (watcher: LogWatcher) => () => void;
  readonly reports: () => Promise<readonly LogReport[]>;
  readonly read: (report: LogReport) => Promise<string>;
  /** Tells when there are other reports. */
  readonly onReports?: (listener: () => void) => () => void;
  readonly remove?: (report: LogReport) => Promise<void>;
}
