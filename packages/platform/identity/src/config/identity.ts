/* SPDX-License-Identifier: Apache-2.0. */
import { isCategory, type AppCategory } from './category.js';
import { fileURLToPath } from 'node:url';

/** A file type the app opens, and owns when it defines the type itself. */
export interface DocumentType {
  readonly name: string;
  /** Lowercase, without the dot. */
  readonly extensions: readonly string[];
  readonly mime: string;
  /** Uniform Type Identifier (macOS, iOS). */
  readonly uti: string;
  /** PNG for the document icon, relative to the project; the app icon when absent. */
  readonly icon?: string;
  readonly role: 'editor' | 'viewer';
  /** A folder the system shows as one document (macOS package). */
  readonly package: boolean;
  /** The app defines the type (exports the UTI and MIME type) instead of only opening it. */
  readonly owned: boolean;
}

/** An icon for folders the app creates, such as a library or workspace folder. */
export interface FolderIcon {
  readonly name: string;
  readonly icon: string;
}

export type FontStyle = 'normal' | 'italic' | 'oblique';
export type FontDisplay = 'auto' | 'block' | 'swap' | 'fallback' | 'optional';
export type FontFormat = 'ttf' | 'otf' | 'woff2' | 'woff';

/** One redistributable font face shipped by the project in `kgx.json`. */
export interface FontFaceSpec {
  readonly family: string;
  /** Relative path to a `.ttf`, `.otf`, `.woff2` or `.woff` file inside the project. */
  readonly file: string;
  readonly format: FontFormat;
  /** Numeric weight (`100..900`) or variable range (`[min, max]`). */
  readonly weight: number | readonly [number, number];
  readonly style: FontStyle;
  readonly display: FontDisplay;
}

/** Explicit files are project-relative; the default points to the package's brand assets. */
export interface IconPaths {
  readonly png: string;
  readonly ico?: string;
  readonly icns?: string;
  /** Hand-made Linux PNGs by pixel size. */
  readonly linux?: Readonly<Record<number, string>>;
}

const DEFAULT_ICON_PATHS: IconPaths = Object.freeze({
  png: fileURLToPath(new URL('../../assets/brand/kgx.png', import.meta.url)),
  ico: fileURLToPath(new URL('../../assets/brand/kgx.ico', import.meta.url)),
  icns: fileURLToPath(new URL('../../assets/brand/kgx.icns', import.meta.url)),
});

/** What a project's `kgx.json` describes, with defaults applied. */
export interface AppIdentity {
  readonly name: string;
  readonly shortName: string;
  /** Reverse DNS: bundle id, application id, AppUserModelID. */
  readonly id: string;
  readonly version: string;
  /** Build number, increasing with every release (CFBundleVersion, versionCode). */
  readonly build: number;
  readonly description: string;
  /** Company or person: publisher, CompanyName, developer. */
  readonly creator: string;
  readonly copyright: string;
  readonly homepage?: string;
  readonly category?: AppCategory;
  readonly icon: IconPaths;
  readonly documents: readonly DocumentType[];
  readonly folders: readonly FolderIcon[];
  readonly fonts: readonly FontFaceSpec[];
}

/** What `package.json` offers when `kgx.json` leaves a field out. */
export interface PackageDefaults {
  readonly name?: string;
  readonly version?: string;
  readonly description?: string;
  readonly author?: string | { readonly name?: string };
  readonly homepage?: string;
}

export class IdentityError extends Error {
  constructor(readonly problems: readonly string[]) {
    super(`kgx.json is not valid:\n${problems.map((p) => `  - ${p}`).join('\n')}`);
    this.name = 'IdentityError';
  }
}

