/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { mkdir, open, readFile, rename, stat, writeFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { basename, join } from 'node:path';
import { kindOf, takes, type AppInfo } from '@kgx/yuzu-host';
import type { Opening } from '@kgx/yuzu-files';
import { dataFolders, orNothing, type Env } from '@kgx/yuzu-registry/node';

const DEFAULTS = 'Default Applications';
const ADDED = 'Added Associations';
const REMOVED = 'Removed Associations';
const UNKNOWN = 'application/octet-stream';
/** So much of a file tells whether it is a text. */
const HEAD = 1024;

interface Glob {
  readonly type: string;
  readonly weight: number;
  readonly pattern: string;
  readonly test: (name: string) => boolean;
}

/** A pattern for names as shells have them: `*.[jJ]pg`. */
export function matcherOf(pattern: string, exact = false): (name: string) => boolean {
  const source = pattern
    .replace(/[.+^${}()|\\]/g, '\\$&')
    .replaceAll('*', '.*')
    .replaceAll('?', '.')
    .replaceAll('[!', '[^');
  try {
    const matcher = new RegExp(`^${source}$`, exact ? 's' : 'is');
    return (name) => matcher.test(name);
  } catch {
    // Half a bracket is a bracket.
    return (name) => name === pattern;
  }
}

/** Reads `mime/globs2`: `50:image/png:*.png`. */
export function parseGlobs(text: string): readonly Glob[] {
  return text.split('\n').flatMap((line): readonly Glob[] => {
    if (line.startsWith('#')) return [];
    const [weight, type, pattern, flags = ''] = line.split(':');
    if (!type || !pattern || pattern === '__NOGLOBS__') return [];
    const test = matcherOf(pattern, flags.split(',').includes('cs'));
    return [{ type, weight: Number(weight), pattern, test }];
  });
}

type Groups = ReadonlyMap<string, ReadonlyMap<string, readonly string[]>>;

/** Reads `mimeapps.list`, without the endings of the names of programs. */
export function parseChoices(text: string): Groups {
  const groups = new Map<string, Map<string, readonly string[]>>();
  let group: Map<string, readonly string[]> | undefined;
  for (const line of text.split(/\r?\n/)) {
    const title = /^\[(.+)\]\s*$/.exec(line)?.[1];
    if (title !== undefined) {
      group = groups.get(title) ?? new Map();
      groups.set(title, group);
      continue;
    }
    const at = line.indexOf('=');
    if (at <= 0 || line.startsWith('#')) continue;
    const apps = line.slice(at + 1).split(';');
    group?.set(
      line.slice(0, at).trim(),
      apps.map((app) => app.trim().replace(/\.desktop$/, '')).filter(Boolean),
    );
  }
  return groups;
}

/** Sets one line of a file with groups, or takes it out, and leaves all others as they are. */
export function withLine(text: string, title: string, key: string, value?: string): string {
  const lines = text === '' ? [] : text.replace(/\n$/, '').split('\n');
  const start = lines.findIndex((line) => line.trim() === `[${title}]`);
  const line = `${key}=${value ?? ''}`;
  if (start < 0) {
    if (value === undefined) return text;
    return `${[...lines, ...(lines.length > 0 ? [''] : []), `[${title}]`, line].join('\n')}\n`;
  }
  const after = lines.findIndex((other, index) => index > start && other.startsWith('['));
  const end = after < 0 ? lines.length : after;
  const at = lines.findIndex(
    (other, index) => index > start && index < end && other.split('=')[0]?.trim() === key,
  );
  const put = value === undefined ? [] : [line];
  if (at >= 0) lines.splice(at, 1, ...put);
  else lines.splice(start + 1, 0, ...put);
  return `${lines.join('\n')}\n`;
}

/** A file without a known ending is a text or it is not. Only the start of it is read. */
async function lookInto(path: string): Promise<string> {
  // Whoever opens a pipe waits until somebody writes into it.
  if ((await orNothing(stat(path)))?.isFile() !== true) return UNKNOWN;
  const file = await orNothing(open(path, 'r'));
  if (!file) return UNKNOWN;
  try {
    const { buffer, bytesRead } = await file.read(Buffer.alloc(HEAD), 0, HEAD, 0);
    const head = buffer.subarray(0, bytesRead);
    if (head.includes(0)) return UNKNOWN;
    // The last letter may be cut in two, which `stream` allows.
    new TextDecoder('utf-8', { fatal: true }).decode(head, { stream: true });
    return 'text/plain';
  } catch (error) {
    if (error instanceof TypeError) return UNKNOWN;
    throw error;
  } finally {
    await file.close();
  }
}

/** The patterns of names that each of these kinds has; `image/*` has those of all pictures. */
export async function patternsOf(
  env: Env,
  kinds: readonly string[],
): Promise<ReadonlyMap<string, readonly string[]>> {
  if (kinds.length === 0) return new Map();
  const lists = await Promise.all(
    dataFolders(env).map((folder) => orNothing(readFile(join(folder, 'mime/globs2'), 'utf8'))),
  );
  const globs = parseGlobs(lists.join('\n'));
  return new Map(
    kinds.map((kind) => [
      kind,
      globs.filter(({ type }) => takes(kind, type)).map(({ pattern }) => pattern),
    ]),
  );
}

export interface OpeningOptions {
  readonly env: Env;
  /** Those that are there now. */
  readonly apps: () => readonly AppInfo[];
  readonly launch: (app: string, files: readonly string[]) => Promise<void>;
}

/**
 * Which program opens what, by the files that all desktops of this computer share: the kinds of
 * `shared-mime-info`, and the choices of the person in `mimeapps.list`.
 */
export function openAssociations({ env, apps, launch }: OpeningOptions): Opening {
  const folders = dataFolders(env);
  const config = env.XDG_CONFIG_HOME || join(env.HOME ?? homedir(), '.config');
  const own = join(config, 'mimeapps.list');
  const shared = (env.XDG_CONFIG_DIRS || '/etc/xdg').split(':');
  const lists = [
    own,
    ...shared.map((folder) => join(folder, 'mimeapps.list')),
    ...folders.map((folder) => join(folder, 'applications/mimeapps.list')),
  ];
  const find = (id: string): AppInfo | undefined => apps().find((app) => app.id === id);
  const readAll = async (file: string): Promise<string> =>
    (
      await Promise.all(
        folders.map((folder) => orNothing(readFile(join(folder, 'mime', file), 'utf8'))),
      )
    ).join('\n');
  const globs = readAll('globs2').then((text) => {
    const all = parseGlobs(text).toSorted(
      (a, b) => b.weight - a.weight || b.pattern.length - a.pattern.length,
    );
    // Most patterns are an ending, and a folder may have thousands of files.
    const endings = new Map<string, Glob>();
    const others: Glob[] = [];
    for (const glob of all) {
      const ending = /^\*(\.[^.*?[\]]+)$/.exec(glob.pattern)?.[1]?.toLowerCase();
      if (ending === undefined) others.push(glob);
      else if (!endings.has(ending)) endings.set(ending, glob);
    }
    return { endings, others };
  });
  const parents = readAll('subclasses').then((text) => {
    const all = new Map<string, readonly string[]>();
    for (const line of text.split('\n')) {
      const [type, parent] = line.split(' ');
      if (type && parent) all.set(type, [...(all.get(type) ?? []), parent]);
    }
    return all;
  });
  /** A Python file is a text as well, so what opens texts opens it. */
  const wayUp = async (type: string): Promise<readonly string[]> => {
    const above = await parents;
    const way = [type];
    for (const step of way)
      way.push(...(above.get(step) ?? []).filter((parent) => !way.includes(parent)));
    if (type.startsWith('text/') && !way.includes('text/plain')) way.push('text/plain');
    return way;
  };
  let last = Promise.resolve();
  const change = async (type: string, app: string | undefined): Promise<void> => {
    const before = (await orNothing(readFile(own, 'utf8'))) ?? '';
    const value = app === undefined ? undefined : `${app}.desktop;`;
    let text = withLine(before, DEFAULTS, type, value);
    if (app !== undefined) {
      const added = parseChoices(before).get(ADDED)?.get(type) ?? [];
      const all = [app, ...added.filter((id) => id !== app)];
      text = withLine(text, ADDED, type, all.map((id) => `${id}.desktop;`).join(''));
    }
    await mkdir(config, { recursive: true });
    await writeFile(`${own}.new`, text);
    await rename(`${own}.new`, own);
  };
  return {
    support: { supported: true },
    list: async () => apps(),
    open: (id, files = []) => launch(id, files),
    typeOf: async (path) => {
      const name = basename(path);
      const lower = name.toLowerCase();
      if (lower.endsWith('.exe')) return 'application/x-ms-dos-executable';
      if (lower.endsWith('.msi')) return 'application/x-msi';
      const { endings, others } = await globs;
      const by = endings.get(name.slice(name.lastIndexOf('.')).toLowerCase());
      // `*.tar.gz` says more than `*.gz`.
      const longer = others.find(
        ({ weight, pattern, test }) =>
          (!by ||
            weight > by.weight ||
            (weight === by.weight && pattern.length > by.pattern.length)) &&
          test(name),
      );
      const found = longer?.type ?? by?.type ?? kindOf(path);
      return found === UNKNOWN ? lookInto(path) : found;
    },
    appsFor: async (type) => {
      const choices = (
        await Promise.all(lists.map((list) => orNothing(readFile(list, 'utf8'))))
      ).map((text) => parseChoices(text ?? ''));
      const listed = (title: string, kind: string): readonly string[] =>
        choices.flatMap((groups) => groups.get(title)?.get(kind) ?? []);
      const ids = new Set<string>();
      for (const kind of await wayUp(type)) {
        const removed = new Set(listed(REMOVED, kind));
        const able = [
          ...listed(DEFAULTS, kind),
          ...[
            ...listed(ADDED, kind),
            ...apps()
              .filter(({ opens }) => opens.some((one) => takes(one, kind)))
              .map(({ id }) => id),
          ].filter((id) => !removed.has(id)),
        ];
        for (const id of able) ids.add(id);
      }
      return [...ids].flatMap((id) => find(id) ?? []);
    },
    choose: (type, app) => {
      if (app !== undefined && !find(app))
        return Promise.reject(new Error(`There is no program ${app}.`));
      const step = last.then(() => change(type, app));
      last = step.catch(() => undefined);
      return step;
    },
  };
}
