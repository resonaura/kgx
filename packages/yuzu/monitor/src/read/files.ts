/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { readdirSync, readFileSync, readlinkSync } from 'node:fs';

/** Where the system tells of itself. A test has folders of its own. */
export interface Roots {
  readonly proc: string;
  readonly sys: string;
  readonly etc: string;
  readonly run: string;
}
export const ROOTS: Roots = { proc: '/proc', sys: '/sys', etc: '/etc', run: '/run' };

/*
 * A process may end between two reads, and those of others are closed to this person. Both are what
 * happens all the time here, so what is not there to read is `null`. These wait for the kernel, not
 * for a disk, and run in a thread of their own.
 */
const orNull = <T>(read: () => T): T | null => {
  try {
    return read();
  } catch {
    return null;
  }
};

export const textOf = (path: string): string | null => orNull(() => readFileSync(path, 'utf8'));
export const linkOf = (path: string): string | null => orNull(() => readlinkSync(path));
export const namesIn = (path: string): readonly string[] | null => orNull(() => readdirSync(path));

/** A file with one number in it. */
export function countIn(path: string): number | null {
  const text = textOf(path)?.trim();
  if (!text) return null;
  const value = Number(text);
  return Number.isFinite(value) ? value : null;
}

/** `Name: value` in lines. */
export function fieldsOf(text: string): ReadonlyMap<string, string> {
  const found = new Map<string, string>();
  for (const line of text.split('\n')) {
    const at = line.indexOf(':');
    if (at > 0) found.set(line.slice(0, at).trim(), line.slice(at + 1).trim());
  }
  return found;
}

/** The number a field starts with, such as `120 kB`; 0 where there is none. */
export const numberIn = (fields: ReadonlyMap<string, string>, name: string): number =>
  Number.parseInt(fields.get(name) ?? '', 10) || 0;

export const bytesIn = (fields: ReadonlyMap<string, string>, name: string): number =>
  numberIn(fields, name) * 1024;
