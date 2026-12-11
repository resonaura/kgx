/*
 * KazumiGX
 * Licensed under the Apache License, Version 2.0; see LICENSE.
 * SPDX-License-Identifier: Apache-2.0.
 */

import { formatLogLine, type KgxActiveLogLevel, type KgxLogLevel } from './format.js';

export interface KgxLoggerSink {
  write(level: KgxActiveLogLevel, line: string): void;
}

export interface KgxLoggerOptions {
  readonly level?: KgxLogLevel;
  readonly color?: boolean;
  readonly sink?: KgxLoggerSink;
  readonly now?: () => Date;
  readonly moduleWidth?: number;
}

export interface KgxLogger {
  readonly module: string;
  debug(message: string, detail?: unknown): void;
  info(message: string, detail?: unknown): void;
  warn(message: string, detail?: unknown): void;
  error(message: string, detail?: unknown): void;
  warnThrottled(key: string, message: string, windowMs?: number, detail?: unknown): void;
  child(subModule: string): KgxLogger;
}

const LEVEL_PRIORITY: Readonly<Record<KgxLogLevel, number>> = {
  debug: 10,
  info: 20,
  warn: 30,
  error: 40,
  silent: 100,
};

function readEnv(key: string): string | undefined {
  const proc = (globalThis as { process?: { env?: Record<string, string | undefined> } }).process;
  return proc?.env?.[key];
}

function hasBrowserDocument(): boolean {
  return typeof (globalThis as { document?: unknown }).document !== 'undefined';
}

function defaultColorEnabled(): boolean {
  const explicit = readEnv('KGX_LOG_COLOR')?.trim().toLowerCase();
  if (explicit === '0' || explicit === 'false' || explicit === 'never') return false;
  if (explicit === '1' || explicit === 'true' || explicit === 'always') return true;
  if (readEnv('NO_COLOR') !== undefined) return false;
  if (readEnv('FORCE_COLOR') && readEnv('FORCE_COLOR') !== '0') return true;
  if (readEnv('VITEST') !== undefined) return false;
  if (hasBrowserDocument()) return false;
  if (typeof (globalThis as { process?: unknown }).process === 'undefined') return false;
  const term = readEnv('TERM')?.toLowerCase();
  if (term === 'dumb') return false;
  return true;
}

function defaultLogLevel(): KgxLogLevel {
  const raw = readEnv('KGX_LOG_LEVEL')?.trim().toLowerCase();
  if (raw === 'debug' || raw === 'info' || raw === 'warn' || raw === 'error' || raw === 'silent') {
    return raw;
  }
  return 'info';
}

const MAX_LOG_HISTORY_LINES = 1500;
const logHistory: string[] = [];
const logListeners = new Set<(line: string) => void>();

let globalConfig: KgxLoggerOptions = {};

/** Configures default options (sink, level, color, width) for all KazumiGX loggers. */
export function configureLogger(options: KgxLoggerOptions): void {
  globalConfig = { ...options };
}

/** Restores default global logger configuration. */
export function resetLoggerConfig(): void {
  globalConfig = {};
}

function recordLogLine(coloredLine: string): void {
  logHistory.push(coloredLine);
  if (logHistory.length > MAX_LOG_HISTORY_LINES) {
    logHistory.splice(0, logHistory.length - MAX_LOG_HISTORY_LINES);
  }
  for (const listener of logListeners) {
    try {
      listener(coloredLine);
    } catch {
      // Never let a log subscriber disrupt logging.
    }
  }
}

/** Returns up to `tail` recent ANSI-colored KazumiGX log lines from the in-memory ring buffer. */
export function getLogHistory(tail = 500): readonly string[] {
  const count = Math.max(1, Math.min(MAX_LOG_HISTORY_LINES, Math.floor(tail)));
  return logHistory.slice(-count);
}

/** Clears the in-memory log history buffer. */
export function clearLogHistory(): void {
  logHistory.length = 0;
}

/** Subscribes to live ANSI-colored KazumiGX log lines. Returns an unsubscribe function. */
export function subscribeLogs(listener: (line: string) => void): () => void {
  logListeners.add(listener);
  return () => {
    logListeners.delete(listener);
  };
}

const defaultSink: KgxLoggerSink = {
  write(level, line) {
    if (level === 'error') {
      console.error(line);
    } else if (level === 'warn') {
      console.warn(line);
    } else {
      console.log(line);
    }
  },
};

/** Creates a unified, ANSI-colored per-module KazumiGX logger with redaction and throttling. */
export function createLogger(moduleName: string, options: KgxLoggerOptions = {}): KgxLogger {
  const throttled = new Map<string, number>();

  const emit = (level: KgxActiveLogLevel, message: string, detail?: unknown): void => {
    const minLevel = options.level ?? globalConfig.level ?? defaultLogLevel();
    if (LEVEL_PRIORITY[level] < LEVEL_PRIORITY[minLevel]) return;
    const color = options.color ?? globalConfig.color ?? defaultColorEnabled();
    const now = (options.now ?? globalConfig.now ?? (() => new Date()))();
    const moduleWidth = options.moduleWidth ?? globalConfig.moduleWidth ?? 11;
    const sink = options.sink ?? globalConfig.sink ?? defaultSink;
    const line = formatLogLine({
      level,
      module: moduleName,
      message,
      detail,
      color,
      now,
      moduleWidth,
    });
    sink.write(level, line);
    if (!options.sink) {
      const ansiLine = color
        ? line
        : formatLogLine({
            level,
            module: moduleName,
            message,
            detail,
            color: true,
            now,
            moduleWidth,
          });
      recordLogLine(ansiLine);
    }
  };

  return {
    module: moduleName,
    debug: (message, detail) => emit('debug', message, detail),
    info: (message, detail) => emit('info', message, detail),
    warn: (message, detail) => emit('warn', message, detail),
    error: (message, detail) => emit('error', message, detail),
    warnThrottled: (key, message, windowMs = 15_000, detail) => {
      const now = (options.now ?? globalConfig.now ?? (() => new Date()))().getTime();
      const last = throttled.get(key) ?? -Infinity;
      if (now - last < windowMs) return;
      throttled.set(key, now);
      if (throttled.size > 200) {
        const cutoff = now - windowMs * 2;
        for (const [k, ts] of throttled) {
          if (ts < cutoff) throttled.delete(k);
        }
      }
      emit('warn', message, detail);
    },
    child: (subModule) => createLogger(`${moduleName}:${subModule}`, options),
  };
}
