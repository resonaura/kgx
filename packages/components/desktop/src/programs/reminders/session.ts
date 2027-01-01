/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { AppleAccount } from '../sync/index.js';
import { createValue } from '../../core/value.js';
import { phrase, type Said } from '../../locale/phrase.js';
import type { Rule } from '../calendar/time/rule.js';
import { dayOf, MINUTE, ownZone, wallAt } from '../calendar/time/zone.js';
import { RemindersICloudBridge } from './icloud.js';
import * as change from './library/change.js';
import { isDay, wallOf, writeDue } from './library/due.js';
import { readLine } from './library/phrase.js';
import type { RemindersStore } from './library/store.js';
import {
  NEW_LIST,
  placeOf,
  type Reminder,
  type ReminderList,
  type RemindersLibrary,
  type RemindersPreferences,
  type Spot,
} from './library/types.js';
import { partsOf, type Part } from './library/view.js';

export interface RemindersHost {
  readonly openLink: (url: string) => void;
  /** Asks for a picture, and gives it as a data address; null when none was chosen. */
  readonly pickImage: () => Promise<string | null>;
  /** Places by their name. */
  readonly findPlaces?: (
    query: string,
    signal: AbortSignal,
  ) => Promise<readonly Omit<Spot, 'when'>[]>;
  /** Where the person is now. */
  readonly here?: () => Promise<Omit<Spot, 'when' | 'name'>>;
  /** Optional Apple Account for two-way iCloud Reminders sync. */
  readonly apple?: AppleAccount;
}

export type RemindersDialog =
  | { readonly kind: 'list'; readonly list: string | null; readonly smart: boolean }
  | { readonly kind: 'group'; readonly group: string | null }
  | { readonly kind: 'section'; readonly list: string; readonly section: string | null }
  | { readonly kind: 'remove-list'; readonly list: string }
  | { readonly kind: 'remove'; readonly ids: readonly string[] };

export interface RemindersLook {
  readonly query: string;
  readonly searching: number;
  readonly tags: readonly string[];
  readonly chosen: readonly string[];
  /** The one whose name is being written. */
  readonly writing: string | null;
  /** The section in which a new one is being written; the empty name is the list itself. */
  readonly adding: string | null;
  /** The one whose details are open. */
  readonly about: string | null;
  /** Done a moment ago: they are seen a little longer, to be taken back. */
  readonly leaving: ReadonlySet<string>;
  readonly dialog: RemindersDialog | null;
  readonly notice: Said | null;
}

const MOST_BACK = 50;
const LEAVES_AFTER = 1600;

/** What the person does in the reminders. */
export class RemindersSession {
  readonly view = createValue<RemindersLook>({
    query: '',
    searching: 0,
    tags: [],
    chosen: [],
    writing: null,
    adding: null,
    about: null,
    leaving: new Set(),
    dialog: null,
    notice: null,
  });
  private back: readonly RemindersLibrary[] = [];
  private forward: readonly RemindersLibrary[] = [];
  private readonly icloud: RemindersICloudBridge | undefined;

  constructor(
    readonly store: RemindersStore,
    readonly host: RemindersHost,
    readonly now: () => number = Date.now,
    readonly zone: () => string = ownZone,
  ) {
    if (host.apple) {
      this.icloud = new RemindersICloudBridge(store, host.apple, (oldId, nextId) => {
        this.view.set((view) => ({
          ...view,
          chosen: view.chosen.map((c) => (c === oldId ? nextId : c)),
          about: view.about === oldId ? nextId : view.about,
          writing: view.writing === oldId ? nextId : view.writing,
        }));
      });
      this.icloud.start();
    }
  }

  syncICloud(): Promise<void> {
    return this.icloud ? this.icloud.pull() : Promise.resolve();
  }

  set(next: Partial<RemindersLook>): void {
    this.view.set((view) => ({ ...view, ...next }));
  }

  get library(): RemindersLibrary {
    return this.store.state();
  }

  /** The time on the wall of the person. */
  wall(): number {
    return wallAt(this.now(), this.zone());
  }

