/*
 * KazumiGX
 * Licensed under the Apache License, Version 2.0; see LICENSE.
 * SPDX-License-Identifier: Apache-2.0.
 */

import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  clearLogHistory,
  configureLogger,
  createLogger,
  formatLogError,
  formatLogLine,
  getLogHistory,
  moduleAnsiColor,
  redactLogText,
  resetLoggerConfig,
  subscribeLogs,
} from '../src/index.js';

const fixedNow = () => new Date(2026, 11, 10, 9, 5, 3, 42);

afterEach(() => {
  resetLoggerConfig();
  clearLogHistory();
  delete process.env.KGX_LOG_LEVEL;
  delete process.env.KGX_LOG_COLOR;
  vi.restoreAllMocks();
});

describe('@kgx/log formatting', () => {
  it('formats plain lines in Haus column layout with timestamp, badge, module and detail', () => {
    const line = formatLogLine({
      level: 'info',
      module: 'kgx',
      message: 'created native window',
      color: false,
      now: fixedNow(),
    });
    expect(line).toBe('09:05:03.042  INF  [kgx]        created native window');

    const withDetail = formatLogLine({
      level: 'warn',
      module: 'materials',
      message: 'acrylic unavailable',
      detail: Object.assign(new Error('dwm failed'), { code: 'E_DWM' }),
      color: false,
      now: fixedNow(),
    });
    expect(withDetail).toBe(
      '09:05:03.042  WRN  [materials]  acrylic unavailable — dwm failed — (E_DWM)',
    );
  });

  it('adds 256-color ANSI escapes and inherits parent colors for child modules', () => {
    const colored = formatLogLine({
      level: 'error',
      module: 'kgx:window',
      message: 'paint failed',
      color: true,
      now: fixedNow(),
    });
    expect(colored).toContain('\x1b[38;5;203mERR');
    expect(colored).toContain(moduleAnsiColor('kgx'));
    expect(moduleAnsiColor('kgx:window')).toBe(moduleAnsiColor('kgx'));
    expect(moduleAnsiColor('custom-plugin')).toBe(moduleAnsiColor('custom-plugin'));
  });

  it('redacts tokens, secrets and credentials and collapses multiline text', () => {
    expect(redactLogText('Bearer supersecret123456\ntoken=abc123456\tpassword="p@ss"')).toBe(
      'Bearer [redacted] token=[redacted] password=[redacted]',
    );
    expect(redactLogText('Authorization: secret-header-value')).toBe('Authorization:[redacted]');

    const cause = new Error('api_key=secret-key-999');
    const err = new Error('request failed', { cause });
    expect(formatLogError(err)).toBe('request failed — api_key=[redacted]');
  });
});

describe('@kgx/log logger behavior', () => {
  it('respects level filtering, child loggers, and warnThrottled windows', () => {
    let time = fixedNow().getTime();
    const lines: string[] = [];
    const log = createLogger('kgx', {
      level: 'info',
      color: false,
      now: () => new Date(time),
      sink: { write: (_level, line) => lines.push(line) },
    });

    log.debug('hidden');
    log.info('visible');
    log.child('window').warn('resized');
    log.warnThrottled('k', 'first', 5_000);
    time += 2_000;
    log.warnThrottled('k', 'suppressed', 5_000);
    time += 4_000;
    log.warnThrottled('k', 'second', 5_000);

    expect(lines).toEqual([
      '09:05:03.042  INF  [kgx]        visible',
      '09:05:03.042  WRN  [kgx:window]  resized',
      '09:05:03.042  WRN  [kgx]        first',
      '09:05:09.042  WRN  [kgx]        second',
    ]);
  });

  it('records history, notifies subscribers safely, and honors global configureLogger', () => {
    const received: string[] = [];
    const sub: string[] = [];
    const unsub = subscribeLogs((line) => sub.push(line));
    const badUnsub = subscribeLogs(() => {
      throw new Error('subscriber boom');
    });

    configureLogger({
      level: 'debug',
      color: false,
      now: fixedNow,
      sink: { write: (_level, line) => received.push(line) },
    });

    const log = createLogger('renderer');
    log.debug('frame ready');
    log.error('shader failed');

    unsub();
    badUnsub();
    log.info('after unsub');

    expect(received).toHaveLength(3);
    expect(received[0]).toBe('09:05:03.042  DBG  [renderer]   frame ready');
    expect(sub).toHaveLength(2);
    expect(sub[0]).toContain('\x1b['); // history and subscribers always receive ANSI-colored lines
    expect(getLogHistory(10)).toHaveLength(3);
  });

  it('reads KGX_LOG_LEVEL and KGX_LOG_COLOR from env when options omit them', () => {
    process.env.KGX_LOG_LEVEL = 'warn';
    process.env.KGX_LOG_COLOR = 'always';
    const consoleWarn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const consoleLog = vi.spyOn(console, 'log').mockImplementation(() => undefined);

    const log = createLogger('cli', { now: fixedNow });
    log.info('ignored');
    log.warn('kept');

    expect(consoleLog).not.toHaveBeenCalled();
    expect(consoleWarn).toHaveBeenCalledTimes(1);
    expect(String(consoleWarn.mock.calls[0]?.[0])).toContain('\x1b[');
    expect(String(consoleWarn.mock.calls[0]?.[0])).toContain('WRN');
  });
});
