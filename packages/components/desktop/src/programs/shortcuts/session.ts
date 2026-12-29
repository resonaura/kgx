/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { createValue } from '../../core/value.js';
import { say } from '../../locale/messages.js';
import { phraseWords, type Said, type Tell } from '../../locale/phrase.js';
import { systemLocale } from '../../locale/system.js';
import { actionOf } from './actions/index.js';
import { fileOf, readJson, type Content } from './engine/items.js';
import { runShortcut, saidOf } from './engine/run.js';
import { Haus, type Thing } from './haus.js';
import type { Choice, ShortcutsHost } from './host.js';
import {
  added,
  changed,
  folderOf,
  noted,
  removed,
  shownIn,
  twin,
  withoutFolder,
  type Place,
} from './library/change.js';
import { install, type Template } from './library/gallery.js';
import { newSteps, placed, sound, type Steps } from './library/steps.js';
import { readShortcut, type ShortcutsStore } from './library/store.js';
import {
  newId,
  type Automation,
  type Library,
  type RunRecord,
  type Shortcut,
} from './library/types.js';

export type ShortcutsDialog =
  | { readonly kind: 'folder'; readonly folder: string | null; readonly move?: string }
  | { readonly kind: 'remove'; readonly shortcut: string }
  | { readonly kind: 'remove-folder'; readonly folder: string }
  | { readonly kind: 'rename'; readonly shortcut: string }
  | { readonly kind: 'automation'; readonly automation: string | null }
  | { readonly kind: 'look'; readonly shortcut: string }
  | { readonly kind: 'settings' };

/** A shortcut that runs, or what came of the last time. */
export interface Going {
  readonly state: 'running' | 'completed' | 'failed' | 'cancelled';
  /** From 0 to 1. */
  readonly share: number;
  readonly step: string | null;
  readonly output: Content;
  readonly results: ReadonlyMap<string, Content>;
  readonly problem?: Said;
}

export interface ShortcutsLook {
  readonly place: Place;
  /** The shortcut in the editor. */
  readonly open: string | null;
  readonly chosen: string | null;
  readonly query: string;
  readonly searching: number;
  readonly dialog: ShortcutsDialog | null;
  readonly trouble: Said | null;
  readonly going: ReadonlyMap<string, Going>;
  readonly panel: 'actions' | 'details';
  readonly find: string;
  readonly scenes: readonly Choice[];
  readonly things: readonly Thing[];
}

export interface RunWish {
  readonly input?: Content;
  readonly by?: RunRecord['by'];
}
const MOST_UNDO = 100;
const FILE = 'yuzu.shortcut.v1';

/** What the person does in Shortcuts, and every shortcut that runs. */
export class ShortcutsSession {
  readonly view = createValue<ShortcutsLook>({
    place: 'all',
    open: null,
    chosen: null,
    query: '',
    searching: 0,
    dialog: null,
    trouble: null,
    going: new Map(),
    panel: 'actions',
    find: '',
    scenes: [],
    things: [],
  });
  readonly haus: Haus;
  private readonly stops = new Map<string, AbortController>();
  private past: {
    readonly id: string;
    readonly back: readonly Steps[];
    readonly forward: readonly Steps[];
  } = {
    id: '',
    back: [],
    forward: [],
  };

  constructor(
    readonly store: ShortcutsStore,
    readonly host: ShortcutsHost,
    private readonly now: () => number = Date.now,
  ) {
    this.haus = new Haus(host, () => this.library.haus);
  }

  readonly t: Tell = (text, values) => say(this.host.locale().preferredLanguages, text, values);
  get library(): Library {
    return this.store.state();
  }
  set(change: Partial<ShortcutsLook>): void {
    this.view.set((look) => ({ ...look, ...change }));
  }
  shortcut(id: string | null): Shortcut | undefined {
    return id === null ? undefined : this.library.shortcuts.find((one) => one.id === id);
  }
  find(wanted: string): Shortcut | undefined {
    const low = wanted.trim().toLocaleLowerCase();
    return (
      this.shortcut(wanted) ??
      this.library.shortcuts.find(({ name }) => name.toLocaleLowerCase() === low)
    );
  }
  shown(): readonly Shortcut[] {
    const { place, query } = this.view.state();
    return shownIn(this.library, place, query);
  }

