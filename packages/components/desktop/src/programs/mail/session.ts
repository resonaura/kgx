/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { createValue } from '../../core/value.js';
import { say } from '../../locale/messages.js';
import { phrase, type Said } from '../../locale/phrase.js';
import { TIME_LOCALE, type TimeLocale } from '../../locale/state.js';
import { bytesToDataUrl } from '../media/types.js';
import { newId } from '../notes/text/types.js';
import { plainHtml, type Composer } from './composer.js';
import { Desk } from './desk.js';
import { Fetcher } from './fetch.js';
import type { MailHost, Progress } from './host.js';
import {
  changeMessages,
  flagged,
  markJunk,
  moveMessages,
  removeMessages,
  sortSender,
  toggleVip,
  wake,
  type Change,
} from './library/change.js';
import { bodyOf, safe } from './library/letter.js';
import { plainAddress } from './library/people.js';
import { files, isVip, NO_QUERY, type Query } from './library/query.js';
import type { MailStore } from './library/store.js';
import type {
  Address,
  Attachment,
  Category,
  Flag,
  MailLibrary,
  MailPreferences,
  Message,
  Role,
  Rule,
  SmartMailbox,
} from './library/types.js';
import { mailboxOf, roleOf, rowsIn, type Row } from './library/view.js';
import { forwardHead } from './library/words.js';
import { Office } from './office.js';
import { Post } from './post.js';
import { Reader } from './reader.js';

export type MailDialog =
  | { readonly kind: 'smart'; readonly mailbox: SmartMailbox | null }
  | { readonly kind: 'folder'; readonly mailbox: string | null; readonly account: string }
  | { readonly kind: 'remove-folder'; readonly mailbox: string }
  | { readonly kind: 'remove-smart'; readonly mailbox: string }
  | { readonly kind: 'empty'; readonly role: 'trash' | 'junk' }
  | { readonly kind: 'remove'; readonly ids: readonly string[] }
  | { readonly kind: 'remind'; readonly ids: readonly string[] }
  | { readonly kind: 'when'; readonly id: string }
  | { readonly kind: 'rule'; readonly rule: Rule | null }
  | { readonly kind: 'remove-account'; readonly account: string }
  | { readonly kind: 'leave'; readonly message: string };
export const PAGES = [
  'general',
  'accounts',
  'junk',
  'fonts',
  'viewing',
  'composing',
  'signatures',
  'rules',
] as const;
export type SettingsPage = (typeof PAGES)[number];

export interface MailLook {
  readonly query: Query;
  readonly searching: number;
  /** The chosen rows, by the message at their head; the one read is the last. */
  readonly chosen: readonly string[];
  /** Messages of the conversation that are folded, or unfolded, by hand. */
  readonly folds: Readonly<Record<string, boolean>>;
  readonly dialog: MailDialog | null;
  readonly settings: SettingsPage | null;
  /** The account that is edited; `new` for one that is added. */
  readonly account: string | null;
  /** A letter that goes out soon and can still be stopped. */
  readonly leaving: { readonly id: string; readonly until: number } | null;
  readonly activity: readonly (Progress & { readonly id: string })[];
  readonly trouble: Said | null;
  readonly zoom: number;
  /** An attachment that is looked at. */
  readonly look: { readonly message: string; readonly file: string } | null;
  /** Messages with the words of the search in their text. */
  readonly within: ReadonlySet<string>;
  readonly fetched: number | null;
}

interface Step {
  readonly before: readonly Message[];
  readonly after: readonly Message[];
}

const MOST_BACK = 60;
const TICK = 30_000;

/** What the person does in Mail. */
export class MailSession {
  readonly view = createValue<MailLook>({
    query: NO_QUERY,
    searching: 0,
    chosen: [],
    folds: {},
    dialog: null,
    settings: null,
    account: null,
    leaving: null,
    activity: [],
    trouble: null,
    zoom: 1,
    look: null,
    within: new Set(),
    fetched: null,
  });
  readonly composers = new Map<string, Composer>();
  readonly post: Post;
  readonly reader: Reader;
  readonly fetcher: Fetcher;
  readonly desk: Desk;
  readonly office: Office;
  /** Told of what was to be brought back. */
  onWake: (messages: readonly Message[]) => void = () => undefined;
  private back: readonly Step[] = [];
  private forward: readonly Step[] = [];
  private timer: ReturnType<typeof setTimeout> | undefined;
  private looking: AbortController | null = null;
  private on = false;

