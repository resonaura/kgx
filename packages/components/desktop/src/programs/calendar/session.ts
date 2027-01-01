/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { CalendarDateTime } from '@kgx/ui';
import type { StorePort } from '../../core/ports.js';
import { createValue } from '../../core/value.js';
import { readCalendarFile } from './ics/read.js';
import { writeCalendarFile } from './ics/write.js';
import type { GuestEvent, Guests } from './guests.js';
import * as change from './library/change.js';
import { allOccurrences, isRepeated, occurrences, type Occurrence } from './library/occur.js';
import type { CalendarStore } from './library/store.js';
import type { CalendarLibrary, CalendarPreferences, Color } from './library/types.js';
import { hasWords } from './library/words.js';
import {
  CalendarSyncManager,
  createBrowserCalendarSyncHost,
  type CalendarProviderKind,
  type CalendarSyncHost,
} from './sync/index.js';
import { QuickEvents, type Quick } from './quick.js';
import { DAY, dayOf, HOUR, ownZone, wallAt } from './time/zone.js';
import { phrase, type Said } from '../../locale/phrase.js';

export interface CalendarHost {
  /** Asks for calendar files; an empty list when the person chose none. */
  readonly open: () => Promise<readonly { readonly name: string; readonly text: string }[]>;
  /** Gives the person a file. */
  readonly save: (name: string, text: string) => Promise<void>;
  readonly openLink: (url: string) => void;
  /** External calendar sync transport + OS keyring secrets (optional; defaults to browser host). */
  readonly sync?: CalendarSyncHost;
  /** Persistence store for external account metadata (passwords stay in keyring/secrets only). */
  readonly accountsStore?: StorePort;
}

/** What is asked about one time of an event. */
type Named = Pick<Occurrence, 'event' | 'at'>;

export type CalendarDialog =
  | { readonly kind: 'event'; readonly draft: change.Draft; readonly of: Named | null }
  | { readonly kind: 'scope'; readonly of: Named; readonly draft: change.Draft | null }
  | { readonly kind: 'list'; readonly list: string | null }
  | { readonly kind: 'remove-list'; readonly list: string }
  | {
      readonly kind: 'accounts';
      readonly initialProvider?: CalendarProviderKind;
      readonly tab?: 'add' | 'manage';
    };

export interface CalendarLook {
  /** The day that is looked at, as its first moment on the wall. */
  readonly day: number;
  readonly picked: string | null;
  readonly query: string;
  readonly searching: number;
  readonly dialog: CalendarDialog | null;
  /** The new event that is made right among the others. */
  readonly quick: Quick | null;
  /** One on each line. */
  readonly notice: readonly Said[] | null;
}

const FAR = 45 * DAY;
/** How far a search looks from the day of today. */
const SEARCH = 366 * DAY;
const MOST_FOUND = 100;
const MOST_BACK = 50;

export const nameOf = ({ event, at }: Named): string => `${event.id}\n${at}`;
export const wallOfDate = (date: CalendarDateTime): number =>
  Date.UTC(date.year, date.month - 1, date.day, date.hour, date.minute, date.second);
export function dateOfWall(wall: number): CalendarDateTime {
  const date = new Date(wall);
  return new CalendarDateTime(
    date.getUTCFullYear(),
    date.getUTCMonth() + 1,
    date.getUTCDate(),
    date.getUTCHours(),
    date.getUTCMinutes(),
  );
}
const reasonOf = (error: unknown): string =>
  error instanceof Error ? error.message : String(error);

/** What the person does in the calendar. */
export class CalendarSession {
  readonly view;
  private back: readonly CalendarLibrary[] = [];
  private forward: readonly CalendarLibrary[] = [];
  private shown: {
    readonly library: CalendarLibrary;
    readonly from: number;
    readonly all: readonly Occurrence[];
  } | null = null;

  readonly guests = createValue<readonly GuestEvent[]>([]);
  /** Who brought them. */
  source: Guests | null = null;
  readonly sync: CalendarSyncManager;
  readonly quick = new QuickEvents(this);

