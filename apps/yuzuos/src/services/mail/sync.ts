/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type {
  Fetched,
  Incoming,
  MailAccount,
  MailLibrary,
  Mailbox,
  MailMessage,
  MailRole,
  Progress,
} from '@kgx/desktop/programs';
import { newId } from '@kgx/desktop/data';
import { Refused, type Far, type FarBox, type FarLetter } from './far.js';
import {
  flagsOf,
  isOwn,
  lookOf,
  readRemote,
  sameFlags,
  writeRemote,
  type Remote,
} from './remote.js';
import type { Todo } from './todo.js';

/** So many letters come at once; the rest comes with the next look, which follows at once. */
const AT_ONCE = 120;
const USUAL: readonly (readonly [MailRole, string])[] = [
  ['inbox', 'INBOX'],
  ['drafts', 'Drafts'],
  ['sent', 'Sent'],
  ['junk', 'Junk'],
  ['trash', 'Trash'],
  ['archive', 'Archive'],
];
/** The mailbox that people wait for comes first, and what they threw away last. */
const ORDER: readonly (MailRole | null)[] = [
  'inbox',
  'sent',
  'drafts',
  null,
  'archive',
  'junk',
  'trash',
];

export const localId = (account: string, { role, box }: Pick<FarBox, 'role' | 'box'>): string =>
  role === null ? `${account}/=${box}` : `${account}/${role}`;
/** Where a mailbox of the library is on the server. */
export function farBoxOf(
  account: string,
  boxes: readonly FarBox[],
  id: string,
): string | undefined {
  return boxes.find((one) => localId(account, one) === id)?.box;
}

export interface SyncOptions {
  readonly account: MailAccount;
  readonly library: MailLibrary;
  readonly far: Far;
  readonly todo: Todo;
  /** What the boxes said when they were last looked at. */
  readonly stamps: Map<string, string>;
  /** A letter as bytes, when it has to go to another server. */
  readonly write: (message: MailMessage) => Promise<Buffer | null>;
  readonly tell: (progress: Progress) => void;
  readonly signal: AbortSignal;
}
export interface Synced extends Fetched {
  readonly boxes: readonly FarBox[];
  /** There is more than came this time. */
  readonly more: boolean;
}

/** One message of the library while it is compared with the server. */
interface Known {
  readonly message: MailMessage;
  mailbox: string;
  remote: Remote | null;
}

/** Brings a server and the library together: first what the person did goes out, then news come in. */
export class Sync {
  private boxes: readonly FarBox[] = [];
  private readonly known: Known[];
  private readonly changed = new Map<string, Partial<MailMessage>>();
  private readonly missing = new Set<Known>();
  private readonly fresh: {
    readonly box: FarBox;
    readonly era: string;
    readonly letter: FarLetter;
  }[] = [];
  private more = false;

  constructor(private readonly options: SyncOptions) {
    const { library, account } = options;
    this.known = library.messages
      .filter((one) => one.account === account.id)
      .map((message) => ({
        message,
        mailbox: message.mailbox,
        remote: readRemote(message.remote),
      }));
  }

  async run(): Promise<Synced> {
    const { far, signal } = this.options;
    this.boxes = await far.boxes();
    await this.pushBoxes();
    await this.pushFlags();
    await this.pushMoves();
    await this.pushGone();
    const all = this.boxes
      .filter(({ own }) => own)
      .toSorted((a, b) => ORDER.indexOf(a.role) - ORDER.indexOf(b.role));
    for (const [at, box] of all.entries()) {
      signal.throwIfAborted();
      this.options.tell({
        said: 'Checking for Mail…',
        account: this.options.account.id,
        part: all.length > 1 ? at / all.length : null,
      });
      await this.pull(box);
    }
    const incoming = this.settle();
    await this.pushNew();
    const mailboxes = this.mailboxes();
    return {
      ...(mailboxes ? { mailboxes } : {}),
      incoming,
      changed: [...this.changed].map(([id, change]) => ({ ...change, id })),
      gone: [...this.missing].map(({ message }) => message.id),
      boxes: this.boxes,
      more: this.more,
    };
  }