  parts(): readonly Part[] {
    const { query, tags, leaving } = this.view.state();
    const { place } = this.library.preferences;
    return partsOf(this.library, { place, query, tags, leaving, now: this.wall() }, this.now());
  }

  /** The list that is open, when one is. */
  open(): ReminderList | undefined {
    return change.listOf(this.library, this.library.preferences.place);
  }

  /** Every change goes through here, so that it can be taken back. */
  private edit(next: (library: RemindersLibrary) => RemindersLibrary): void {
    const before = this.library;
    this.store.set(next);
    if (this.library === before) return;
    this.back = [...this.back, before].slice(-MOST_BACK);
    this.forward = [];
  }

  private step(from: 'back' | 'forward', to: 'back' | 'forward'): void {
    const last = this[from].at(-1);
    if (!last) return;
    this[from] = this[from].slice(0, -1);
    this[to] = [...this[to], this.library];
    const lists = new Set(last.lists.map(({ id }) => id));
    // What the person looks at is no change of theirs, unless it is gone.
    this.store.set(({ preferences }) => ({
      ...last,
      preferences: {
        ...preferences,
        place:
          placeOf(preferences.place) || lists.has(preferences.place) ? preferences.place : 'today',
        list: lists.has(preferences.list) ? preferences.list : last.preferences.list,
      },
    }));
    this.set({ chosen: [], writing: null, adding: null, about: null });
  }
  canUndo = (): boolean => this.back.length > 0;
  canRedo = (): boolean => this.forward.length > 0;
  undo = (): void => this.step('back', 'forward');
  redo = (): void => this.step('forward', 'back');

  prefer(next: Partial<RemindersPreferences>): void {
    this.store.set((library) => ({
      ...library,
      preferences: { ...library.preferences, ...next },
    }));
  }

  go(place: string): void {
    this.prefer({ place });
    this.set({ query: '', tags: [], chosen: [], writing: null, adding: null, about: null });
  }

  /** Opens a reminder with its details. */
  show(id: string): void {
    const reminder = change.reminderOf(this.library, id);
    if (!reminder) return;
    this.go(reminder.done === null ? reminder.list : 'completed');
    this.set({ chosen: [id], about: id });
  }

  toggleTag(tag: string): void {
    const { tags } = this.view.state();
    this.set({
      tags: tags.includes(tag) ? tags.filter((one) => one !== tag) : [...tags, tag],
      query: '',
      chosen: [],
    });
  }

  // Reminders

  /** Where a new one goes, and what the open place gives it. */
  private fresh(section: string | null): change.ReminderFields & { readonly list: string } {
    const list = this.open();
    const today = writeDue(dayOf(this.wall()), true);
    const { list: own, place } = this.library.preferences;
    const { tags } = this.view.state();
    if (list && !list.rules) return { list: list.id, section, tags };
    const rules = list?.rules;
    const preferredList =
      rules?.lists[0] ??
      (own.startsWith('icloud:') ? own : (this.icloud?.defaultListId() ?? own));
    return {
      list: preferredList,
      tags: [...new Set([...tags, ...(rules?.tags ?? [])])],
      flagged: place === 'flagged' || rules?.flagged === true,
      due: place === 'today' || place === 'scheduled' || rules?.date === 'today' ? today : null,
      priority: rules?.priorities[0] ?? 0,
    };
  }

  /** Writes a line down as a reminder. With `plain` its words about time stay words. */
  add(line: string, section: string | null = null, plain = false): string | null {
    if (line.trim() === '') return null;
    const fresh = this.fresh(section);
    const read = readLine(line, this.wall());
    const tags = [...new Set([...(fresh.tags ?? []), ...read.tags])];
    let id = '';
    this.edit((library) => {
      const [next, made] = change.addReminder(
        library,
        {
          ...fresh,
          tags,
          title: plain ? line.trim() : read.title,
          ...(plain || read.due === null ? {} : { due: read.due }),
          ...(plain || !read.rule ? {} : { rule: read.rule }),
        },
        this.now(),
      );
      id = made;
      return next;
    });
    if (id) this.icloud?.create(id);
    return id;
  }