  constructor(
    readonly store: CalendarStore,
    readonly host: CalendarHost,
    readonly now: () => number = Date.now,
    readonly zone: string = ownZone(),
  ) {
    this.view = createValue<CalendarLook>({
      day: this.today(),
      picked: null,
      query: '',
      searching: 0,
      dialog: null,
      quick: null,
      notice: null,
    });
    this.sync = new CalendarSyncManager({
      store,
      host: host.sync ?? createBrowserCalendarSyncHost(),
      ...(host.accountsStore ? { accountsStore: host.accountsStore } : {}),
    });
  }

  set(next: Partial<CalendarLook>): void {
    this.view.set((view) => ({ ...view, ...next }));
  }

  private get library(): CalendarLibrary {
    return this.store.state();
  }

  today(): number {
    return dayOf(wallAt(this.now(), this.zone));
  }

  private events() {
    const hidden = new Set(this.library.lists.filter((list) => list.hidden).map(({ id }) => id));
    return this.library.events.filter(({ calendar }) => !hidden.has(calendar));
  }

  /** What may be in sight around the day; the same list until something changes. */
  around(): readonly Occurrence[] {
    const { library } = this;
    const { day } = this.view.state();
    const year = library.preferences.view === 'year' ? new Date(day).getUTCFullYear() : null;
    // The month begins elsewhere on each day, so a step of it is enough.
    const from =
      year === null ? Math.floor(day / (15 * DAY)) * 15 * DAY - FAR : Date.UTC(year, 0, 1);
    if (this.shown?.library !== library || this.shown.from !== from) {
      const until = year === null ? from + 2 * FAR + 15 * DAY : Date.UTC(year + 1, 0, 1);
      const all = allOccurrences(this.events(), from, until, this.zone);
      this.shown = { library, from, all };
    }
    return this.shown.all;
  }

  /** The time that has this name, wherever it is. */
  named(name: string | null = this.view.state().picked): Occurrence | null {
    if (name === null) return null;
    const near = this.around().find((one) => nameOf(one) === name);
    return near ?? this.found().find((one) => nameOf(one) === name) ?? null;
  }

  /** What the query finds: of an event that repeats only the next time, or the last one. */
  found(): readonly Occurrence[] {
    const query = this.view.state().query.trim();
    if (query === '') return [];
    const today = this.today();
    return this.events()
      .filter((event) => [event, ...event.changed].some((what) => hasWords(what, query)))
      .flatMap((event) => {
        const all = isRepeated(event)
          ? occurrences(event, today - SEARCH, today + SEARCH, this.zone)
          : occurrences(event, -Infinity, Infinity, this.zone);
        const fitting = all.filter(({ what }) => hasWords(what, query));
        const next = fitting.find(({ end }) => end > today) ?? fitting.at(-1);
        return next ? [next] : [];
      })
      .toSorted((a, b) => Math.abs(a.start - today) - Math.abs(b.start - today))
      .slice(0, MOST_FOUND);
  }

  /** Every change of events goes through here, so that it can be taken back. */
  private edit(next: (library: CalendarLibrary) => CalendarLibrary): void {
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
    // What the person looks at is no change of theirs.
    this.store.set(({ preferences }) => ({ ...last, preferences }));
    this.set({ picked: null });
  }
  canUndo = (): boolean => this.back.length > 0;
  canRedo = (): boolean => this.forward.length > 0;
  undo = (): void => this.step('back', 'forward');
  redo = (): void => this.step('forward', 'back');

  prefer(next: Partial<CalendarPreferences>): void {
    this.store.set((library) => ({
      ...library,
      preferences: { ...library.preferences, ...next },
    }));
  }

  // Events

  /** A calendar that can be written to: prefers connected iCloud/CalDAV over default local calendar. */
  writable(id = this.library.preferences.calendar): string {
    const good = (one: string): boolean =>
      !this.sync.isReadOnlyList(one) && this.library.lists.some((list) => list.id === one);
    if (id === this.library.preferences.calendar && !this.sync.listMeta(id)) {
      const cloud = this.sync.defaultWritableListId();
      if (cloud && good(cloud)) return cloud;
    }
    return good(id) ? id : (this.library.lists.find((list) => good(list.id))?.id ?? id);
  }