const ID = /^[a-z][a-z0-9-]*(\.[a-z0-9][a-z0-9-]*)+$/i;
const VERSION = /^\d+(\.\d+){0,2}(-[0-9a-z.-]+)?$/i;
const EXTENSION = /^[a-z0-9][a-z0-9_+-]*$/;
const MIME = /^[a-z]+\/[a-z0-9][a-z0-9.+_-]*$/i;

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/** A lowercase, dash-separated form of a name for generated ids. */
export function slug(name: string): string {
  return name
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/^@[^/]+\//, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

/** Reads a parsed `kgx.json`, reporting every problem at once. */
export function parseIdentity(json: unknown, defaults: PackageDefaults = {}): AppIdentity {
  const problems: string[] = [];
  if (!isRecord(json)) throw new IdentityError(['the file must hold a JSON object']);
  const known = new Set([
    '$schema',
    'name',
    'shortName',
    'id',
    'version',
    'build',
    'description',
    'creator',
    'copyright',
    'homepage',
    'category',
    'icon',
    'documents',
    'folders',
    'fonts',
  ]);
  for (const key of Object.keys(json)) if (!known.has(key)) problems.push(`unknown field "${key}"`);

  const text = (
    record: Record<string, unknown>,
    key: string,
    where: string,
  ): string | undefined => {
    const value = record[key];
    if (value === undefined) return undefined;
    if (typeof value === 'string' && value.trim()) return value.trim();
    problems.push(`${where}${key} must be a non-empty string`);
    return undefined;
  };

  const author = typeof defaults.author === 'string' ? defaults.author : defaults.author?.name;
  const name = text(json, 'name', '') ?? defaults.name;
  if (!name) problems.push('name is required');
  const id = text(json, 'id', '');
  if (!id) problems.push('id is required, in reverse DNS such as com.example.app');
  else if (!ID.test(id)) problems.push(`id "${id}" must be reverse DNS such as com.example.app`);
  const version = text(json, 'version', '') ?? defaults.version ?? '0.1.0';
  if (!VERSION.test(version)) problems.push(`version "${version}" must look like 1.2.3`);
  else if (
    version
      .split('-')[0]
      ?.split('.')
      .some((part) => Number(part) > 65535)
  ) {
    problems.push(`version "${version}" has a part above 65535, which Windows cannot store`);
  }
  const build = json.build ?? 1;
  if (typeof build !== 'number' || !Number.isInteger(build) || build < 1 || build > 2_100_000_000) {
    problems.push('build must be a whole number from 1');
  }
  const creator = text(json, 'creator', '') ?? author?.replace(/\s*[<(].*$/, '') ?? '';
  const homepage = text(json, 'homepage', '') ?? defaults.homepage;
  if (homepage && !/^https?:\/\//.test(homepage)) problems.push('homepage must be an http(s) URL');
  const category = text(json, 'category', '');
  if (category && !isCategory(category)) problems.push(`category "${category}" is not known`);

  const icon = parseIcon(json.icon, problems);
  const documents = parseList(json.documents, 'documents', problems, (doc, where) =>
    parseDocument(doc, where, id ?? 'com.example.app', problems, text),
  );
  const folders = parseList(json.folders, 'folders', problems, (folder, where) => {
    const folderName = text(folder, 'name', where);
    const folderIcon = text(folder, 'icon', where);
    if (!folderName) problems.push(`${where}name is required`);
    if (!folderIcon) problems.push(`${where}icon is required`);
    return { name: folderName ?? '', icon: folderIcon ?? '' };
  });
  const fonts = parseList(json.fonts, 'fonts', problems, (font, where) =>
    parseFont(font, where, problems, text),
  );

  if (problems.length) throw new IdentityError(problems);
  const appName = name ?? '';
  return {
    name: appName,
    shortName: text(json, 'shortName', '') ?? appName,
    id: id ?? '',
    version,
    build: typeof build === 'number' ? build : 1,
    description: text(json, 'description', '') ?? defaults.description ?? '',
    creator,
    copyright:
      text(json, 'copyright', '') ??
      (creator ? `Copyright © ${new Date().getFullYear()} ${creator}` : ''),
    ...(homepage ? { homepage } : {}),
    ...(category && isCategory(category) ? { category } : {}),
    icon,
    documents,
    folders,
    fonts,
  };
}

function parseIcon(value: unknown, problems: string[]): IconPaths {
  if (value === undefined) return { ...DEFAULT_ICON_PATHS };
  if (typeof value === 'string') return { png: value };
  if (!isRecord(value) || typeof value.png !== 'string') {
    problems.push('icon must be a PNG path or { png, ico?, icns?, linux? }');
    return { ...DEFAULT_ICON_PATHS };
  }
  const linux: Record<number, string> = {};
  if (value.linux !== undefined) {
    if (!isRecord(value.linux)) problems.push('icon.linux must map sizes to PNG paths');
    else {
      for (const [size, path] of Object.entries(value.linux)) {
        if (!/^\d+$/.test(size) || typeof path !== 'string') {
          problems.push(`icon.linux.${size} must be a PNG path under a pixel size`);
        } else linux[Number(size)] = path;
      }
    }
  }
  for (const key of ['ico', 'icns'] as const) {
    if (value[key] !== undefined && typeof value[key] !== 'string')
      problems.push(`icon.${key} must be a path`);
  }
  return {
    png: value.png,
    ...(typeof value.ico === 'string' ? { ico: value.ico } : {}),
    ...(typeof value.icns === 'string' ? { icns: value.icns } : {}),
    ...(Object.keys(linux).length ? { linux } : {}),
  };
}

function parseList<T>(
  value: unknown,
  key: string,
  problems: string[],
  parse: (item: Record<string, unknown>, where: string) => T,
): T[] {
  if (value === undefined) return [];
  if (!Array.isArray(value)) {
    problems.push(`${key} must be a list`);
    return [];
  }
  return value.flatMap((item, i) => {
    if (isRecord(item)) return [parse(item, `${key}[${i}].`)];
    problems.push(`${key}[${i}] must be an object`);
    return [];
  });
}

function parseDocument(
  doc: Record<string, unknown>,
  where: string,
  appId: string,
  problems: string[],
  text: (record: Record<string, unknown>, key: string, where: string) => string | undefined,
): DocumentType {
  const name = text(doc, 'name', where);
  if (!name) problems.push(`${where}name is required`);
  const raw = doc.extensions;
  const extensions = Array.isArray(raw)
    ? raw.map((ext) => (typeof ext === 'string' ? ext.replace(/^\./, '').toLowerCase() : ''))
    : [];
  if (!extensions.length || extensions.some((ext) => !EXTENSION.test(ext))) {
    problems.push(`${where}extensions must list file extensions such as ["myapp"]`);
  }
  const owned = doc.owned ?? true;
  const isPackage = doc.package ?? false;
  if (typeof owned !== 'boolean') problems.push(`${where}owned must be true or false`);
  if (typeof isPackage !== 'boolean') problems.push(`${where}package must be true or false`);
  const role = doc.role ?? 'editor';
  if (role !== 'editor' && role !== 'viewer')
    problems.push(`${where}role must be editor or viewer`);
  const first = extensions[0] ?? 'file';
  const mime =
    text(doc, 'mime', where) ?? `application/x-${slug(appId.split('.').at(-1) ?? first)}-${first}`;
  if (!MIME.test(mime)) problems.push(`${where}mime "${mime}" is not a MIME type`);
  const uti = text(doc, 'uti', where) ?? `${appId}.${first}`;
  if (!ID.test(uti)) problems.push(`${where}uti "${uti}" must be reverse DNS`);
  const icon = text(doc, 'icon', where);
  return {
    name: name ?? '',
    extensions,
    mime,
    uti,
    ...(icon ? { icon } : {}),
    role: role === 'viewer' ? 'viewer' : 'editor',
    package: isPackage === true,
    owned: owned !== false,
  };
}

const FONT_EXT = /\.(ttf|otf|woff2|woff)$/i;
const FONT_STYLES = new Set<FontStyle>(['normal', 'italic', 'oblique']);
const FONT_DISPLAYS = new Set<FontDisplay>(['auto', 'block', 'swap', 'fallback', 'optional']);
const isSafeRelative = (p: string) =>
  !p.startsWith('/') &&
  !/^[A-Za-z]:/.test(p) &&
  !p.split(/[\\/]/).includes('..') &&
  !/[\r\n\0]/.test(p);

function isValidWeight(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= 100 && value <= 900;
}

function parseFont(
  font: Record<string, unknown>,
  where: string,
  problems: string[],
  text: (record: Record<string, unknown>, key: string, where: string) => string | undefined,
): FontFaceSpec {
  const family = text(font, 'family', where);
  if (!family) problems.push(`${where}family is required`);
  else if (/[\r\n\0]/.test(family)) problems.push(`${where}family must not contain line breaks`);

  const file = text(font, 'file', where);
  let format: FontFormat = 'ttf';
  if (!file) {
    problems.push(`${where}file is required`);
  } else {
    const match = FONT_EXT.exec(file);
    if (!isSafeRelative(file))
      problems.push(`${where}file "${file}" must be a relative project path`);
    if (!match) problems.push(`${where}file "${file}" must end in .ttf, .otf, .woff2 or .woff`);
    else format = match[1]!.toLowerCase() as FontFormat;
  }

  let weight: number | readonly [number, number] = 400;
  if (font.weight !== undefined) {
    if (isValidWeight(font.weight)) {
      weight = font.weight;
    } else if (
      Array.isArray(font.weight) &&
      font.weight.length === 2 &&
      isValidWeight(font.weight[0]) &&
      isValidWeight(font.weight[1]) &&
      font.weight[0] <= font.weight[1]
    ) {
      weight = [font.weight[0], font.weight[1]];
    } else {
      problems.push(`${where}weight must be an integer 100-900 or [min, max] range`);
    }
  }

  const rawStyle = font.style ?? 'normal';
  const style: FontStyle =
    typeof rawStyle === 'string' && FONT_STYLES.has(rawStyle as FontStyle)
      ? (rawStyle as FontStyle)
      : 'normal';
  if (typeof rawStyle !== 'string' || !FONT_STYLES.has(rawStyle as FontStyle)) {
    problems.push(`${where}style must be normal, italic or oblique`);
  }

  const rawDisplay = font.display ?? 'swap';
  const display: FontDisplay =
    typeof rawDisplay === 'string' && FONT_DISPLAYS.has(rawDisplay as FontDisplay)
      ? (rawDisplay as FontDisplay)
      : 'swap';
  if (typeof rawDisplay !== 'string' || !FONT_DISPLAYS.has(rawDisplay as FontDisplay)) {
    problems.push(`${where}display must be auto, block, swap, fallback or optional`);
  }

  return { family: family ?? '', file: file ?? '', format, weight, style, display };
}
