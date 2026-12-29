/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { readdir, readFile, readlink } from 'node:fs/promises';
import { basename, join } from 'node:path';
import { NOTHING_FOUND, type InfoTable } from '@kgx/desktop/programs';
import { isMissing, said } from '../logs/run.js';

/** The computer as it shows itself in files. Tests bring a folder that looks so. */
export class Files {
  constructor(private readonly root = '/') {}

  path(...names: readonly string[]): string {
    return join(this.root, ...names);
  }
  /** Nothing where it is not there, or not for this person. */
  async text(...names: readonly string[]): Promise<string | undefined> {
    try {
      return (await readFile(this.path(...names), 'utf8')).replaceAll('\0', '').trim() || undefined;
    } catch {
      return undefined;
    }
  }
  async bytes(...names: readonly string[]): Promise<Uint8Array | undefined> {
    try {
      return await readFile(this.path(...names));
    } catch {
      return undefined;
    }
  }
  async number(...names: readonly string[]): Promise<number | undefined> {
    const value = Number(await this.text(...names));
    return Number.isFinite(value) ? value : undefined;
  }
  async list(...names: readonly string[]): Promise<readonly string[]> {
    try {
      return (await readdir(this.path(...names))).toSorted((a, b) =>
        a.localeCompare(b, 'en', { numeric: true }),
      );
    } catch {
      return [];
    }
  }
  /** What a link leads to, without the way there. */
  async link(...names: readonly string[]): Promise<string | undefined> {
    try {
      return basename(await readlink(this.path(...names)));
    } catch {
      return undefined;
    }
  }
}

export type Ask = (command: string, args: readonly string[]) => Promise<string>;
export const ask: Ask = said;

/** A section that another program tells. Without that program the section says so. */
export async function through(name: string, read: () => Promise<InfoTable>): Promise<InfoTable> {
  try {
    const table = await read();
    return table.items.length > 0
      ? table
      : { ...NOTHING_FOUND, ...table, note: table.note ?? NOTHING_FOUND.note ?? '' };
  } catch (error) {
    if (!isMissing(error)) throw error;
    return {
      items: [],
      note: { text: 'This computer has no `{name}`, which tells this.', values: { name } },
    };
  }
}

/** `Name: value`, one in a line. */
export function pairs(text: string, sign = ':'): ReadonlyMap<string, string> {
  const found = new Map<string, string>();
  for (const line of text.split('\n')) {
    const at = line.indexOf(sign);
    if (at <= 0) continue;
    const name = line.slice(0, at).trim();
    if (!found.has(name)) found.set(name, line.slice(at + sign.length).trim());
  }
  return found;
}

/** What asks is not always there: then there is nothing of it to tell. */
export async function perhaps(work: Promise<string>): Promise<string> {
  try {
    return await work;
  } catch {
    return '';
  }
}
