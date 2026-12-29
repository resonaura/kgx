/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { Dial, Server } from '../dial.js';
import { Wire } from '../wire.js';
import { hear, type Said, type Value } from './read.js';

export interface ImapOptions {
  readonly dial: Dial;
  readonly server: Server;
  readonly user: string;
  readonly password: string;
}
export interface Reply {
  readonly code: readonly string[];
  readonly said: readonly Said[];
}

/** Ends a wait early, before servers do it: most let nobody wait longer than half an hour. */
const LISTEN = 24 * 60_000;

export class ImapError extends Error {}

/** One connection to a server with IMAP. Commands go out one after another. */
export class Imap {
  private abilities: ReadonlySet<string> = new Set();
  private count = 0;
  private last: Promise<unknown> = Promise.resolve();
  private constructor(
    private readonly wire: Wire,
    private readonly host: string,
  ) {}

  static async open({ dial, server, user, password }: ImapOptions): Promise<Imap> {
    const { host, secure } = server;
    const imap = new Imap(new Wire(await dial.open(server), host), host);
    try {
      const hello = await hear(imap.wire);
      if (hello.status !== 'OK') throw new Error(hello.text || `${host} takes nobody now.`);
      await imap.learn();
      if (secure === 'start') {
        if (!imap.has('STARTTLS')) throw new Error(`${host} has no STARTTLS.`);
        await imap.run('STARTTLS');
        await imap.wire.change((line) => dial.secure(line, host));
        await imap.learn();
      }
      await imap.enter(user, password);
      await imap.learn();
      return imap;
    } catch (error) {
      imap.close();
      throw error;
    }
  }

  has(ability: string): boolean {
    return this.abilities.has(ability);
  }
  get closed(): boolean {
    return this.wire.closed;
  }
  close(): void {
    this.wire.close();
  }

  private async learn(): Promise<void> {
    const { said } = await this.run('CAPABILITY');
    const words = said.flatMap(({ values }) => (values[0] === 'CAPABILITY' ? values.slice(1) : []));
    this.abilities = new Set(words.map((word) => String(word).toUpperCase()));
  }
  private async enter(user: string, password: string): Promise<void> {
    if (this.has('AUTH=PLAIN')) {
      const coded = Buffer.from(`\0${user}\0${password}`).toString('base64');
      if (this.has('SASL-IR')) await this.run(`AUTHENTICATE PLAIN ${coded}`);
      else await this.run('AUTHENTICATE PLAIN', () => `${coded}\r\n`);
    } else if (this.has('LOGINDISABLED')) throw new Error(`${this.host} takes no password.`);
    else await this.run(['LOGIN ', word(user), ' ', word(password)]);
  }

  /**
   * Sends a command and waits for its end. Pieces of data in it wait until the server is ready
   * for them; `more` answers when it asks for something else.
   */
  run(
    command: string | readonly (string | Buffer)[],
    more?: () => string | Buffer,
  ): Promise<Reply> {
    const next = this.last.then(
      () => this.ask(command, more),
      () => this.ask(command, more),
    );
    this.last = next.catch(() => undefined);
    return next;
  }
  private async ask(
    command: string | readonly (string | Buffer)[],
    more?: () => string | Buffer,
  ): Promise<Reply> {
    this.count += 1;
    const tag = `y${this.count}`;
    const parts = typeof command === 'string' ? [command] : [...command];
    const said: Said[] = [];
    const go = (): void => {
      let line = '';
      while (parts.length > 0) {
        const part = parts.shift() ?? '';
        if (typeof part === 'string') line += part;
        else {
          waiting = part;
          this.wire.write(`${line}{${part.length}}\r\n`);
          return;
        }
      }
      this.wire.write(`${line}\r\n`);
    };
    let waiting: Buffer | null = null;
    parts.unshift(`${tag} `);
    go();
    for (;;) {
      const one = await hear(this.wire);
      if (one.tag === '+') {
        if (waiting) {
          this.wire.write(waiting);
          waiting = null;
          go();
        } else this.wire.write(more?.() ?? '*\r\n');
      } else if (one.tag === tag) {
        if (one.status === 'OK') return { code: one.code, said };
        throw new ImapError(one.text || 'The server refuses.');
      } else {
        said.push(one);
        if (one.status === 'BYE') throw new Error(one.text || `${this.host} says goodbye.`);
      }
    }
  }

  /** Listens to an open mailbox until something happens in it, or until it is time to ask again. */
  async listen(signal: AbortSignal): Promise<void> {
    const wire = this.wire;
    this.count += 1;
    const tag = `y${this.count}`;
    let done = false;
    const stop = (): void => {
      if (done) return;
      done = true;
      if (!wire.closed) wire.write('DONE\r\n');
    };
    wire.write(`${tag} IDLE\r\n`);
    const timer = setTimeout(stop, LISTEN);
    signal.addEventListener('abort', stop, { once: true });
    try {
      for (;;) {
        const one = await hear(wire, LISTEN + 60_000);
        if (one.tag === '+') {
          if (signal.aborted) stop();
        } else if (one.tag === tag) {
          if (one.status !== 'OK') throw new ImapError(one.text || 'The server refuses.');
          return;
        } else if (one.status === 'BYE') throw new Error(`${this.host} says goodbye.`);
        // Counts of what is new, what has gone, and flags. Some servers only say that they are there.
        else if (/^(?:EXISTS|EXPUNGE|FETCH)$/i.test(String(one.values[1]))) stop();
      }
    } finally {
      clearTimeout(timer);
      signal.removeEventListener('abort', stop);
    }
  }
}

/** A word of a command: in quotes, or as a piece of data where quotes do not do. */
export function word(text: string): string | Buffer {
  return /^[\x20-\x7e]*$/.test(text) && text.length < 500
    ? `"${text.replaceAll(/["\\]/g, String.raw`\$&`)}"`
    : Buffer.from(text);
}

/** The values of all answers of one kind: `* 12 FETCH (…)` for `FETCH`. */
export const saidOf = (
  { said }: Reply,
  kind: string,
): readonly { readonly number: number; readonly values: readonly Value[] }[] =>
  said.flatMap(({ values }) => {
    const [first, second, ...rest] = values;
    if (String(first).toUpperCase() === kind)
      return [{ number: 0, values: second === undefined ? [] : [second, ...rest] }];
    return String(second).toUpperCase() === kind && /^\d+$/.test(String(first))
      ? [{ number: Number(first), values: rest }]
      : [];
  });
