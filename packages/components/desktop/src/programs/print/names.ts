/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { InkHue, Printer, PrintJob } from '../../core/printing.js';
import type { Message } from '../../locale/messages.js';

export const PRINTER_STATES: Readonly<Record<Printer['state'], Message>> = {
  idle: 'Idle',
  printing: 'Printing',
  paused: 'Paused',
  offline: 'Offline',
};
export const JOB_STATES: Readonly<Record<PrintJob['state'], Message>> = {
  waiting: 'Waiting',
  held: 'On Hold',
  printing: 'Printing',
  done: 'Completed',
  canceled: 'Canceled',
  failed: 'Failed',
};
/** The colours of the theme that stand for the inks. */
export const INKS = {
  cyan: 'hueCyan',
  magenta: 'hueRose',
  yellow: 'hueYellow',
  black: 'textPrimary',
  other: 'hueViolet',
} as const satisfies Readonly<Record<InkHue, string>>;