  // Shortcuts

  go(place: Place): void {
    this.set({ place, open: null, chosen: null, query: '' });
  }
  open(id: string | null): void {
    this.past = { id: id ?? '', back: [], forward: [] };
    this.set({ open: id, chosen: id ?? this.view.state().chosen, panel: 'actions', find: '' });
  }
  create(): string {
    const { place } = this.view.state();
    const folder = folderOf(place);
    const now = this.now();
    const shortcut: Shortcut = {
      id: newId(),
      name: this.t('New Shortcut'),
      glyph: 'spark',
      hue: 'blue',
      steps: [],
      created: now,
      edited: now,
      menuBar: place === 'menu',
      quickAction: place === 'quick',
      share: place === 'share',
      ...(folder === null ? {} : { folder }),
    };
    this.store.set((library) => added(library, shortcut));
    this.open(shortcut.id);
    return shortcut.id;
  }
  change(id: string, how: Partial<Omit<Shortcut, 'id' | 'steps'>>): void {
    this.store.set((library) => changed(library, id, { ...how, edited: this.now() }));
  }
  rename(id: string, name: string): void {
    if (name.trim() !== '') this.change(id, { name: name.trim().slice(0, 200) });
  }
  duplicate(id: string): void {
    const shortcut = this.shortcut(id);
    if (!shortcut) return;
    const other = twin(shortcut, this.now());
    this.store.set((library) => added(library, other));
    this.set({ chosen: other.id });
  }
  remove(id: string): void {
    this.stop(id);
    this.store.set((library) => removed(library, id));
    const { open, chosen } = this.view.state();
    this.set({
      ...(open === id ? { open: null } : {}),
      ...(chosen === id ? { chosen: null } : {}),
    });
  }
  /** Gives keys to a shortcut. Any other that had them gives them up. */
  bind(id: string, keys: string | null): void {
    this.store.set((library) => ({
      ...library,
      shortcuts: library.shortcuts.map((one) => {
        if (one.id !== id && one.keys !== keys) return one;
        const { keys: _keys, ...rest } = one;
        return one.id === id && keys !== null ? { ...rest, keys } : rest;
      }),
    }));
  }
  /** Puts the shortcut into the dock as a program of its own, or takes it out. */
  dock(id: string, on: boolean): void {
    this.change(id, { dock: on });
    const failed = (error: unknown): void => this.set({ trouble: saidOf(error) });
    this.host.order({ do: 'dock', shortcut: id, on }).catch(failed);
  }
  file(id: string, folder: string | null): void {
    this.store.set((library) => ({
      ...library,
      shortcuts: library.shortcuts.map((one) => {
        if (one.id !== id) return one;
        const { folder: _folder, ...rest } = one;
        return folder === null ? rest : { ...rest, folder };
      }),
    }));
  }
  keepFolder(id: string | null, name: string): string {
    if (id !== null) {
      this.store.set((library) => ({
        ...library,
        folders: library.folders.map((one) => (one.id === id ? { ...one, name } : one)),
      }));
      return id;
    }
    const folder = { id: newId(), name };
    this.store.set((library) => ({ ...library, folders: [...library.folders, folder] }));
    return folder.id;
  }
  removeFolder(id: string): void {
    this.store.set((library) => withoutFolder(library, id));
    if (folderOf(this.view.state().place) === id) this.go('all');
  }
  /** Adds a template, and opens nothing: it is there to be used. */
  install(template: Template): void {
    const shortcut = install(template, this.t, this.now());
    this.store.set((library) => added(library, shortcut));
    this.set({ chosen: shortcut.id });
  }

  // The steps of the shortcut in the editor