  /** It came from elsewhere, and can only be read. */
  isFixed = (event: Named['event']): boolean =>
    event.readOnly === true || this.sync.isReadOnlyList(event.calendar);

  /** Begins a new event. Without a time it is in the next hour of the day that is shown. */
  create(start?: number, end?: number, allDay = false): void {
    const day = this.view.state().day;
    const hour = Math.ceil((wallAt(this.now(), this.zone) % DAY) / HOUR) * HOUR;
    const from = start ?? day + Math.min(hour, 23 * HOUR);
    const empty: change.Draft = {
      title: '',
      place: '',
      text: '',
      url: '',
      start: '',
      end: '',
      allDay,
      status: 'confirmed',
      alarms: [],
      calendar: this.writable(),
      zone: this.zone,
    };
    const draft = change.placed(empty, from, end ?? from + HOUR, allDay, this.zone);
    this.quick.begin(draft, start === undefined);
  }

  open(name: string | null = this.view.state().picked): void {
    const one = this.named(name);
    if (!one || this.isFixed(one.event)) return;
    const draft = change.draftOf(one.event, one.what);
    this.set({ dialog: { kind: 'event', draft, of: { event: one.event, at: one.at } } });
  }

  /** Writes a draft. Of an event that repeats it is asked first which times are meant. */
  write(draft: change.Draft, of: Named | null, scope?: change.Scope): void {
    if (of && this.isFixed(of.event)) return;
    if (this.sync.isReadOnlyList(draft.calendar)) return;
    if (of && isRepeated(of.event) && scope === undefined) {
      this.set({ dialog: { kind: 'scope', of, draft } });
      return;
    }
    this.set({ dialog: null, picked: null });
    if (of) {
      this.edit((library) => change.changeEvent(library, of, draft, scope ?? 'all', this.now()));
      const updated = this.library.events.find((e) => e.id === of.event.id);
      if (updated) void this.sync.pushLocalChange('upsert', updated);
      return;
    }
    let createdId = '';
    this.edit((library) => {
      const [next, id] = change.addEvent(library, draft, this.now());
      createdId = id;
      return next;
    });
    this.prefer({ calendar: draft.calendar });
    const created = this.library.events.find((e) => e.id === createdId);
    if (created) void this.sync.pushLocalChange('upsert', created);
  }

  /** Puts an event where it was dropped. */
  place(name: string, start: number, end: number): void {
    const one = this.named(name);
    if (!one || this.isFixed(one.event)) return;
    const { allDay } = one.what;
    const draft = change.draftOf(one.event, one.what);
    // On a screen a whole day ends within its last one.
    const last = allDay ? dayOf(Math.max(start, end - 1)) + DAY : end;
    this.write(change.placed(draft, start, last, allDay, this.zone), one);
  }

  /** Puts an event into another calendar. */
  reassign(one: Occurrence, calendar: string): void {
    if (one.event.calendar !== calendar)
      this.write({ ...change.draftOf(one.event, one.what), calendar }, one, 'all');
  }

  /** Goes on by one of what is shown: a day, a week, a month or a year. */
  turn(by: 1 | -1): void {
    const { day } = this.view.state();
    const { view } = this.library.preferences;
    const months = view === 'year' ? 12 : view === 'month' ? 1 : 0;
    const days = { day: 1, '3day': 3, week: 7, month: 0, year: 0 }[view];
    if (months === 0) return this.set({ day: day + by * days * DAY });
    const date = new Date(day);
    const [year, month] = [date.getUTCFullYear(), date.getUTCMonth() + by * months];
    // The last day of January is the last one of February.
    const last = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
    this.set({ day: Date.UTC(year, month, Math.min(date.getUTCDate(), last)) });
  }