  change(ids: string | readonly string[], fields: change.ReminderFields): void {
    const all = typeof ids === 'string' ? [ids] : ids;
    this.edit((library) => change.changeReminders(library, all, fields, this.now()));
    for (const one of all) this.icloud?.push(one);
  }

  /** Takes the time away from a reminder, and with it how it comes again. */
  clearDue(ids: readonly string[]): void {
    this.change(ids, { due: null });
  }

  /** How it comes again; nothing for once. */
  repeat(id: string, rule: Rule | undefined): void {
    this.edit((library) => change.repeatReminder(library, id, rule, this.now()));
  }

  /** Ends the writing of a name. One without a name goes. */
  rename(id: string, title: string): void {
    const reminder = change.reminderOf(this.library, id);
    if (!reminder) return;
    if (title.trim() === '' && reminder.notes === '') this.erase([id]);
    else if (title !== reminder.title) this.change(id, { title });
    if (this.view.state().writing === id) this.set({ writing: null });
  }

  toggle(id: string): void {
    const reminder = change.reminderOf(this.library, id);
    if (!reminder) return;
    const now = this.now();
    if (reminder.done !== null) {
      this.edit((library) => change.reopen(library, id, now));
      this.icloud?.push(id);
      this.linger([id], false);
      return;
    }
    this.edit((library) => change.finish(library, id, now, this.wall()));
    this.icloud?.push(id);
    const gone = this.library.reminders.filter(({ done }) => done === now).map((one) => one.id);
    this.linger(gone, true);
    setTimeout(() => this.linger(gone, false), LEAVES_AFTER);
  }

  /** Done from elsewhere, such as from a notice. */
  finish(id: string): void {
    this.edit((library) => change.finish(library, id, this.now(), this.wall()));
    this.icloud?.push(id);
  }

  private linger(ids: readonly string[], stay: boolean): void {
    const leaving = new Set(this.view.state().leaving);
    for (const id of ids) {
      if (stay) leaving.add(id);
      else leaving.delete(id);
    }
    this.set({ leaving });
  }

  /** Puts a reminder off by some minutes from now, as from a notice. */
  snooze(id: string, minutes: number): void {
    const wall = Math.ceil((this.wall() + minutes * MINUTE) / MINUTE) * MINUTE;
    this.change(id, { due: writeDue(wall, false) });
  }

  /** Moves it to a time on the wall, or to a day. */
  moveTo(id: string, wall: number, allDay: boolean): void {
    this.change(id, { due: writeDue(allDay ? dayOf(wall) : wall, allDay) });
  }

  /** Moves the day and keeps the hour. */
  schedule(ids: readonly string[], day: number): void {
    const now = this.now();
    this.edit((library) =>
      ids.reduce((next, id) => {
        const reminder = change.reminderOf(next, id);
        if (!reminder) return next;
        const wall = wallOf(reminder);
        const timed = wall !== null && reminder.due !== null && !isDay(reminder.due);
        const due = timed ? writeDue(day + (wall - dayOf(wall)), false) : writeDue(day, true);
        return change.changeReminders(next, [id], { due }, now);
      }, library),
    );
    for (const id of ids) this.icloud?.push(id);
  }

  /** Removes reminders; of those with steps it is asked first. */
  remove(ids: readonly string[] = this.view.state().chosen): void {
    if (ids.length === 0) return;
    const steps = this.library.reminders.some(
      ({ id, parent }) => parent !== null && ids.includes(parent) && !ids.includes(id),
    );
    if (steps) this.set({ dialog: { kind: 'remove', ids } });
    else this.erase(ids);
  }

  erase(ids: readonly string[]): void {
    for (const id of ids) this.icloud?.remove(id);
    const gone = new Set(ids);
    const { about, writing, chosen } = this.view.state();
    this.set({
      dialog: null,
      chosen: chosen.filter((id) => !gone.has(id)),
      about: about !== null && gone.has(about) ? null : about,
      writing: writing !== null && gone.has(writing) ? null : writing,
    });
    this.edit((library) => change.removeReminders(library, ids));
  }