  private change(known: Known, change: Partial<MailMessage>): void {
    const { id } = known.message;
    this.changed.set(id, { ...this.changed.get(id), ...change });
  }
  private place(known: Known, remote: Remote | null): void {
    known.remote = remote;
    this.change(known, { remote: remote && writeRemote(remote) });
  }
  private farOf(id: string): string | undefined {
    return farBoxOf(this.options.account.id, this.boxes, id);
  }
  /** One thing that the server refuses does not keep the others from it. */
  private async allow(work: () => Promise<void>): Promise<void> {
    try {
      await work();
    } catch (error) {
      if (!(error instanceof Refused)) throw error;
    }
  }

  // What the person did

  private async pushBoxes(): Promise<void> {
    const { far, todo, account, library } = this.options;
    for (const { box, name } of todo.of(account.id).renamed) {
      await this.allow(async () => {
        const next = await far.rename(box, name);
        this.boxes = await far.boxes();
        for (const known of this.known) {
          if (known.remote) {
            const now = next(known.remote.box);
            if (now !== known.remote.box) this.place(known, { ...known.remote, box: now });
          }
          this.rehome(known, `${account.id}/=${box}`, next);
        }
      });
      todo.done(account.id, { renamed: box });
    }
    const made = library.mailboxes.filter(
      (one) =>
        one.account === account.id && one.role === null && !one.id.startsWith(`${account.id}/=`),
    );
    for (const { id, name, parent } of made)
      await this.allow(async () => {
        const box = await far.create(name, parent === null ? null : (this.farOf(parent) ?? null));
        this.boxes = await far.boxes();
        const now = this.boxes.find((one) => one.box === box);
        if (!now) return;
        for (const known of this.known)
          if (known.mailbox === id) this.move(known, localId(account.id, now));
      });
  }
  private move(known: Known, mailbox: string): void {
    known.mailbox = mailbox;
    this.change(known, { mailbox });
  }
  private rehome(known: Known, before: string, next: (box: string) => string): void {
    const head = `${this.options.account.id}/=`;
    if (!known.mailbox.startsWith(head) || !known.mailbox.startsWith(before)) return;
    const now = next(known.mailbox.slice(head.length));
    if (`${head}${now}` !== known.mailbox) this.move(known, `${head}${now}`);
  }

  /** Those that are to be changed in the same way go with one command. */
  private groups(of: (known: Known) => string | null): readonly (readonly Known[])[] {
    const groups = new Map<string, Known[]>();
    for (const known of this.known) {
      const key = of(known);
      if (key !== null) groups.set(key, [...(groups.get(key) ?? []), known]);
    }
    return [...groups.values()];
  }
  private mine({ remote }: Known): Remote | null {
    return remote?.account === this.options.account.id ? remote : null;
  }