  get steps(): Steps {
    return this.shortcut(this.view.state().open)?.steps ?? [];
  }
  edit(how: (steps: Steps) => Steps): void {
    const { open } = this.view.state();
    if (open === null) return;
    const before = this.steps;
    const steps = how(before);
    if (steps === before) return;
    this.past = { id: open, back: [...this.past.back, before].slice(-MOST_UNDO), forward: [] };
    this.store.set((library) => changed(library, open, { steps, edited: this.now() }));
  }
  insert(action: string, at = this.steps.length): void {
    const menu = [this.t('One'), this.t('Two')];
    this.edit((steps) => placed(steps, at, newSteps(steps, at, action, { menu })));
  }
  get canUndo(): boolean {
    return this.past.id === this.view.state().open && this.past.back.length > 0;
  }
  get canRedo(): boolean {
    return this.past.id === this.view.state().open && this.past.forward.length > 0;
  }
  undo(): void {
    this.travel('back');
  }
  redo(): void {
    this.travel('forward');
  }
  private travel(to: 'back' | 'forward'): void {
    const { open } = this.view.state();
    const steps = this.past[to].at(-1);
    if (open === null || !steps || this.past.id !== open) return;
    const other = to === 'back' ? 'forward' : 'back';
    this.past = {
      ...this.past,
      [to]: this.past[to].slice(0, -1),
      [other]: [...this.past[other], this.steps],
    };
    this.store.set((library) => changed(library, open, { steps, edited: this.now() }));
  }

  // Running

  isRunning(id: string): boolean {
    return this.stops.has(id);
  }
  /** Runs a shortcut. One that runs already goes on as it is, and is not begun twice. */
  async run(id: string, { input = [], by = 'person' }: RunWish = {}): Promise<Going | null> {
    const shortcut = this.shortcut(id);
    if (!shortcut || this.stops.has(id)) return null;
    const stop = new AbortController();
    this.stops.set(id, stop);
    const began = this.now();
    const results = new Map<string, Content>();
    const tell = (change: Partial<Going>): Going => {
      const before = this.view.state().going.get(id);
      const next: Going = {
        state: 'running',
        share: 0,
        step: null,
        output: [],
        ...before,
        ...change,
        results: new Map(results),
      };
      this.set({ going: new Map(this.view.state().going).set(id, next) });
      return next;
    };
    tell({ state: 'running', share: 0, step: null, output: [], problem: undefined });
    const { status, output, problem, step } = await runShortcut(shortcut, {
      host: this.host,
      haus: this.haus,
      t: this.t,
      locale: systemLocale(this.host.locale()),
      signal: stop.signal,
      scripts: this.library.scripts,
      input,
      now: this.now,
      find: (wanted) => this.find(wanted),
      onStep: (at, share) => tell({ step: at, share }),
      onResult: (at, content) => void results.set(at, content),
    });
    this.stops.delete(id);
    const end = tell({
      state: status,
      share: 1,
      step: step ?? null,
      output,
      ...(problem === undefined ? {} : { problem }),
    });
    const words = problem === undefined ? undefined : phraseWords(problem, this.t);
    this.store.set((library) =>
      noted(library, {
        shortcut: id,
        at: began,
        ms: this.now() - began,
        status,
        by,
        ...(words === undefined ? {} : { problem: words }),
      }),
    );
    // Whoever started it from elsewhere sees nothing of the program, and has to know.
    if (status === 'failed' && (by === 'automation' || this.view.state().open !== id))
      await this.report(shortcut.name, words ?? '');
    return end;
  }
  private async report(title: string, body: string): Promise<void> {
    try {
      await this.host.order({ do: 'notify', title, body });
    } catch (error) {
      this.set({ trouble: saidOf(error) });
    }
  }
  stop(id: string): void {
    this.stops.get(id)?.abort();
  }
  toggle(id: string): void {
    if (this.isRunning(id)) this.stop(id);
    else void this.run(id);
  }
  /** Runs it with files of the computer, as Files does it. */
  async runWith(
    id: string,
    paths: readonly string[],
    by: RunRecord['by'] = 'person',
  ): Promise<void> {
    const input = await this.try(() =>
      Promise.all(
        paths.map(async (path) =>
          fileOf(path.slice(path.lastIndexOf('/') + 1), await this.host.files.read(path), path),
        ),
      ),
    );
    if (input) await this.run(id, { input, by });
  }

