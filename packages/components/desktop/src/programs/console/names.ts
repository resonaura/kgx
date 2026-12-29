/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { colorToken, type ColorValue } from '@kgx/ir';
import type { LogLevel, ReportKind } from '../../core/log/types.js';
import type { Message } from '../../locale/i18n.js';
import type { Field } from './log/query.js';
import type { ColumnId } from './session.js';

export const LEVEL_NAMES: Readonly<Record<LogLevel, Message>> = {
  fault: 'Fault',
  error: 'Error',
  default: 'logDefault',
  info: 'logInfo',
  debug: 'Debug',
};
export const LEVEL_COLORS: Readonly<Record<LogLevel, ColorValue | null>> = {
  fault: colorToken('hueRed'),
  error: colorToken('hueYellow'),
  default: null,
  info: colorToken('textMuted'),
  debug: colorToken('textMuted', 0.5),
};

export const FIELD_NAMES: Readonly<Record<Field, Message>> = {
  any: 'Any',
  process: 'Process',
  message: 'logMessage',
  subsystem: 'Subsystem',
  category: 'Category',
  pid: 'PID',
  library: 'logLibrary',
};

export const COLUMN_NAMES: Readonly<Record<ColumnId, Message>> = {
  time: 'Time',
  process: 'Process',
  library: 'logLibrary',
  pid: 'PID',
  subsystem: 'Subsystem',
  category: 'Category',
};

export const KIND_NAMES: Readonly<Record<ReportKind, Message>> = {
  crash: 'Crash Reports',
  spin: 'Spin Reports',
  log: 'Log Reports',
  diagnostic: 'Diagnostic Reports',
  system: 'system.log',
};