  constructor(
    readonly store: MailStore,
    readonly host: MailHost,
    readonly locale: () => TimeLocale = () => TIME_LOCALE,
    readonly now: () => number = Date.now,
  ) {
    this.post = new Post(this);
    this.reader = new Reader(this);
    this.fetcher = new Fetcher(this);
    this.desk = new Desk(this);
    this.office = new Office(this);
  }

  set(change: Partial<MailLook>): void {
    this.view.set((view) => ({ ...view, ...change }));
  }
  get library(): MailLibrary {
    return this.store.state();
  }
  message(id: string): Message | undefined {
    return this.library.messages.find((one) => one.id === id);
  }
  box(account: string, role: Role): string | undefined {
    return mailboxOf(this.library, account, role)?.id;
  }
  role(message: Message): Role | null {
    return roleOf(this.library, message.mailbox);
  }
  reason(error: unknown): Said {
    const reason = error instanceof Error ? error.message : String(error);
    return phrase('This did not work: {reason}', { reason });
  }
  prefer(change: Partial<MailPreferences>): void {
    this.store.set((library) => ({
      ...library,
      preferences: { ...library.preferences, ...change },
    }));
  }
  /** Says that something is worked on, until the answer is called. */
  busy(said: Said, account: string): () => void {
    const id = newId();
    this.set({ activity: [...this.view.state().activity, { id, said, account, part: null }] });
    return () => this.set({ activity: this.view.state().activity.filter((one) => one.id !== id) });
  }

  // Time

  /** Goes on while the program runs, also without a window. */
  start(): () => void {
    this.on = true;
    const stop = this.fetcher.start();
    void this.tick();
    return () => {
      this.on = false;
      clearTimeout(this.timer);
      stop();
    };
  }
  /** Sets the clock for what comes next. */
  wind(): void {
    clearTimeout(this.timer);
    if (!this.on) return;
    const now = this.now();
    const times = this.library.messages.flatMap(({ due, remind }) =>
      [due ?? [], remind ?? []].flat(),
    );
    const next = Math.min(now + TICK, ...times);
    this.timer = setTimeout(() => void this.tick(), Math.max(50, next - now));
  }
  private async tick(): Promise<void> {
    const now = this.now();
    const { library, due } = wake(this.library, now);
    if (due.length > 0) {
      this.store.set(() => library);
      this.onWake(due);
    }
    // One that goes out slowly does not hold up the clock.
    void this.post.tick(now);
    this.wind();
  }

  // Places and rows

