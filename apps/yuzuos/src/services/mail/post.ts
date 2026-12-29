/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type {
  Fetched,
  MailAccount,
  MailBodies,
  MailLibrary,
  MailMessage,
  MailServer,
  OutgoingFile,
} from '@kgx/desktop/programs';
import { network, type Dial } from './dial.js';
import type { Far, FarBox } from './far.js';
import { Imap } from './imap/client.js';
import { ImapFar } from './imap/far.js';
import { Jmap, type Fetch } from './jmap/client.js';
import { JmapFar } from './jmap/far.js';
import { writeMessage } from './mime/write.js';
import { differs, readRemote } from './remote.js';
import { Smtp } from './smtp.js';
import { farBoxOf, Sync } from './sync.js';
import type { Todo } from './todo.js';

export interface PostOptions {
  readonly todo: Todo;
  /** The text of a message that is here. */
  readonly bodies: Pick<MailBodies, 'read' | 'file'>;
  readonly password: (account: string) => Promise<string | null>;
  readonly dial?: Dial;
  readonly fetch?: Fetch;
  readonly report?: (error: unknown) => void;
}

/** What the person did goes out after this, together with what they do meanwhile. */
const SOON = 700;
/** Tried again after this, and later each time, when a server does not let us listen. */
const AGAIN = 15_000;
const LATEST = 15 * 60_000;

const NO_PASSWORD = 'There is no password for this account. Enter it in the settings of Mail.';
const plain = (address: string): string => address.trim().toLowerCase();

/** The servers of all accounts: letters over IMAP and SMTP, or over JMAP. */
export class PostOffice implements MailServer {
  private readonly lines = new Map<string, Promise<Far>>();
  private readonly stamps = new Map<string, Map<string, string>>();
  /** The boxes as the servers had them last. */
  private readonly boxes = new Map<string, readonly FarBox[]>();
  private readonly news = new Map<string, () => void>();
  private readonly timers = new Map<string, NodeJS.Timeout>();
  /** What a server said has gone need not be told to it. */
  private readonly over = new Set<string>();

  constructor(private readonly options: PostOptions) {}

  private async connect(account: MailAccount, password: string): Promise<Far> {
    const { incoming, user, kind } = account;
    if (!incoming) throw new Error('This account has no server.');
    if (kind === 'jmap') {
      const { fetch } = this.options;
      return new JmapFar(
        await Jmap.open({ server: incoming, user, password, ...(fetch ? { fetch } : {}) }),
      );
    }
    const { dial = network } = this.options;
    return new ImapFar(await Imap.open({ dial, server: incoming, user, password }));
  }
  private async secret(account: string): Promise<string> {
    const password = await this.options.password(account);
    if (password === null) throw new Error(NO_PASSWORD);
    return password;
  }
  /** The connection of an account, opened again after it has ended. */
  private async line(account: MailAccount): Promise<Far> {
    const { id } = account;
    const before = await this.lines.get(id)?.catch(() => null);
    if (before && !before.closed()) return before;
    const next = this.secret(id).then((password) => this.connect(account, password));
    this.lines.set(id, next);
    return next;
  }
  private drop(id: string): void {
    const line = this.lines.get(id);
    this.lines.delete(id);
    void line?.then(
      (far) => far.close(),
      () => undefined,
    );
  }

  /** Tries whether both servers let the person in. */
  async check(account: MailAccount, given: string): Promise<void> {
    if (account.kind === 'here') return;
    const password = given === '' ? await this.secret(account.id) : given;
    const far = await this.connect(account, password);
    far.close();
    const { outgoing, user } = account;
    if (account.kind === 'imap' && outgoing) {
      const { dial = network } = this.options;
      (await Smtp.open({ dial, server: outgoing, user, password })).close();
    }
    // The next one begins with what is right now.
    this.drop(account.id);
  }

  async fetch(
    account: MailAccount,
    library: MailLibrary,
    tell: Parameters<MailServer['fetch']>[2],
    signal: AbortSignal,
  ): Promise<Fetched> {
    if (account.kind === 'here') return { incoming: [], changed: [], gone: [] };
    const { todo } = this.options;
    const stamps = this.stamps.get(account.id) ?? new Map<string, string>();
    this.stamps.set(account.id, stamps);
    try {
      const far = await this.line(account);
      const write = (message: MailMessage): Promise<Buffer | null> => this.write(message);
      const sync = new Sync({ account, library, far, todo, stamps, write, tell, signal });
      const { boxes, more, ...fetched } = await sync.run();
      this.boxes.set(account.id, boxes);
      for (const id of fetched.gone) this.over.add(id);
      if (more) this.soon(account.id, 0);
      return fetched;
    } catch (error) {
      // What was half done is looked at again.
      this.stamps.delete(account.id);
      this.drop(account.id);
      throw error;
    }
  }
  private async write(message: MailMessage): Promise<Buffer | null> {
    const body = await this.options.bodies.read(message);
    if (!body) return null;
    const files: OutgoingFile[] = [];
    for (const file of message.attachments) {
      const bytes = await this.options.bodies.file(message, file);
      // Without a part of it, it is better left where it is.
      if (!bytes) return null;
      files.push({ ...file, bytes });
    }
    return writeMessage({ message, body, files }, true);
  }

