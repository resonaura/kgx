/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { AppInfo } from '@kgx/yuzu-host';
import { parseToml, TomlError, type TomlValue } from './toml.js';

/** The version of the contract between a program and its host. A bundle says which one it needs. */
export const HOST_VERSION = 1;

export const PERMISSIONS = [
  /** The files of the person, past those that they chose in a dialog. */
  'files',
  /** The network. */
  'network',
  /** The settings of the whole desktop. */
  'desktop',
  'notifications',
  /** Messages to other programs. */
  'ipc',
] as const;
export type Permission = (typeof PERMISSIONS)[number];

export interface WindowSize {
  readonly width: number;
  readonly height: number;
  readonly minWidth?: number;
  readonly minHeight?: number;
  readonly maxWidth?: number;
  readonly maxHeight?: number;
  /** How high the title is that the program draws itself. Left out where the shell draws it. */
  readonly title?: number;
}

/** What `Yuzu.toml` says of a program. */
export interface Manifest {
  readonly id: string;
  readonly name: string;
  readonly version: string;
  readonly host: number;
  /** The built program, from the folder of the resources. */
  readonly main: string;
  readonly icon?: string;
  readonly keywords: readonly string[];
  readonly categories: readonly string[];
  /** The kinds of files it opens. */
  readonly opens: readonly string[];
  /** Words that give the rest of a query in the search of the shell to this program. */
  readonly search: readonly string[];
  readonly permissions: readonly Permission[];
  /** One process for all of its windows, asked anew when it is opened again. */
  readonly single: boolean;
  /** It opens its windows itself, as many as the person wants. */
  readonly many: boolean;
  /** It runs on when its last window is closed. */
  readonly stays: boolean;
  /** Optional macOS-style usage descriptions shown in TCC permission prompts. */
  readonly privacy?: Readonly<Record<string, string>>;
  readonly window: WindowSize;
}

export class ManifestError extends Error {
  override readonly name = 'ManifestError';
}

/** `org.example.Editor`: two words at least, and nothing that means something in a path. */
const ID = /^[A-Za-z][A-Za-z0-9_-]*(?:\.[A-Za-z][A-Za-z0-9_-]*)+$/;
const VERSION = /^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?$/;
const WORD = /^[\p{Ll}\p{Lo}\p{N}]{2,20}$/u;
/** A kind of file, or `x-scheme-handler/mailto` for links that begin so. */
const KIND = /^(?:(?:\*|[a-z]+)\/(?:\*|[a-z0-9][a-z0-9.+-]*)|x-scheme-handler\/[a-z][a-z0-9.+-]*)$/;
/** A manifest of more letters than this was not written by a person. */
const LONGEST = 64 * 1024;
const LARGEST = 16_384;

const wrong = (key: string, what: string): never => {
  throw new ManifestError(`Yuzu.toml: "${key}" ${what}`);
};

type Fields = { readonly [key: string]: TomlValue };
const isTable = (value: TomlValue | undefined): value is Fields =>
  typeof value === 'object' && !Array.isArray(value);

function text(fields: Fields, key: string, most = 200): string | undefined {
  const value = fields[key];
  if (value === undefined) return undefined;
  if (typeof value !== 'string' || value.trim() === '' || value.length > most)
    return wrong(key, `has to be a text of 1 to ${most} letters`);
  // A name with a line in it could pass for two in a list or a log.
  if (/\p{Cc}/u.test(value)) return wrong(key, 'has letters that cannot be shown');
  return value;
}
const needed = (key: string, value: string | undefined): string =>
  value ?? wrong(key, 'is missing');

function texts(fields: Fields, key: string): readonly string[] {
  const value = fields[key] ?? [];
  if (!Array.isArray(value) || value.length > 100) return wrong(key, 'has to be a list of texts');
  return value.map((_, at) => needed(key, text({ [key]: value[at] ?? '' }, key)));
}

function matching(pattern: RegExp, key: string, value: string): string {
  return pattern.test(value) ? value : wrong(key, `cannot be "${value}"`);
}

/** A file of the bundle, named from its resources. It never leads out of them. */
function inside(key: string, value: string): string {
  const parts = value.split('/');
  if (value.includes('\\') || parts.some((part) => part === '' || part === '.' || part === '..'))
    return wrong(key, `has to be a file inside the bundle, and "${value}" is not`);
  return value;
}

