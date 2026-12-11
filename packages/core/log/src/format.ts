/*
 * KazumiGX
 * Licensed under the Apache License, Version 2.0; see LICENSE.
 * SPDX-License-Identifier: Apache-2.0.
 */

export type KgxLogLevel = 'debug' | 'info' | 'warn' | 'error' | 'silent';
export type KgxActiveLogLevel = Exclude<KgxLogLevel, 'silent'>;

const RESET = '\x1b[0m';
const DIM = '\x1b[2m';
const BOLD = '\x1b[1m';

const LEVEL_BADGE: Readonly<
  Record<KgxActiveLogLevel, { readonly tag: string; readonly color: string }>
> = {
  debug: { tag: 'DBG', color: '\x1b[38;5;245m' },
  info: { tag: 'INF', color: '\x1b[38;5;78m' },
  warn: { tag: 'WRN', color: '\x1b[38;5;221m' },
  error: { tag: 'ERR', color: '\x1b[38;5;203m' },
};

/** Curated 256-color ANSI palette per KazumiGX module (legible on dark and light terminals). */
const MODULE_COLOR_PALETTE: Readonly<Record<string, string>> = {
  kgx: '\x1b[38;5;45m',
  engine: '\x1b[38;5;45m',
  react: '\x1b[38;5;75m',
  window: '\x1b[38;5;39m',
  renderer: '\x1b[38;5;42m',
  materials: '\x1b[38;5;183m',
  touchbar: '\x1b[38;5;147m',
  haptics: '\x1b[38;5;114m',
  identity: '\x1b[38;5;81m',
  fonts: '\x1b[38;5;179m',
  shaders: '\x1b[38;5;212m',
  canvas: '\x1b[38;5;213m',
  charts: '\x1b[38;5;77m',
  terminal: '\x1b[38;5;141m',
  host: '\x1b[38;5;110m',
  legacy: '\x1b[38;5;208m',
  wasm: '\x1b[38;5;214m',
  cli: '\x1b[38;5;80m',
  studio: '\x1b[38;5;111m',
  throttle: '\x1b[38;5;244m',
};

const FALLBACK_COLORS: readonly string[] = [
  '\x1b[38;5;39m',
  '\x1b[38;5;42m',
  '\x1b[38;5;45m',
  '\x1b[38;5;75m',
  '\x1b[38;5;81m',
  '\x1b[38;5;114m',
  '\x1b[38;5;141m',
  '\x1b[38;5;147m',
  '\x1b[38;5;179m',
  '\x1b[38;5;183m',
  '\x1b[38;5;208m',
  '\x1b[38;5;212m',
  '\x1b[38;5;214m',
  '\x1b[38;5;216m',
  '\x1b[38;5;220m',
];

/** Picks a deterministic, legible ANSI 256-color sequence for any module name. */
export function moduleAnsiColor(moduleName: string): string {
  const direct = MODULE_COLOR_PALETTE[moduleName];
  if (direct) return direct;
  const lower = moduleName.toLowerCase();
  const directLower = MODULE_COLOR_PALETTE[lower];
  if (directLower) return directLower;
  const root = lower.split(':')[0] ?? lower;
  const rootColor = MODULE_COLOR_PALETTE[root];
  if (rootColor) return rootColor;
  let hash = 2166136261;
  for (let i = 0; i < moduleName.length; i += 1) {
    hash ^= moduleName.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return FALLBACK_COLORS[Math.abs(hash) % FALLBACK_COLORS.length] ?? FALLBACK_COLORS[0]!;
}

/** Strips sensitive credentials, bearer tokens, keys, and line breaks from log text. */
export function redactLogText(input: string): string {
  return input
    .replace(/\b(Bearer|Basic)\s+[A-Za-z0-9._~+/=-]{8,}/gi, '$1 [redacted]')
    .replace(
      /\b(token|password|passwd|secret|local_key|access_token|refresh_token|ingress_session|authorization|api_key|private_key)\s*([=:])\s*(?:"[^"]*"|'[^']*'|[^\s,;&)}]+)/gi,
      '$1$2[redacted]',
    )
    .replace(/[\r\n\t]+/g, ' ')
    .replace(/\s{2,}/g, ' ')
    .trim();
}

function readErrorCode(value: unknown): string | undefined {
  if (!value || typeof value !== 'object' || !('code' in value)) return undefined;
  const code = (value as { code?: unknown }).code;
  return typeof code === 'string' && code ? code : undefined;
}

/** Formats an arbitrary error or unknown value into a compact single-line summary. */
export function formatLogError(error: unknown): string {
  if (error instanceof Error) {
    const cause = (error as Error & { cause?: unknown }).cause;
    const code = readErrorCode(error) ?? readErrorCode(cause);
    const base = error.message || error.name || 'Error';
    const causeMessage =
      cause instanceof Error && cause.message && !base.includes(cause.message)
        ? cause.message
        : undefined;
    const parts = [base];
    if (causeMessage) parts.push(causeMessage);
    else if (code && !base.includes(code)) parts.push(`(${code})`);
    return redactLogText(parts.join(' — '));
  }
  if (typeof error === 'string') return redactLogText(error);
  try {
    return redactLogText(JSON.stringify(error));
  } catch {
    return redactLogText(String(error));
  }
}

const pad2 = (n: number): string => (n < 10 ? `0${n}` : `${n}`);
const pad3 = (n: number): string => (n < 10 ? `00${n}` : n < 100 ? `0${n}` : `${n}`);

function formatTimestamp(date: Date): string {
  return `${pad2(date.getHours())}:${pad2(date.getMinutes())}:${pad2(date.getSeconds())}.${pad3(date.getMilliseconds())}`;
}

export interface FormatLogLineParams {
  readonly level: KgxActiveLogLevel;
  readonly module: string;
  readonly message: string;
  readonly detail?: unknown;
  readonly color?: boolean;
  readonly now?: Date;
  readonly moduleWidth?: number;
}

/** Formats one unified KazumiGX log line with optional ANSI colors per level and module. */
export function formatLogLine(params: FormatLogLineParams): string {
  const time = formatTimestamp(params.now ?? new Date());
  const badge = LEVEL_BADGE[params.level];
  const width = params.moduleWidth ?? 11;
  const bracketed = `[${params.module}]`;
  const paddedModule =
    bracketed.length < width ? `${bracketed}${' '.repeat(width - bracketed.length)}` : bracketed;
  const cleanMessage = redactLogText(params.message);
  const detailText =
    params.detail !== undefined && params.detail !== null && params.detail !== ''
      ? formatLogError(params.detail)
      : '';
  const body = detailText
    ? cleanMessage
      ? `${cleanMessage} — ${detailText}`
      : detailText
    : cleanMessage;

  if (params.color === false) {
    return `${time}  ${badge.tag}  ${paddedModule}  ${body}`;
  }
  const modColor = moduleAnsiColor(params.module);
  const bodyColor =
    params.level === 'error'
      ? '\x1b[38;5;210m'
      : params.level === 'warn'
        ? '\x1b[38;5;223m'
        : params.level === 'debug'
          ? DIM
          : '';
  const bodyEnd = bodyColor ? RESET : '';
  return `${DIM}${time}${RESET}  ${BOLD}${badge.color}${badge.tag}${RESET}  ${BOLD}${modColor}${paddedModule}${RESET}  ${bodyColor}${body}${bodyEnd}`;
}
