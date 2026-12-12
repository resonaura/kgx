/* SPDX-License-Identifier: Apache-2.0. */
import { statSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { LaunchRequest } from '../port/lifecycle.js';

export interface LaunchArgumentOptions {
  /** URL schemes the app registered, without the colon: `['notes']` for `notes://…`. */
  readonly schemes: readonly string[];
  /** Resolves relative file arguments; a second launch passes its own directory. */
  readonly cwd: string;
  /** Arguments that are never requests: the executable and the entry script. */
  readonly skip?: readonly string[];
  /** Whether a path names an existing regular file; the disk by default. */
  readonly isFile?: (path: string) => boolean;
}

const SCHEME = /^([a-z][a-z0-9+.-]*):/i;
const MAX_URL_LENGTH = 32 * 1024;

function diskIsFile(path: string): boolean {
  try {
    return statSync(path).isFile();
  } catch {
    // A missing or unreadable path is not a file to open.
    return false;
  }
}

/** The scheme names KGX accepts: lowercase, as URL parsing normalizes them. */
export function normalizeSchemes(schemes: readonly string[]): string[] {
  return schemes.map((scheme) => {
    const name = scheme.endsWith(':') ? scheme.slice(0, -1) : scheme;
    // One letter is a Windows drive (`C:\…`), never a scheme an app can register.
    if (!/^[a-z][a-z0-9+.-]+$/i.test(name) || name.length > 64)
      throw new TypeError(`Invalid URL scheme: ${scheme}`);
    return name.toLowerCase();
  });
}

/** Whether a URL uses one of the app's schemes and parses; the request to deliver if so. */
export function launchUrl(value: string, schemes: readonly string[]): LaunchRequest | undefined {
  const scheme = SCHEME.exec(value)?.[1]?.toLowerCase();
  if (!scheme || !schemes.includes(scheme) || value.length > MAX_URL_LENGTH) return undefined;
  return URL.canParse(value) ? { kind: 'url', url: value } : undefined;
}

/**
 * The deep links and files in a command line, as Windows and Linux pass them (and macOS when
 * the app is started from a shell). Flags, unregistered schemes and paths that are not
 * existing files are ignored, so stray arguments never become requests.
 */
export function parseLaunchArguments(
  argv: readonly string[],
  options: LaunchArgumentOptions,
): LaunchRequest[] {
  const schemes = normalizeSchemes(options.schemes);
  const isFile = options.isFile ?? diskIsFile;
  const skip = new Set((options.skip ?? []).map((path) => resolve(options.cwd, path)));
  const requests: LaunchRequest[] = [];
  for (const argument of argv) {
    if (!argument || argument.startsWith('-')) continue;
    const url = launchUrl(argument, schemes);
    if (url) {
      requests.push(url);
      continue;
    }
    // `file:` URLs are how some launchers pass files; a drive letter is a path, not a scheme.
    const path = argument.startsWith('file:') ? fileUrlPath(argument) : argument;
    if (!path) continue;
    const absolute = resolve(options.cwd, path);
    if (!skip.has(absolute) && isFile(absolute)) requests.push({ kind: 'file', path: absolute });
  }
  return requests;
}

function fileUrlPath(value: string): string | undefined {
  try {
    return fileURLToPath(value);
  } catch {
    // Not a local file URL (another host, bad escapes): not a file to open.
    return undefined;
  }
}