  rows(): readonly Row[] {
    const { query, within } = this.view.state();
    return rowsIn(this.library, this.now(), query, within);
  }
  go(place: string): void {
    this.prefer({ place, filters: [] });
    this.set({ query: NO_QUERY, within: new Set(), chosen: [], folds: {} });
  }
  search(query: Query): void {
    this.set({ query, chosen: [] });
    this.looking?.abort();
    const words = query.text.trim();
    if (words.length < 2) return this.set({ within: new Set() });
    const looking = new AbortController();
    this.looking = looking;
    this.host.bodies.find(words, looking.signal).then(
      (ids) => {
        if (!looking.signal.aborted) this.set({ within: new Set(ids) });
      },
      (error: unknown) => {
        if (!looking.signal.aborted) this.set({ trouble: this.reason(error) });
      },
    );
  }
  choose(id: string, how: 'one' | 'more' | 'to' = 'one'): void {
    const { chosen } = this.view.state();
    const last = chosen.at(-1);
    if (how === 'more') {
      const without = chosen.filter((one) => one !== id);
      this.set({ chosen: without.length < chosen.length ? without : [...chosen, id] });
    } else if (how === 'to' && last !== undefined) {
      const all = this.rows().map((row) => row.id);
      const [from, to] = [all.indexOf(last), all.indexOf(id)];
      const between = all.slice(Math.min(from, to), Math.max(from, to) + 1);
      this.set({ chosen: [...between.filter((one) => one !== id), id] });
    } else this.set({ chosen: [id], folds: {} });
    const now = this.view.state().chosen;
    if (now.length === 1 && now[0] !== undefined) this.see(now[0]);
  }
  /** Opens a message wherever it lies, as from a notification. */
  reveal(id: string): void {
    const find = () => this.rows().find(({ messages }) => messages.some((one) => one.id === id));
    const message = this.message(id);
    if (!message) return;
    if (!find()) this.go(this.role(message) === 'inbox' ? 'inbox' : message.mailbox);
    if (!find()) this.prefer({ category: 'all' });
    const row = find();
    if (row) this.choose(row.id);
  }
  step(by: 1 | -1, more = false): void {
    const all = this.rows().map(({ id }) => id);
    const last = this.view.state().chosen.at(-1);
    const at = last === undefined ? (by > 0 ? -1 : all.length) : all.indexOf(last);
    const next = all[at + by];
    if (next !== undefined) this.choose(next, more ? 'more' : 'one');
  }
  /** What is open is read. */
  private see(id: string): void {
    const row = this.rows().find((one) => one.id === id);
    const unread = row?.messages.filter(({ read }) => !read).map((one) => one.id) ?? [];
    if (unread.length > 0)
      this.store.set((library) => changeMessages(library, unread, () => ({ read: true })));
  }
  /** All messages of the chosen rows, that are in this place. */
  picked(ids: readonly string[] = this.view.state().chosen): readonly Message[] {
    return this.rows()
      .filter(({ id }) => ids.includes(id))
      .flatMap(({ messages }) => messages);
  }
  /** The message that an answer is to: the newest of the open conversation. */
  current(): Message | undefined {
    const last = this.view.state().chosen.at(-1);
    return last === undefined ? undefined : this.message(last);
  }

  // Changes, which can be undone

  act(change: Change): void {
    const before = this.library;
    const after = change(before);
    if (after === before) return;
    const old = new Map(before.messages.map((one) => [one.id, one]));
    const now = after.messages.filter((one) => old.get(one.id) !== one);
    const was = now.flatMap(({ id }) => old.get(id) ?? []);
    this.back = [...this.back, { before: was, after: now }].slice(-MOST_BACK);
    this.forward = [];
    this.advance(before, after);
  }
  /** When what is open leaves the list, the next one opens. */
  private advance(before: MailLibrary, after: MailLibrary): void {
    const { chosen } = this.view.state();
    const rows = rowsIn(before, this.now(), this.view.state().query, this.view.state().within);
    this.store.set(() => after);
    const left = this.rows();
    const there = new Set(left.map(({ id }) => id));
    if (chosen.every((id) => there.has(id))) return;
    const at = rows.findIndex(({ id }) => id === chosen.at(-1));
    const next = [...rows.slice(at + 1), ...rows.slice(0, Math.max(0, at)).toReversed()].find(
      ({ id }) => there.has(id),
    );
    this.set({ chosen: next ? [next.id] : [], folds: {} });
  }
  canUndo(): boolean {
    return this.back.length > 0;
  }
  canRedo(): boolean {
    return this.forward.length > 0;
  }
  undo(): void {
    const step = this.back.at(-1);
    if (!step) return;
    this.back = this.back.slice(0, -1);
    this.forward = [...this.forward, step];
    this.restore(step.before);
  }
  redo(): void {
    const step = this.forward.at(-1);
    if (!step) return;
    this.forward = this.forward.slice(0, -1);
    this.back = [...this.back, step];
    this.restore(step.after);
  }
  private restore(messages: readonly Message[]): void {
    const known = new Map(messages.map((one) => [one.id, one]));
    this.store.set((library) => ({
      ...library,
      messages: library.messages.map((one) => known.get(one.id) ?? one),
    }));
    this.wind();
  }

