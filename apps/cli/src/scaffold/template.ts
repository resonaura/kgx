/* SPDX-License-Identifier: Apache-2.0. */
import { existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

/** Templates live beside `src` and `dist`, so this resolves from either. */
export const TEMPLATES_ROOT = fileURLToPath(new URL('../../templates/', import.meta.url));

/** Names npm would drop from, or misread in, a published package; restored when writing. */
const RENAMES: Readonly<Record<string, string>> = {
  _gitignore: '.gitignore',
  _npmrc: '.npmrc',
  '_package.json': 'package.json',
};

export type TemplateLayer =
  | string
  | {
      readonly dir: string;
      /** Optional subdirectory prefix inside the generated project. */
      readonly into?: string;
      /** Include only these relative paths from `dir`. */
      readonly only?: readonly string[];
      /** Omit these relative paths from `dir`. */
      readonly exclude?: readonly string[];
    };

export interface TemplateInfo {
  readonly summary: string;
  /** Directories under `templates/`, applied in order; a later layer replaces earlier files. */
  readonly layers: readonly TemplateLayer[];
  /** The script to run after installing. */
  readonly start: string;
}

export const PLATFORMS = ['web', 'desktop', 'mobile'] as const;
export type PlatformTarget = (typeof PLATFORMS)[number];

export function isPlatformTarget(value: string): value is PlatformTarget {
  return (PLATFORMS as readonly string[]).includes(value);
}

export const TEMPLATES = {
  web: {
    summary: 'React in the browser with Vite and the DOM renderer',
    layers: ['shared', 'web'],
    start: 'dev',
  },
  desktop: {
    summary: 'A native window drawn by the KazumiGX engine, run and compiled with Bun',
    layers: ['shared', 'desktop'],
    start: 'dev',
  },
  mobile: {
    summary: 'iOS and Android with Expo and the React Native renderer',
    layers: ['shared', 'mobile'],
    start: 'dev',
  },
  cross: {
    summary: 'One workspace with shared app/ plus web/, desktop/ and mobile/ targets',
    layers: [
      { dir: 'shared', exclude: ['src/app.tsx'] },
      { dir: 'shared', only: ['src/app.tsx'], into: 'app' },
      'cross',
    ],
    start: 'dev',
  },
  empty: {
    summary: 'KGX dependencies and the shared app, no target yet',
    layers: ['shared', 'empty'],
    start: 'typecheck',
  },
} as const satisfies Record<string, TemplateInfo>;

export type TemplateName = keyof typeof TEMPLATES;

export function isTemplateName(value: string): value is TemplateName {
  return Object.hasOwn(TEMPLATES, value);
}

export interface TemplateValues {
  /** npm package name of the new project. */
  readonly name: string;
  /** Exact version every `@kgx/*` dependency gets. */
  readonly kgxVersion: string;
}

export interface PlannedFile {
  /** Path relative to the project root, with `/` separators. */
  readonly path: string;
  /** Text with the values filled in, or the bytes of a binary file as they are. */
  readonly contents: string | Uint8Array;
}

/** Files copied byte for byte, never filled. */
const BINARY = /\.(png|ico|icns)$/i;

/** The name people see, from a package name: `@me/my-app` gives `My App`. */
export function appTitle(name: string): string {
  return name
    .replace(/^@[^/]+\//, '')
    .split(/[-_.]+/)
    .filter(Boolean)
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(' ');
}

/** A placeholder reverse-DNS id the owner replaces with their own domain. */
export function appId(name: string): string {
  const slug = name
    .replace(/^@[^/]+\//, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return `com.example.${slug || 'app'}`;
}

function walk(dir: string, root: string, out: Map<string, string>): void {
  for (const entry of readdirSync(dir).sort()) {
    const full = join(dir, entry);
    if (statSync(full).isDirectory()) {
      walk(full, root, out);
      continue;
    }
    const parts = relative(root, full).split(sep);
    const last = parts.length - 1;
    parts[last] = RENAMES[parts[last] ?? ''] ?? parts[last] ?? '';
    out.set(parts.join('/'), full);
  }
}

function fill(text: string, values: TemplateValues): string {
  return text
    .replaceAll('__KGX_NAME__', values.name)
    .replaceAll('__KGX_TITLE__', appTitle(values.name))
    .replaceAll('__KGX_ID__', appId(values.name))
    .replaceAll('__KGX_VERSION__', values.kgxVersion);
}

function applyLayer(layer: TemplateLayer, root: string, sources: Map<string, string>): void {
  const spec = typeof layer === 'string' ? { dir: layer } : layer;
  const local = new Map<string, string>();
  const base = join(root, spec.dir);
  walk(base, base, local);
  for (const [path, source] of local) {
    if (spec.only && !spec.only.includes(path)) continue;
    if (spec.exclude && spec.exclude.includes(path)) continue;
    sources.set(spec.into ? `${spec.into}/${path}` : path, source);
  }
}

function materialize(sources: Map<string, string>, values: TemplateValues): PlannedFile[] {
  return [...sources.keys()].sort().map((path) => {
    const source = sources.get(path) ?? '';
    return {
      path,
      contents: BINARY.test(path)
        ? new Uint8Array(readFileSync(source))
        : fill(readFileSync(source, 'utf8'), values),
    };
  });
}

/** Every file a template writes, in path order, with its values filled in. */
export function planTemplate(
  template: TemplateName,
  values: TemplateValues,
  root: string = TEMPLATES_ROOT,
): PlannedFile[] {
  const sources = new Map<string, string>();
  for (const layer of TEMPLATES[template].layers) applyLayer(layer, root, sources);
  return materialize(sources, values);
}

/** Files for one target directory (`web/`, `desktop/`, or `mobile/`) in a `cross` workspace. */
export function planPlatformFiles(
  platform: PlatformTarget,
  values: TemplateValues,
  root: string = TEMPLATES_ROOT,
): PlannedFile[] {
  const sources = new Map<string, string>();
  applyLayer({ dir: `cross/${platform}`, into: platform }, root, sources);
  return materialize(sources, values);
}

/** Files for the shared `app/` package (`app/package.json`, `app/tsconfig.json`) in a `cross` workspace. */
export function planCrossAppFiles(
  values: TemplateValues,
  root: string = TEMPLATES_ROOT,
): PlannedFile[] {
  const sources = new Map<string, string>();
  applyLayer({ dir: 'cross/app', into: 'app' }, root, sources);
  return materialize(sources, values);
}

/** Files of `plan` that already exist under `target`. */
export function collisions(target: string, plan: readonly PlannedFile[]): string[] {
  return plan.filter(({ path }) => existsSync(join(target, path))).map(({ path }) => path);
}

/**
 * Writes `plan` under `target`. Refuses before writing anything when a file already exists, so a
 * project is never half-overwritten.
 */
export function writePlan(target: string, plan: readonly PlannedFile[]): void {
  const taken = collisions(target, plan);
  if (taken.length) throw new Error(`Refusing to overwrite: ${taken.join(', ')}`);
  for (const { path, contents } of plan) {
    const file = resolve(target, path);
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, contents, { flag: 'wx' });
  }
}