  /** Picks the event before or after the one that is picked. */
  walk(by: 1 | -1): void {
    const all = this.around().toSorted((a, b) => a.start - b.start || a.end - b.end);
    const { picked, day } = this.view.state();
    const at = all.findIndex((one) => nameOf(one) === picked);
    const next = at < 0 ? all.find(({ start }) => start >= day) : all[at + by];
    if (next) this.set({ picked: nameOf(next), day: dayOf(next.start) });
  }

  remove(of: Named | null = this.named(), scope?: change.Scope): void {
    if (!of || this.isFixed(of.event)) return;
    if (isRepeated(of.event) && scope === undefined) {
      this.set({ dialog: { kind: 'scope', of, draft: null } });
      return;
    }
    this.set({ dialog: null, picked: null });
    this.edit((library) => change.removeEvent(library, of, scope ?? 'all', this.now()));
    const remaining = this.library.events.find((e) => e.id === of.event.id);
    if (remaining) void this.sync.pushLocalChange('upsert', remaining);
    else void this.sync.pushLocalChange('delete', of.event);
  }

  openAccounts(initialProvider?: CalendarProviderKind, tab: 'add' | 'manage' = 'add'): void {
    this.set({
      dialog: { kind: 'accounts', ...(initialProvider ? { initialProvider } : {}), tab },
    });
  }

  refreshCalendars(): Promise<void> {
    return this.sync.syncAll();
  }

  // Lists

  writeList(id: string | null, name: string, color: Color): void {
    this.set({ dialog: null });
    if (id === null) this.edit((library) => change.addList(library, name, color)[0]);
    else this.edit((library) => change.changeList(library, id, { name, color }));
  }

  toggleList(id: string): void {
    this.store.set((library) => {
      const list = library.lists.find((one) => one.id === id);
      return list ? change.changeList(library, id, { hidden: !list.hidden }) : library;
    });
  }

  removeList(id: string): void {
    this.set({ dialog: null, picked: null });
    this.edit((library) => change.removeList(library, id));
  }

  /** Shows what another program has beside the events, until it is taken back. */
  bring(guests: Guests): () => void {
    const look = (): void => this.guests.set(() => guests.events());
    this.source = guests;
    look();
    const stop = guests.subscribe(look);
    return () => {
      stop();
      this.source = null;
      this.guests.set(() => []);
    };
  }

  // Files

  private async tell(work: () => Promise<void>): Promise<void> {
    try {
      await work();
    } catch (error) {
      this.set({ notice: [reasonOf(error)] });
    }
  }

  /** Takes the events of calendar files into the list for new ones. */
  take(files: readonly { readonly name: string; readonly text: string }[]): void {
    const read = files.map(({ name, text }) => ({ name, ...readCalendarFile(text) }));
    const events = read.flatMap((file) => file.events);
    const { calendar } = this.library.preferences;
    this.edit((library) =>
      events.length === 0 ? library : change.takeEvents(library, events, calendar),
    );
    const [first] = events;
    const problems = read.flatMap((file) =>
      file.problems.map((problem) =>
        files.length > 1 ? { ...problem, about: file.name } : problem,
      ),
    );
    this.set({
      notice: [phrase('Events added: {count}', { count: events.length }), ...problems],
      ...(first ? { day: dayOf(Date.parse(`${first.start.slice(0, 10)}T00:00Z`)) } : {}),
    });
  }

  chooseFiles(): Promise<void> {
    return this.tell(async () => {
      const files = await this.host.open();
      if (files.length > 0) this.take(files);
    });
  }

  export(id: string): Promise<void> {
    return this.tell(async () => {
      const list = this.library.lists.find((one) => one.id === id);
      if (!list) return;
      const events = this.library.events.filter(({ calendar }) => calendar === id);
      const name = list.name.replaceAll(/[/\\:*?"<>|\p{Cc}]/gu, ' ').trim() || 'Calendar';
      await this.host.save(`${name}.ics`, writeCalendarFile(events, list.name, this.now()));
    });
  }

  /** Saves what waits, before the program ends. */
  async end(): Promise<void> {
    this.sync.dispose();
    await this.store.flush();
  }
}