  mark(ids: readonly string[], read: boolean): void {
    this.act((library) => changeMessages(library, ids, () => ({ read })));
  }
  flag(ids: readonly string[], flag: Flag | null): void {
    this.act((library) => flagged(library, ids, flag));
  }
  move(ids: readonly string[], mailbox: string): void {
    this.act((library) => moveMessages(library, ids, mailbox));
  }
  junk(ids: readonly string[], junk: boolean): void {
    this.act((library) => markJunk(library, ids, junk));
  }
  /** To the trash; from there, and drafts, for good. */
  trash(ids: readonly string[]): void {
    const chosen = this.library.messages.filter(({ id }) => ids.includes(id));
    if (chosen.some((one) => this.role(one) !== 'trash')) this.move(ids, 'trash');
    else if (chosen[0]) this.set({ dialog: { kind: 'remove', ids } });
  }
  remind(ids: readonly string[], at: number | null): void {
    this.act((library) => changeMessages(library, ids, () => ({ remind: at, reminded: null })));
    this.wind();
  }
  sortSender(address: string, category: Category | null): void {
    this.act((library) => sortSender(library, address, category));
  }
  toggleVip(who: Address): void {
    this.act((library) => toggleVip(library, who));
  }
  isBlocked({ address }: Address): boolean {
    return this.library.blocked.includes(plainAddress(address));
  }
  /** Mail of somebody who is blocked goes to the junk; blocked again, it comes as before. */
  block({ address }: Address): void {
    const sender = plainAddress(address);
    this.act((library) => {
      const on = library.blocked.includes(sender);
      return {
        ...library,
        blocked: on
          ? library.blocked.filter((one) => one !== sender)
          : [...library.blocked, sender],
      };
    });
  }
  settle(ids: readonly string[]): void {
    this.act((library) => changeMessages(library, ids, () => ({ settled: true })));
  }
  /** Forgets messages for good. */
  forget(ids: readonly string[]): void {
    const { library } = this;
    const gone = new Set(ids);
    this.back = this.back.filter(({ before }) => !before.some(({ id }) => gone.has(id)));
    this.advance(library, removeMessages(library, ids));
    this.reader.forget(ids);
    this.host.bodies
      .remove(ids)
      .catch((error: unknown) => this.set({ trouble: this.reason(error) }));
  }
  /** Puts one in, or in the place of what it was. */
  put(message: Message): void {
    this.store.set((library) => {
      const there = library.messages.some(({ id }) => id === message.id);
      const messages = there
        ? library.messages.map((one) => (one.id === message.id ? message : one))
        : [message, ...library.messages];
      return { ...library, messages };
    });
    this.reader.forget([message.id]);
  }

  // Attachments

  async bytes(message: Message, file: Attachment): Promise<Uint8Array | null> {
    return this.host.bodies.file(message, file);
  }
  async picture(message: Message, file: Attachment): Promise<string | null> {
    const bytes = await this.bytes(message, file);
    return bytes && bytesToDataUrl(bytes, file.type);
  }
  async save(message: Message, only?: readonly string[]): Promise<void> {
    try {
      const wanted = files(message).filter(({ id }) => !only || only.includes(id));
      const all = await Promise.all(
        wanted.map(async (file) => {
          const bytes = await this.bytes(message, file);
          return bytes ? [{ name: file.name, type: file.type, bytes }] : [];
        }),
      );
      await this.host.save(all.flat());
    } catch (error) {
      this.set({ trouble: this.reason(error) });
    }
  }

  isVip(who: Address): boolean {
    return isVip(this.library, who);
  }
  print(message: Message): void {
    const body = this.reader.of(message.id)?.body;
    const inside =
      body?.html ?? `<pre style="white-space:pre-wrap">${safe(body?.text ?? '')}</pre>`;
    this.host.print?.(
      `${forwardHead(message, this.locale())}${bodyOf(inside)}`,
      message.subject || say(this.locale().preferredLanguages, 'No Subject'),
    );
  }
  plain(id: string): string {
    const body = this.reader.of(id)?.body;
    return body?.html ? plainHtml(body.html) : (body?.text ?? '');
  }
  async end(): Promise<void> {
    await Promise.all([...this.composers.values()].map((one) => one.keep()));
    await this.store.flush();
  }
}