  send: MailServer['send'] = async ({ account, message, body, files }) => {
    const { to, cc, bcc, from } = message;
    const all = [...new Set([...to, ...cc, ...bcc].map(({ address }) => plain(address)))];
    if (all.length === 0) throw new Error('Nobody gets this message.');
    const letter = writeMessage({ message, body, files });
    if (account.kind === 'jmap') {
      const far = await this.line(account);
      if (!(far instanceof JmapFar)) throw new Error('This account has no server.');
      return far.send(from.address, all, letter, message.at);
    }
    const { outgoing, user } = account;
    if (!outgoing) throw new Error('This account has no server for outgoing mail.');
    const { dial = network } = this.options;
    const password = await this.secret(account.id);
    const line = await Smtp.open({ dial, server: outgoing, user, password });
    try {
      await line.send(from.address, all, letter);
    } finally {
      line.close();
    }
  };

  /** A file of a message that is still at its server. */
  async file(
    account: MailAccount,
    message: MailMessage,
    file: MailMessage['attachments'][number],
  ): Promise<Uint8Array | null> {
    const remote = readRemote(message.remote);
    if (!remote || remote.id === '') return null;
    return (await this.line(account)).file(remote, file);
  }

  private soon(account: string, wait = SOON): void {
    clearTimeout(this.timers.get(account));
    const timer = setTimeout(() => {
      this.timers.delete(account);
      this.news.get(account)?.();
    }, wait);
    this.timers.set(account, timer);
  }

  /** Finds out what the servers have to learn. What the library shows by itself is only looked for. */
  tell(before: MailLibrary, after: MailLibrary): void {
    const { todo } = this.options;
    const there = new Set(after.accounts.flatMap(({ kind, id }) => (kind === 'here' ? [] : id)));
    for (const { id } of before.accounts)
      if (!there.has(id)) {
        todo.forget(id);
        this.drop(id);
        this.boxes.delete(id);
        this.stamps.delete(id);
      }
    if (before.mailboxes !== after.mailboxes) this.tellBoxes(before, after, there);
    if (before.messages === after.messages) return;
    const old = new Map(before.messages.map((one) => [one.id, one]));
    for (const message of after.messages) {
      const was = old.get(message.id);
      old.delete(message.id);
      const { account } = message;
      if (was === message || !there.has(account)) continue;
      const boxes = this.boxes.get(account);
      if (boxes && differs(after, message, (id) => farBoxOf(account, boxes, id)))
        this.soon(account);
    }
    for (const { id, remote } of old.values()) {
      if (this.over.delete(id)) continue;
      const place = readRemote(remote);
      if (!place || !there.has(place.account)) continue;
      todo.gone(place);
      this.soon(place.account);
    }
  }
  private tellBoxes(before: MailLibrary, after: MailLibrary, there: ReadonlySet<string>): void {
    const { todo } = this.options;
    const now = new Map(after.mailboxes.map((one) => [one.id, one]));
    for (const { id, account, name } of before.mailboxes) {
      const far = this.boxes
        .get(account)
        ?.find((one) => one.role === null && id === `${account}/=${one.box}`);
      if (!far || !there.has(account)) continue;
      const next = now.get(id);
      if (!next) todo.dropped(account, far.box);
      else if (next.name !== name && next.name !== far.name)
        todo.renamed(account, far.box, next.name);
      else continue;
      this.soon(account);
    }
    const old = new Set(before.mailboxes.map(({ id }) => id));
    for (const { id, account, role } of after.mailboxes)
      if (role === null && !old.has(id) && there.has(account) && !id.startsWith(`${account}/=`))
        this.soon(account);
  }

  /** Listens to the inbox over a connection of its own, for as long as the account is there. */
  watch(account: MailAccount, news: () => void): () => void {
    const { id, kind } = account;
    this.news.set(id, news);
    const stop = new AbortController();
    if (kind !== 'here') void this.listen(account, stop.signal);
    return () => {
      stop.abort();
      this.news.delete(id);
      clearTimeout(this.timers.get(id));
      this.drop(id);
    };
  }
  private async listen(account: MailAccount, signal: AbortSignal): Promise<void> {
    let wait = AGAIN;
    while (!signal.aborted) {
      try {
        const told = await this.hear(account, signal, () => (wait = AGAIN));
        // Where the server tells nothing, the clock of the program has to do.
        if (!told) return;
      } catch (error) {
        if (!signal.aborted) this.options.report?.(error);
      }
      await new Promise<void>((done) => {
        const timer = setTimeout(done, wait);
        signal.addEventListener('abort', () => (clearTimeout(timer), done()), { once: true });
      });
      wait = Math.min(wait * 2, LATEST);
    }
  }
  private async hear(
    account: MailAccount,
    signal: AbortSignal,
    well: () => void,
  ): Promise<boolean> {
    const { incoming, user, kind, id } = account;
    if (!incoming) return false;
    const password = await this.secret(id);
    if (kind === 'jmap') {
      const { fetch } = this.options;
      const jmap = await Jmap.open({
        server: incoming,
        user,
        password,
        ...(fetch ? { fetch } : {}),
      });
      while (!signal.aborted) {
        if (!(await jmap.listen(signal))) return false;
        well();
        this.news.get(id)?.();
      }
      return true;
    }
    const { dial = network } = this.options;
    const imap = await Imap.open({ dial, server: incoming, user, password });
    try {
      if (!imap.has('IDLE')) return false;
      await imap.run('SELECT "INBOX"');
      while (!signal.aborted) {
        await imap.listen(signal);
        well();
        if (!signal.aborted) this.news.get(id)?.();
      }
      return true;
    } finally {
      imap.close();
    }
  }
}