  // Automations

  keepAutomation(automation: Omit<Automation, 'id'>, id: string | null): void {
    this.store.set((library) => ({
      ...library,
      automations:
        id === null
          ? [...library.automations, { ...automation, id: newId() }]
          : library.automations.map((one) => (one.id === id ? { ...automation, id } : one)),
    }));
  }
  turnAutomation(id: string, on: boolean): void {
    this.store.set((library) => ({
      ...library,
      automations: library.automations.map((one) => (one.id === id ? { ...one, on } : one)),
    }));
  }
  removeAutomation(id: string): void {
    this.store.set((library) => ({
      ...library,
      automations: library.automations.filter((one) => one.id !== id),
    }));
  }
  clearRuns(): void {
    this.store.set((library) => ({ ...library, runs: [] }));
  }

  // Settings and files

  allowScripts(on: boolean): void {
    this.store.set((library) => ({ ...library, scripts: on }));
  }
  async connect(address: string, key: string | null): Promise<boolean> {
    this.store.set((library) => ({ ...library, haus: address.trim() }));
    const done = await this.try(async () => {
      if (key !== null) await this.host.key.keep(key === '' ? null : key);
      if (address.trim() !== '') await this.meet();
      return true;
    });
    return done === true;
  }
  /** Asks the hub what there is, for the lists of the editor. */
  async meet(): Promise<void> {
    const { signal } = new AbortController();
    const [scenes, things] = await Promise.all([
      this.haus.scenes(signal),
      this.haus.things(signal),
    ]);
    this.set({ scenes, things });
  }
  greet(): void {
    // Without a hub, or away from home, the lists are empty and the names stay as they were kept.
    if (this.haus.known) void this.meet().catch(() => undefined);
  }
  async export(id: string): Promise<void> {
    const shortcut = this.shortcut(id);
    if (!shortcut) return;
    const { keys: _keys, folder: _folder, ran: _ran, ...rest } = shortcut;
    const text = JSON.stringify({ format: FILE, shortcut: rest }, null, 2);
    await this.try(() =>
      this.host.files.save(
        `${shortcut.name.replaceAll('/', '-')}.shortcut.json`,
        new TextEncoder().encode(text),
      ),
    );
  }
  async import(): Promise<void> {
    await this.try(async () => {
      for (const path of await this.host.files.pick(true))
        this.take(await this.host.files.read(path));
    });
  }
  /** Takes a shortcut out of a file. Keys and automations of others are not taken over. */
  take(bytes: Uint8Array): void {
    const read = readJson(new TextDecoder().decode(bytes));
    const value = read?.value;
    const inside =
      typeof value === 'object' &&
      value !== null &&
      'shortcut' in value &&
      'format' in value &&
      value.format === FILE
        ? value.shortcut
        : null;
    const shortcut = readShortcut(inside);
    if (!shortcut) {
      this.set({ trouble: 'This file has no shortcut in it.' });
      return;
    }
    const { keys: _keys, ...rest } = twin(
      { ...shortcut, steps: sound(shortcut.steps.filter(({ action }) => actionOf(action))) },
      this.now(),
    );
    this.store.set((library) => added(library, rest));
    this.set({ chosen: rest.id, place: 'all' });
  }
  private async try<Value>(work: () => Promise<Value>): Promise<Value | undefined> {
    try {
      const value = await work();
      this.set({ trouble: null });
      return value;
    } catch (error) {
      this.set({ trouble: saidOf(error) });
      return undefined;
    }
  }

  async end(): Promise<void> {
    for (const stop of this.stops.values()) stop.abort();
    await this.store.flush();
  }
}