  /** Finds out the ids of those that are only known by their names. */
  private async name(known: Known): Promise<void> {
    const { message, remote } = known;
    if (!remote || remote.id !== '' || message.name === '') return;
    const place = await this.options.far.find(remote.box, message.name);
    if (place) this.place(known, { ...remote, ...place });
  }
  private async pushFlags(): Promise<void> {
    const groups = this.groups((known) => {
      const remote = this.mine(known);
      const flags = flagsOf(known.message);
      return remote && !sameFlags(flags, remote.flags)
        ? JSON.stringify([remote.box, remote.flags, flags])
        : null;
    });
    for (const group of groups)
      await this.allow(async () => {
        for (const known of group) await this.name(known);
        const there = group.filter(({ remote }) => remote?.id);
        const [first] = there;
        if (!first?.remote) return;
        const flags = flagsOf(first.message);
        const { box, flags: before } = first.remote;
        await this.options.far.flag(box, idsOf(there), flags, before);
        for (const known of there) if (known.remote) this.place(known, { ...known.remote, flags });
      });
  }
  private async pushMoves(): Promise<void> {
    const { account, far, library, todo } = this.options;
    const wanted = new Set(
      this.known
        .filter((known) => this.mine(known) !== null)
        .map(({ mailbox }) => mailbox)
        .filter((id) => this.farOf(id) === undefined),
    );
    for (const id of wanted) await this.make(id);
    const drafts = this.boxes.find(({ role }) => role === 'drafts')?.box;
    const groups = this.groups((known) => {
      const remote = this.mine(known);
      const to = this.farOf(known.mailbox);
      return remote && to !== undefined && to !== remote.box
        ? JSON.stringify([remote.box, to])
        : null;
    });
    for (const group of groups)
      await this.allow(async () => {
        const [{ mailbox, remote: first } = { mailbox: '', remote: null }] = group;
        const to = this.farOf(mailbox);
        if (!first || to === undefined) return;
        const sent = library.mailboxes.find(({ id }) => id === mailbox)?.role === 'sent';
        if (sent && first.box === drafts) {
          // It was written on, so the draft of the server is not what has been sent.
          for (const known of group) {
            if (known.remote) todo.gone(known.remote);
            this.place(known, null);
          }
          return;
        }
        for (const known of group) await this.name(known);
        const there = group.filter(({ remote }) => remote?.id);
        if (there.length === 0) return;
        const places = await far.move(first.box, idsOf(there), to);
        for (const [at, known] of there.entries()) {
          const flags = known.remote?.flags ?? '';
          const place = places[at] ?? { box: to, era: '', id: '' };
          this.place(known, { account: account.id, ...place, flags });
        }
      });
  }
  /** One of the usual mailboxes, that this server does not have yet. */
  private async make(id: string): Promise<void> {
    const { account, far } = this.options;
    const [role, name] = USUAL.find(([one]) => `${account.id}/${one}` === id) ?? [];
    if (role === undefined || name === undefined) return;
    await this.allow(async () => {
      const box = await far.create(name, null);
      const others = this.boxes.filter((one) => one.box !== box);
      this.boxes = [...others, { box, name, parent: null, role, own: true }];
    });
  }
  private async pushGone(): Promise<void> {
    const { account, far, todo } = this.options;
    const { gone, dropped } = todo.of(account.id);
    const boxes = Map.groupBy(gone, ({ box }) => box);
    for (const [box, places] of boxes)
      await this.allow(() => far.remove(box, places.map(({ id }) => id).filter(Boolean)));
    for (const box of dropped)
      await this.allow(async () => {
        await far.drop(box);
        this.boxes = this.boxes.filter((one) => one.box !== box);
      });
    if (gone.length > 0) todo.done(account.id, { gone });
    for (const box of dropped) todo.done(account.id, { dropped: box });
  }
  /** What the server has never seen: sent from here, or moved from another account. */
  private async pushNew(): Promise<void> {
    const { account, far, library, todo, write } = this.options;
    for (const known of this.known) {
      const { message, remote } = known;
      if (this.missing.has(known) || this.mine(known) || isOwn(library, message)) continue;
      if (this.farOf(known.mailbox) === undefined) await this.make(known.mailbox);
      const box = this.farOf(known.mailbox);
      if (box === undefined) continue;
      await this.allow(async () => {
        const flags = flagsOf(message);
        const there = message.name === '' ? null : await far.find(box, message.name);
        const sent = this.boxes.find((one) => one.box === box)?.role === 'sent';
        if (!there && sent && far.keepsSent) return;
        const letter = there ? null : await write(message);
        const place = there ?? (letter && (await far.add(box, letter, flags, message.at)));
        if (!place) return;
        this.place(known, { account: account.id, ...place, flags });
        if (remote) todo.gone(remote);
      });
    }
  }

  // What is new on the server

