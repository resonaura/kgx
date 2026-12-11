/* SPDX-License-Identifier: Apache-2.0. */
import { existsSync, readFileSync, readdirSync, realpathSync, statSync } from 'node:fs';
import { dirname, extname, join, resolve } from 'node:path';
import {
  allPlatformSuffixes,
  operatingSystemOf,
  platformSuffixes,
  type Target,
} from '../target.js';

/** Source extensions a platform file may have, in lookup order. */
export const SOURCE_EXTENSIONS = ['.tsx', '.ts', '.jsx', '.js', '.mts', '.mjs'] as const;

export interface FileProbe {
  isFile(path: string): boolean;
  isDirectory(path: string): boolean;
}

/** A path that is absent, or runs through a file (`kgx.json/index.ts`): neither file nor folder. */
const isAbsent = (error: unknown): boolean =>
  error instanceof Error &&
  'code' in error &&
  (error.code === 'ENOENT' || error.code === 'ENOTDIR');

function stat(path: string) {
  try {
    return statSync(path);
  } catch (error) {
    // Absent paths are answered as such; any other failure (permissions, I/O) is reported.
    if (isAbsent(error)) return undefined;
    throw error;
  }
}

const disk: FileProbe = {
  isFile: (path) => stat(path)?.isFile() ?? false,
  isDirectory: (path) => stat(path)?.isDirectory() ?? false,
};

/**
 * Resolves a relative import to the most specific platform file for `target`, such as
 * `./camera` to `camera.macos.ts`. Returns undefined when no platform file exists, so the
 * bundler resolves the base file (and index files, packages, assets) its own way.
 *
 * `.js` in a specifier stands for any source extension, as in TypeScript ESM. A platform file
 * that imports its own base (`camera.macos.ts` importing `./camera`) is an error, as it is in
 * TypeScript and Metro, where that import resolves to the file itself.
 */
export function resolvePlatformFile(
  specifier: string,
  importer: string,
  target: Target,
  probe: FileProbe = disk,
): string | undefined {
  if (!specifier.startsWith('./') && !specifier.startsWith('../')) return undefined;
  const importerFile = importer.split('?')[0] ?? importer;
  const absolute = resolve(dirname(importerFile), specifier);
  const extension = extname(absolute);
  const known = (SOURCE_EXTENSIONS as readonly string[]).includes(extension);
  const stem = known ? absolute.slice(0, -extension.length) : absolute;
  const extensions = known
    ? [extension, ...SOURCE_EXTENSIONS.filter((item) => item !== extension)]
    : SOURCE_EXTENSIONS;
  const variant = (base: string): string | undefined => {
    for (const suffix of platformSuffixes(target)) {
      for (const candidateExtension of extensions) {
        const candidate = base + suffix + candidateExtension;
        if (!probe.isFile(candidate)) continue;
        if (suffix === '') return undefined;
        if (candidate === importerFile) throw new Error(selfImportMessage(importerFile, specifier));
        return candidate;
      }
    }
    return undefined;
  };
  const file = variant(stem);
  if (file || known) return file;
  // As in TypeScript and Metro, a file beside the folder wins; otherwise `./camera` may name
  // `camera/index.ts`, whose platform files are `camera/index.macos.ts` and so on.
  if (!probe.isDirectory(stem) || SOURCE_EXTENSIONS.some((item) => probe.isFile(stem + item))) {
    return undefined;
  }
  return variant(join(stem, 'index'));
}

export function selfImportMessage(file: string, specifier: string): string {
  return (
    `${file} imports "${specifier}", which resolves to itself on this platform. A platform file ` +
    'cannot import its own base; move the shared code into a module of its own.'
  );
}

// `from './x'`, `import './x'`, `import('./x')`, `require('./x')`: relative specifiers only.
const RELATIVE_IMPORT = /\b(?:from|import|require)\s*\(?\s*(['"])(\.{1,2}\/[^'"\n]*)\1/g;
const SOURCE_EXTENSION = /\.(?:[mc]?[jt]sx?)$/;

/**
 * Imports in a platform file that name its own base, found by scanning its relative import and
 * export-from specifiers (a text scan: a specifier inside a comment also counts).
 */
export function selfImports(
  file: string,
  base: string,
  source: string = readFileSync(file, 'utf8'),
): Array<{ readonly line: number; readonly specifier: string }> {
  const baseStem = base.replace(SOURCE_EXTENSION, '');
  const found: Array<{ line: number; specifier: string }> = [];
  for (const match of source.matchAll(RELATIVE_IMPORT)) {
    const specifier = match[2] ?? '';
    if (resolve(dirname(file), specifier).replace(SOURCE_EXTENSION, '') !== baseStem) continue;
    found.push({ line: source.slice(0, match.index).split('\n').length, specifier });
  }
  return found;
}

/** The OS this process runs on, as a native-engine target. */
export function hostTarget(nodePlatform: string = process.platform): Target {
  const os = operatingSystemOf(nodePlatform);
  if (!os) throw new Error(`KazumiGX does not target the "${nodePlatform}" platform.`);
  return { os, engine: 'native' };
}

/** A platform file found in a project, with its base file when one exists. */
export interface PlatformFile {
  readonly file: string;
  /** `.macos`, `.windows.legacy`, … */
  readonly suffix: string;
  readonly base: string | undefined;
}

const SKIPPED_DIRECTORIES = new Set(['node_modules', 'dist', 'build', 'out']);
// Longest first, so `camera.macos.electron.ts` is read as `.macos.electron`, not `.electron`.
const SUFFIXES_LONGEST_FIRST = [...allPlatformSuffixes()].sort((a, b) => b.length - a.length);

/** Finds every platform file under the given directories (skipping dependencies and output). */
export function findPlatformFiles(
  directories: readonly string[],
  probe: FileProbe = disk,
): PlatformFile[] {
  const found: PlatformFile[] = [];
  const visit = (directory: string): void => {
    for (const entry of readdirSync(directory, { withFileTypes: true })) {
      if (entry.name.startsWith('.')) continue;
      const path = join(directory, entry.name);
      if (entry.isDirectory()) {
        if (!SKIPPED_DIRECTORIES.has(entry.name)) visit(path);
        continue;
      }
      const extension = extname(entry.name);
      if (!(SOURCE_EXTENSIONS as readonly string[]).includes(extension)) continue;
      const name = path.slice(0, -extension.length);
      const suffix = SUFFIXES_LONGEST_FIRST.find((item) => name.endsWith(item));
      if (!suffix || entry.name.endsWith('.d.ts')) continue;
      const stem = name.slice(0, -suffix.length);
      const base = [extension, ...SOURCE_EXTENSIONS]
        .map((item) => stem + item)
        .find((candidate) => probe.isFile(candidate));
      found.push({ file: path, suffix, base });
    }
  };
  for (const directory of directories) {
    // A project may lack one of the conventional directories; an unreadable one is an error.
    // Real paths, as bundlers report them (macOS /var is /private/var).
    if (existsSync(directory)) visit(realpathSync(resolve(directory)));
  }
  return found.sort((a, b) => a.file.localeCompare(b.file));
}