function sizeOf(fields: Fields): WindowSize {
  const size = (key: string): number | undefined => {
    const value = fields[key];
    if (value === undefined) return undefined;
    return typeof value === 'number' && Number.isInteger(value) && value > 0 && value <= LARGEST
      ? value
      : wrong(`window.${key}`, `has to be a whole number from 1 to ${LARGEST}`);
  };
  const [width = 800, height = 600] = [size('width'), size('height')];
  const [minWidth, minHeight] = [size('minWidth'), size('minHeight')];
  const [maxWidth, maxHeight, title] = [size('maxWidth'), size('maxHeight'), size('title')];
  if ((minWidth ?? 1) > width || width > (maxWidth ?? LARGEST))
    wrong('window.width', 'is not between the least and the most');
  if ((minHeight ?? 1) > height || height > (maxHeight ?? LARGEST))
    wrong('window.height', 'is not between the least and the most');
  return {
    width,
    height,
    ...(minWidth === undefined ? {} : { minWidth }),
    ...(minHeight === undefined ? {} : { minHeight }),
    ...(maxWidth === undefined ? {} : { maxWidth }),
    ...(maxHeight === undefined ? {} : { maxHeight }),
    ...(title === undefined ? {} : { title }),
  };
}

function yes(fields: Fields, key: string): boolean {
  const value = fields[key] ?? false;
  return typeof value === 'boolean' ? value : wrong(key, 'has to be true or false');
}

function permissionOf(value: string): Permission {
  const known = PERMISSIONS.find((permission) => permission === value);
  // A wish that this host does not know is not passed over: it could be one to be asked about.
  return known ?? wrong('permissions', `has "${value}", which this system does not know`);
}

/** Reads and checks a manifest. It comes from anywhere, so nothing in it is taken on trust. */
export function parseManifest(source: string): Manifest {
  if (source.length > LONGEST) throw new ManifestError('Yuzu.toml: it is too long');
  let fields: Fields;
  try {
    fields = parseToml(source);
  } catch (error) {
    if (error instanceof TomlError)
      throw new ManifestError(`Yuzu.toml, ${error.message}`, { cause: error });
    throw error;
  }
  const host = fields.host ?? HOST_VERSION;
  if (typeof host !== 'number' || !Number.isInteger(host) || host < 1)
    return wrong('host', 'has to be a whole number');
  if (host > HOST_VERSION)
    return wrong('host', `is ${host}, and this system has only ${HOST_VERSION}: it is too old`);
  const [single, many, stays] = [yes(fields, 'single'), yes(fields, 'many'), yes(fields, 'stays')];
  if (stays && !single) return wrong('stays', 'needs "single": nobody could open it again');
  const window = fields.window ?? {};
  if (!isTable(window)) return wrong('window', 'has to be a table');
  const rawPrivacy = fields.privacy;
  let privacy: Record<string, string> | undefined;
  if (rawPrivacy !== undefined) {
    if (!isTable(rawPrivacy)) return wrong('privacy', 'has to be a table');
    privacy = {};
    for (const [key, val] of Object.entries(rawPrivacy)) {
      if (typeof val !== 'string' || val.trim() === '' || val.length > 400) {
        return wrong(`privacy.${key}`, 'has to be a usage description of 1 to 400 letters');
      }
      privacy[key] = val.trim();
    }
  }
  const icon = text(fields, 'icon');
  return {
    id: matching(ID, 'id', needed('id', text(fields, 'id'))),
    name: needed('name', text(fields, 'name', 60)),
    version: matching(VERSION, 'version', needed('version', text(fields, 'version'))),
    host,
    main: inside('main', text(fields, 'main') ?? 'app/main.js'),
    ...(icon === undefined ? {} : { icon: inside('icon', icon) }),
    keywords: texts(fields, 'keywords'),
    categories: texts(fields, 'categories'),
    opens: texts(fields, 'opens').map((kind) => matching(KIND, 'opens', kind)),
    search: texts(fields, 'search').map((word) => matching(WORD, 'search', word)),
    permissions: [...new Set(texts(fields, 'permissions').map(permissionOf))],
    single,
    many,
    stays,
    ...(privacy && Object.keys(privacy).length > 0 ? { privacy } : {}),
    window: sizeOf(window),
  };
}

/** What other programs may know of it. */
export const infoOf = (manifest: Manifest, system: boolean): AppInfo => ({
  id: manifest.id,
  name: manifest.name,
  version: manifest.version,
  categories: manifest.categories,
  opens: manifest.opens,
  system,
});