  move(ids: readonly string[], to: change.Spotted): void {
    this.edit((library) => {
      const list = change.listOf(library, to.list);
      const moved = change.moveReminders(library, ids, to, this.now());
      // Goods that come from elsewhere find their shelf.
      return list?.groceries && to.section === null
        ? change.shelve(moved, to.list, this.now())
        : moved;
    });
    for (const id of ids) this.icloud?.push(id);
  }

  /** Makes each a step of the one above it, or takes it out again. */
  indent(id: string, deeper: boolean): void {
    const row = this.parts().flatMap(({ reminders }) => reminders);
    const at = row.findIndex((one) => one.id === id);
    const above = deeper ? row[at - 1] : undefined;
    if (deeper && !above) return;
    this.edit((library) => change.indent(library, id, above?.id ?? null, this.now()));
  }

  addStep(parent: string, title: string): void {
    const reminder = change.reminderOf(this.library, parent);
    if (!reminder || title.trim() === '') return;
    const { list, section } = reminder;
    this.edit(
      (library) =>
        change.addReminder(library, { list, section, parent, title: title.trim() }, this.now())[0],
    );
  }

  async attach(id: string): Promise<void> {
    try {
      const image = await this.host.pickImage();
      if (image !== null) this.change(id, { image });
    } catch (error) {
      this.set({ notice: error instanceof Error ? error.message : String(error) });
    }
  }

  clearDone(list: string): void {
    const done = this.library.reminders.filter((one) => one.done !== null);
    const gone = done.filter((one) => list === 'completed' || one.list === list);
    this.edit((library) =>
      change.removeReminders(
        library,
        gone.map(({ id }) => id),
      ),
    );
    this.set({ notice: phrase('Reminders deleted: {count}', { count: gone.length }) });
  }

  // Lists

  writeList(id: string | null, fields: Partial<Omit<ReminderList, 'id'>> & { name: string }): void {
    this.set({ dialog: null });
    if (id === null) {
      let made = '';
      this.edit((library) => {
        const [next, list] = change.addList(library, { ...NEW_LIST, ...fields });
        made = list;
        return next;
      });
      this.go(made);
      return;
    }
    this.edit((library) => {
      const next = change.changeList(library, id, fields);
      return fields.groceries ? change.shelve(next, id, this.now()) : next;
    });
  }

  /** How a list is shown is no change that is taken back. */
  look(id: string, fields: Partial<Pick<ReminderList, 'look' | 'sort' | 'showDone'>>): void {
    this.store.set((library) => change.changeList(library, id, fields));
  }

  removeList(id: string): void {
    this.set({ dialog: null });
    this.edit((library) => change.removeList(library, id));
  }

  moveList(id: string, before: string | null, group: string | null): void {
    this.edit((library) => change.moveList(library, id, before, group));
  }

  writeGroup(id: string | null, name: string): void {
    this.set({ dialog: null });
    this.edit((library) =>
      id === null ? change.addGroup(library, name) : change.changeGroup(library, id, { name }),
    );
  }
  foldGroup(id: string, closed: boolean): void {
    this.store.set((library) => change.changeGroup(library, id, { closed }));
  }
  removeGroup(id: string): void {
    this.edit((library) => change.removeGroup(library, id));
  }

  writeSection(list: string, id: string | null, name: string): void {
    this.set({ dialog: null });
    this.edit((library) =>
      id === null
        ? change.addSection(library, list, name)
        : change.renameSection(library, list, id, name),
    );
  }
  removeSection(list: string, id: string): void {
    this.edit((library) => change.removeSection(library, list, id));
  }

  /** The one whose details are open. */
  about(): Reminder | undefined {
    const { about } = this.view.state();
    return about === null ? undefined : change.reminderOf(this.library, about);
  }

  /** Saves what waits, before the program ends. */
  async end(): Promise<void> {
    this.icloud?.stop();
    await this.store.flush();
  }
}
