/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { readdir, realpath, stat } from 'node:fs/promises';
import { basename, join } from 'node:path';
import { isForeign, quoted, type Program } from '../program.js';
import { findBundles, readBundle, type Bundle, type FoundBundles } from './bundle.js';
import { findEntries } from './entries.js';
import { homeOf, orNothing, type Env } from './folders.js';
import { isImage, readImage } from './image.js';
import { stage, TakenError } from './install.js';
import { Keep, printOf, sizeOf } from './keep.js';
import { readStranger } from './stranger.js';
import { Watch } from './watch.js';

/** Removes what another program installed, and asks for the rights to do so itself. */
export interface PackageBackend {
  remove(program: Program): Promise<void>;
}

export interface RegistryState {
  /** By name. Each has another id. */
  readonly programs: readonly Program[];
  /** Those of the person that are made for another system, by name. */
  readonly strangers: readonly Program[];
  /** One that cannot be read does not hide the others. */
  readonly broken: FoundBundles['broken'];
}

export interface RegistryOptions {
  readonly env: Env;
  /** The bundles that are a part of the system. */
  readonly system: string;
  /** Folders like those of the system with entries that are a part of it too. */
  readonly share?: readonly string[];
  /** What can be made anew: sizes, and the insides of images. */
  readonly cache: string;
  /** Where it is written which programs may start. */
  readonly trusted: string;
  readonly trash: (path: string) => Promise<void>;
  readonly backends?: { readonly flatpak?: PackageBackend; readonly package?: PackageBackend };
  readonly report: (message: string) => void;
}

export interface Registry {
  readonly state: () => RegistryState;
  readonly subscribe: (listener: () => void) => () => void;
  /** Looks again now, without waiting for the disk to tell. */
  readonly refresh: () => Promise<void>;
  /** The folder of the person's own programs. */
  readonly folder: string;
  /** A bundle or an image that lies anywhere, also one for another system. */
  readonly look: (path: string) => Promise<Program>;
  /** The same, but it fails for what cannot start here. */
  readonly at: (path: string) => Promise<Program>;
  /** Installs a copy. Fails with a `TakenError` when it is there and is not to be replaced. */
  readonly install: (path: string, how?: { readonly replace?: boolean }) => Promise<Program>;
  readonly remove: (id: string) => Promise<void>;
  /** Whether it may start: a program from elsewhere only once the person has said so. */
  readonly trusts: (program: Program) => Promise<boolean>;
  readonly trust: (program: Program) => Promise<void>;
  /** Resolves once nothing is read or written any more. */
  readonly close: () => Promise<void>;
}

/** One change of the disk is told in several events. */
const SETTLE_MS = 250;
/** A bundle that is broken may be one that somebody still copies. */
const AGAIN_MS = 1500;
const MOST_AGAIN = 6;

type Found = Omit<Program, 'removable'>;

async function programOf(
  { path, icon, main, manifest }: Bundle,
  origin: 'system' | 'bundle',
): Promise<Found> {
  const { mtimeMs } = await stat(main);
  return {
    id: manifest.id,
    name: manifest.name,
    version: manifest.version,
    keywords: manifest.keywords,
    categories: manifest.categories,
    types: manifest.opens,
    exec: `yuzu-host ${quoted(path)} %F`,
    ...(icon === undefined ? {} : { icon }),
    terminal: false,
    path,
    origin,
    manifest,
    modified: mtimeMs,
  };
}

