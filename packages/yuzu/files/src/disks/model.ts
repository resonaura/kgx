/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { DiskBus, DiskFormat, DiskPlace, DiskScheme } from '@kgx/desktop';

/** How a password is kept: never itself, only what can tell whether it is the right one. */
export interface Lock {
  readonly salt: string;
  readonly hash: string;
}
export interface PageSnapshot {
  readonly id: string;
  readonly name: string;
  readonly made: number;
  readonly folder: string;
}
/** A part of a disk of the page, with one volume in it. Its files are in `folder`. */
export interface PagePart {
  readonly id: string;
  readonly name: string;
  readonly format: DiskFormat;
  readonly bytes: number;
  readonly folder: string;
  readonly open: boolean;
  readonly lock?: Lock;
  readonly snapshots: readonly PageSnapshot[];
}
export interface PageDisk {
  readonly id: string;
  readonly name: string;
  readonly bus: DiskBus;
  readonly place: DiskPlace;
  readonly bytes: number;
  readonly scheme: DiskScheme;
  readonly parts: readonly PagePart[];
  /** The file that an image is. */
  readonly file?: string;
}
export interface PageModel {
  readonly version: 1;
  /** Counts the names that were given, so that none comes twice. */
  readonly next: number;
  readonly disks: readonly PageDisk[];
}

/** A disk that a visitor finds. */
export interface DiskSeed {
  readonly id: string;
  readonly name: string;
  readonly bus: DiskBus;
  readonly bytes: number;
  readonly scheme?: DiskScheme;
  readonly volumes: readonly {
    readonly id: string;
    readonly name: string;
    readonly format: DiskFormat;
    readonly bytes: number;
    readonly folder: string;
    readonly password?: string;
  }[];
}

const hex = (bytes: Uint8Array): string =>
  [...bytes].map((byte) => byte.toString(16).padStart(2, '0')).join('');
const unhex = (text: string): Uint8Array<ArrayBuffer> =>
  Uint8Array.from(text.match(/../g) ?? [], (pair) => Number.parseInt(pair, 16));

const TURNS = 210_000;
async function stretch(
  password: string,
  salt: Uint8Array<ArrayBuffer>,
): Promise<Uint8Array<ArrayBuffer>> {
  const key = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(password),
    'PBKDF2',
    false,
    ['deriveBits'],
  );
  return new Uint8Array(
    await crypto.subtle.deriveBits(
      { name: 'PBKDF2', hash: 'SHA-256', salt, iterations: TURNS },
      key,
      256,
    ),
  );
}
export async function lockOf(password: string): Promise<Lock> {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  return { salt: hex(salt), hash: hex(await stretch(password, salt)) };
}
export const opens = async (lock: Lock, password: string): Promise<boolean> =>
  hex(await stretch(password, unhex(lock.salt))) === lock.hash;

/** Hides bytes behind a password: the salt, the counter and then what was made of them. */
export async function hide(
  bytes: Uint8Array<ArrayBuffer>,
  password: string,
): Promise<Uint8Array<ArrayBuffer>> {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const key = await crypto.subtle.importKey(
    'raw',
    await stretch(password, salt),
    'AES-GCM',
    false,
    ['encrypt'],
  );
  const made = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, bytes));
  const all = new Uint8Array(28 + made.length);
  all.set(salt);
  all.set(iv, 16);
  all.set(made, 28);
  return all;
}
/** What was hidden; nothing where the password is another one. */
export async function reveal(
  bytes: Uint8Array<ArrayBuffer>,
  password: string,
): Promise<Uint8Array<ArrayBuffer> | undefined> {
  const key = await crypto.subtle.importKey(
    'raw',
    await stretch(password, bytes.slice(0, 16)),
    'AES-GCM',
    false,
    ['decrypt'],
  );
  return crypto.subtle
    .decrypt({ name: 'AES-GCM', iv: bytes.slice(16, 28) }, key, bytes.slice(28))
    .then(
      (clear) => new Uint8Array(clear),
      () => undefined,
    );
}

const isRecord = (value: unknown): value is Readonly<Record<string, unknown>> =>
  typeof value === 'object' && value !== null;
const isPart = (value: unknown): value is PagePart =>
  isRecord(value) &&
  ['id', 'name', 'format', 'folder'].every((key) => typeof value[key] === 'string') &&
  typeof value.bytes === 'number' &&
  typeof value.open === 'boolean' &&
  Array.isArray(value.snapshots);
const isDisk = (value: unknown): value is PageDisk =>
  isRecord(value) &&
  ['id', 'name', 'bus', 'place', 'scheme'].every((key) => typeof value[key] === 'string') &&
  typeof value.bytes === 'number' &&
  Array.isArray(value.parts) &&
  value.parts.every(isPart);

export function readModel(text: string | null): PageModel | undefined {
  if (text === null) return undefined;
  try {
    const value: unknown = JSON.parse(text);
    if (!isRecord(value) || value.version !== 1 || typeof value.next !== 'number') return undefined;
    const { next, disks } = value;
    return Array.isArray(disks) && disks.every(isDisk) ? { version: 1, next, disks } : undefined;
  } catch {
    return undefined;
  }
}

/** The disks as a visitor finds them. */
export async function modelOf(seeds: readonly DiskSeed[]): Promise<PageModel> {
  const disks = await Promise.all(
    seeds.map(async ({ id, name, bus, bytes, scheme = 'gpt', volumes }): Promise<PageDisk> => ({
      id: `disk-${id}`,
      name,
      bus,
      place: 'external',
      bytes,
      scheme,
      parts: await Promise.all(
        volumes.map(async ({ password, ...one }): Promise<PagePart> => ({
          ...one,
          open: password === undefined,
          ...(password === undefined ? {} : { lock: await lockOf(password) }),
          snapshots: [],
        })),
      ),
    })),
  );
  return { version: 1, next: 1, disks };
}