  private async pull(box: FarBox): Promise<void> {
    const { account, far, stamps, todo } = this.options;
    const stamp = await far.stamp(box.box);
    const wanting = this.known.some(
      ({ remote }) => remote?.account === account.id && remote.box === box.box && remote.id === '',
    );
    if (stamp !== '' && stamps.get(box.box) === stamp && !wanting) return;
    stamps.delete(box.box);
    const { era, rows, tooOld } = await far.look(box.box);
    const here = this.known.filter(
      ({ remote }) => remote?.account === account.id && remote.box === box.box,
    );
    const seen = new Set<string>();
    for (const known of here) {
      const { remote, message } = known;
      if (!remote || remote.id === '') continue;
      const flags = remote.era === era ? rows.get(remote.id) : undefined;
      if (flags === undefined) {
        if (remote.era !== era || !tooOld(remote.id)) this.missing.add(known);
        continue;
      }
      seen.add(remote.id);
      if (sameFlags(flags, remote.flags)) continue;
      const kept = lookOf(remote.flags, message.flag).flag;
      this.change(known, lookOf(flags, kept));
      this.place(known, { ...remote, flags });
    }
    // What was moved to another account stays here until it is there.
    const moved = this.options.library.messages.flatMap((one) =>
      one.account === account.id ? [] : (readRemote(one.remote) ?? []),
    );
    const leaving = new Set(
      [...todo.of(account.id).gone, ...moved].flatMap((one) =>
        one.account === account.id && one.box === box.box && one.era === era ? one.id : [],
      ),
    );
    const news = [...rows.keys()].filter((id) => !seen.has(id) && !leaving.has(id));
    const now = news.slice(0, Math.max(0, AT_ONCE - this.fresh.length));
    const letters = now.length > 0 ? await far.read(box.box, now) : [];
    for (const letter of letters) this.fresh.push({ box, era, letter });
    if (now.length < news.length) this.more = true;
    else if (stamp !== '') stamps.set(box.box, stamp);
  }

  /** What is new in one place and gone from another was moved, on a phone or with another program. */
  private settle(): readonly Incoming[] {
    const { account } = this.options;
    const loose = new Map<string, Known>();
    for (const known of this.known) {
      const free = this.missing.has(known) || known.remote === null || known.remote.id === '';
      if (free && known.message.name !== '') loose.set(known.message.name, known);
    }
    return this.fresh.flatMap(({ box, era, letter }): readonly Incoming[] => {
      const { id, flags, files, ...rest } = letter;
      const remote: Remote = { account: account.id, box: box.box, era, id, flags };
      const mailbox = localId(account.id, box);
      const known = letter.name === '' ? undefined : loose.get(letter.name);
      if (known && (known.remote?.id !== '' || known.remote.box === box.box)) {
        const same = known.remote !== null || known.mailbox === mailbox;
        if (same) {
          loose.delete(letter.name);
          this.missing.delete(known);
          if (known.mailbox !== mailbox) this.move(known, mailbox);
          if (known.remote && !sameFlags(flags, known.remote.flags))
            this.change(known, lookOf(flags, known.message.flag));
          this.place(known, remote);
          return [];
        }
      }
      const { flag, ...look } = lookOf(flags);
      return [
        {
          ...rest,
          ...look,
          flag,
          id: newId(),
          account: account.id,
          mailbox,
          attachments: files,
          remind: null,
          reminded: null,
          due: null,
          settled: false,
          remote: writeRemote(remote),
        },
      ];
    });
  }

  /** Null where the boxes are as they were. */
  private mailboxes(): readonly Mailbox[] | null {
    const { account, library } = this.options;
    const id = (box: string | null): string | null => {
      const found = this.boxes.find((one) => one.box === box);
      return found?.role === null ? localId(account.id, found) : null;
    };
    const usual = USUAL.map(([role]) => ({
      id: `${account.id}/${role}`,
      account: account.id,
      name: '',
      role,
      parent: null,
    }));
    const others = this.boxes
      .filter(({ role }) => role === null)
      .map((one) => ({
        id: localId(account.id, one),
        account: account.id,
        name: one.name,
        role: null,
        parent: id(one.parent),
      }))
      .toSorted((a, b) => a.name.localeCompare(b.name));
    const now: readonly Mailbox[] = [...usual, ...others];
    const plain = (all: readonly Mailbox[]): string =>
      JSON.stringify(all.map(({ id: own, name, parent }) => [own, name, parent]).toSorted());
    const before = library.mailboxes.filter((one) => one.account === account.id);
    return plain(before) === plain(now) ? null : now;
  }
}

const idsOf = (all: readonly Known[]): readonly string[] =>
  all.flatMap(({ remote }) => (remote?.id ? [remote.id] : []));