/** All programs of this computer from all places, and one list of them for everybody. */
export async function openRegistry(options: RegistryOptions): Promise<Registry> {
  const { env, system, share = [], cache, trash, backends = {}, report } = options;
  // The home may be a link itself, and bundles tell their real place.
  const home = homeOf(env);
  const folder = join((await orNothing(realpath(home))) ?? home, 'Applications');
  const listeners = new Set<() => void>();
  const sizes = new Keep(join(cache, 'sizes.json'));
  const trusted = new Keep(options.trusted);
  let now: RegistryState = { programs: [], strangers: [], broken: [] };
  let closed = false;
  let again = 0;
  const timers = new Set<ReturnType<typeof setTimeout>>();
  const after = (wait: number, act: () => void): void => {
    const timer = setTimeout(() => {
      timers.delete(timer);
      act();
    }, wait);
    timers.add(timer);
  };
  const tell = (error: unknown): void => report(`The programs: ${String(error)}`);
  const whole = (found: Found): Program => ({
    ...found,
    removable:
      found.origin === 'bundle' ||
      found.origin === 'image' ||
      found.origin === 'entry' ||
      (found.origin === 'flatpak' && backends.flatpak !== undefined) ||
      (found.origin === 'package' && backends.package !== undefined),
  });
  const set = (next: RegistryState): void => {
    if (closed || JSON.stringify(next) === JSON.stringify(now)) return;
    now = next;
    for (const listener of listeners) listener();
  };

  const images = async (): Promise<readonly Found[]> => {
    const names = ((await orNothing(readdir(folder))) ?? []).filter(isImage).toSorted();
    const found: Found[] = [];
    for (const name of names) {
      try {
        found.push(await readImage(join(folder, name), { env, cache, report }));
      } catch (error) {
        report(`${name}: ${String(error)}`);
      }
    }
    return found;
  };

  let counting = Promise.resolve();
  const count = (): void => {
    counting = counting
      .then(async () => {
        for (const one of [...now.programs, ...now.strangers]) {
          const { path, modified, manifest, elsewhere, size } = one;
          if (closed) return;
          if ((!manifest && elsewhere !== true) || size !== undefined) continue;
          const known = await sizes.get(path);
          const [time, bytes] = (known ?? '').split(' ');
          let next = Number(bytes);
          if (known === undefined || time !== String(modified)) {
            next = await sizeOf(path);
            await sizes.set(path, `${modified} ${next}`);
          }
          const sized = (all: readonly Program[]): readonly Program[] =>
            all.map((other) =>
              other.path === path && other.modified === modified ? { ...other, size: next } : other,
            );
          set({ ...now, programs: sized(now.programs), strangers: sized(now.strangers) });
        }
      })
      .catch(tell);
  };

  const read = async (): Promise<void> => {
    const [parts, own, pictures, entries] = await Promise.all([
      findBundles(system),
      findBundles(folder),
      images(),
      findEntries(env, share),
    ]);
    const all = [
      ...(await Promise.all(parts.bundles.map((bundle) => programOf(bundle, 'system')))),
      ...entries.programs.filter(({ origin }) => origin === 'system'),
      ...(await Promise.all(own.bundles.map((bundle) => programOf(bundle, 'bundle')))),
      ...pictures,
      ...entries.programs,
    ];
    // Nothing from elsewhere takes the name of a part of the system.
    const byId = new Map<string, Program>();
    for (const found of all) if (!byId.has(found.id)) byId.set(found.id, whole(found));
    const strangers: Program[] = [];
    const broken: { readonly path: string; readonly reason: string }[] = [];
    for (const one of own.broken) {
      const stranger = await readStranger(one.path, cache);
      if (stranger) strangers.push(whole(stranger));
      else broken.push(one);
    }
    const sized = new Map(
      [...now.programs, ...now.strangers].map((one) => [`${one.path} ${one.modified}`, one.size]),
    );
    const inOrder = (all: Iterable<Program>): readonly Program[] =>
      [...all]
        .map((one) => {
          const size = one.size ?? sized.get(`${one.path} ${one.modified}`);
          return size === undefined ? one : { ...one, size };
        })
        .toSorted((a, b) => a.name.localeCompare(b.name));
    const [programs, others] = [inOrder(byId.values()), inOrder(strangers)];
    if (closed) return;
    // What came between the look and the watch is seen by one more look.
    if (watcher.set([system, folder, ...entries.folders])) soon();
    if (broken.length === 0) again = 0;
    else if (again < MOST_AGAIN) {
      again += 1;
      after(AGAIN_MS, () => void refresh().catch(tell));
    }
    set({ programs, strangers: others, broken: [...parts.broken, ...broken] });
    count();
  };

  let running: Promise<void> | undefined;
  let next: Promise<void> | undefined;
  /** One look at a time; what is asked for during one gets the look after it. */
  const refresh = (): Promise<void> => {
    if (closed) return Promise.resolve();
    if (running) {
      next ??= running
        .catch(() => undefined)
        .then(() => {
          next = undefined;
          return refresh();
        });
      return next;
    }
    running = read().finally(() => {
      running = undefined;
    });
    return running;
  };
  let settling = false;
  const soon = (): void => {
    if (settling || closed) return;
    settling = true;
    after(SETTLE_MS, () => {
      settling = false;
      refresh().catch(tell);
    });
  };
  const watcher = new Watch(soon, report);

  const look = async (path: string): Promise<Program> => {
    if (isImage(path)) return whole(await readImage(path, { env, cache, report }));
    const stranger = await readStranger(path, cache);
    return whole(stranger ?? (await programOf(await readBundle(path), 'bundle')));
  };
  const at = async (path: string): Promise<Program> => {
    const program = await look(path);
    if (program.elsewhere === true)
      throw new Error(`“${program.name}” is made for another system and does not start here.`);
    return program;
  };
  const find = (id: string): Program => {
    const program = [...now.programs, ...now.strangers].find((one) => one.id === id);
    if (!program) throw new Error('This program is not there any more.');
    return program;
  };

  await refresh();
  return {
    folder,
    state: () => now,
    subscribe: (listener) => {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
    refresh,
    look,
    at,
    install: async (from, { replace = false } = {}) => {
      const staged = await stage(from, folder);
      try {
        const made = await look(staged.path);
        await refresh();
        const goal = join(folder, basename(staged.path));
        const old =
          made.elsewhere === true
            ? now.strangers.find(({ path }) => path === goal)
            : now.programs.find(({ id }) => id === made.id);
        if (old?.origin === 'system')
          throw new Error(`“${made.name}” has the name of a part of the system.`);
        if (old && isForeign(old)) {
          if (!replace) throw new TakenError(`“${old.name}” is there already.`);
          await trash(old.path);
        }
        const path = await staged.settle();
        await refresh();
        return (
          [...now.programs, ...now.strangers].find((one) => one.path === path) ?? (await look(path))
        );
      } finally {
        await staged.drop();
      }
    },
    remove: async (id) => {
      const program = find(id);
      const { origin } = program;
      if (!program.removable) throw new Error(`“${program.name}” cannot be removed.`);
      if (origin === 'flatpak' || origin === 'package') await backends[origin]?.remove(program);
      else await trash(program.path);
      await refresh();
    },
    trusts: async (program) =>
      !isForeign(program) || (await trusted.get(program.path)) === (await printOf(program)),
    trust: async (program) => trusted.set(program.path, await printOf(program)),
    close: async () => {
      closed = true;
      watcher.close();
      for (const timer of timers) clearTimeout(timer);
      listeners.clear();
      await Promise.allSettled([running, next, counting]);
    },
  };
}
