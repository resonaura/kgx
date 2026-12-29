/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { duplexPair, type Duplex } from 'node:stream';
import type { Dial } from '../../src/services/mail/dial.js';

export interface FakeMessage {
  uid: number;
  flags: Set<string>;
  raw: string;
}
export interface FakeBox {
  era: number;
  next: number;
  marks: string;
  messages: FakeMessage[];
}
export interface FakeImapOptions {
  readonly abilities?: string;
  readonly keywords?: boolean;
}

const PASSWORD = 'let me in';

/** Reads lines, and pieces of a known length, of what a program sends. */
export class Lines {
  private data = Buffer.alloc(0);
  private wake: () => void = () => undefined;
  private over = false;
  constructor(line: Duplex) {
    line.on('data', (part: Buffer) => {
      this.data = Buffer.concat([this.data, part]);
      this.wake();
    });
    line.on('close', () => {
      this.over = true;
      this.wake();
    });
  }
  private async until(ready: () => boolean): Promise<boolean> {
    while (!ready()) {
      if (this.over) return false;
      await new Promise<void>((done) => (this.wake = done));
    }
    return true;
  }
  async line(): Promise<string | null> {
    if (!(await this.until(() => this.data.includes('\r\n')))) return null;
    const at = this.data.indexOf('\r\n');
    const line = this.data.subarray(0, at).toString('latin1');
    this.data = this.data.subarray(at + 2);
    return line;
  }
  async piece(size: number): Promise<string> {
    await this.until(() => this.data.length >= size);
    const piece = this.data.subarray(0, size).toString('latin1');
    this.data = this.data.subarray(size);
    return piece;
  }
}

interface Part {
  readonly head: string;
  readonly body: string;
  readonly parts: readonly Part[];
  readonly structure: string;
}
const literal = (text: string): string => `{${text.length}}\r\n${text}`;
const fieldOf = (head: string, name: string): string =>
  new RegExp(`^${name}:((?:.*)(?:\\r\\n[ \\t].*)*)`, 'im')
    .exec(head)?.[1]
    ?.replaceAll(/\r\n[ \t]+/g, ' ')
    .trim() ?? '';
const quote = (text: string): string => (text === '' ? 'NIL' : `"${text.replaceAll('"', '')}"`);
function wordsOf(value: string): string {
  const all = [...value.matchAll(/;\s*([\w*]+)=(?:"([^"]*)"|([^;\s]*))/g)];
  return all.length === 0
    ? 'NIL'
    : `(${all.map(([, key, one, two]) => `"${key}" "${one ?? two}"`).join(' ')})`;
}
/** Takes a letter apart as a server does it. */
export function partOf(raw: string): Part {
  const at = raw.indexOf('\r\n\r\n');
  const [head, body] = [raw.slice(0, at), raw.slice(at + 4)];
  const type = fieldOf(head, 'Content-Type') || 'text/plain';
  const [group = '', kind = ''] = (type.split(';')[0] ?? '').split('/');
  const edge = /boundary="?([^";]+)"?/.exec(type)?.[1];
  if (group === 'multipart' && edge !== undefined) {
    const parts = body
      .split(`--${edge}`)
      .slice(1, -1)
      .map((one) => partOf(one.replace(/^\r\n/, '').replace(/\r\n$/, '')));
    const structure = `(${parts.map((one) => one.structure).join('')} "${kind}" ${wordsOf(type)} NIL NIL)`;
    return { head, body, parts, structure };
  }
  const way = fieldOf(head, 'Content-Disposition');
  const disposition = way === '' ? 'NIL' : `("${way.split(';')[0]}" ${wordsOf(way)})`;
  const lines = group === 'text' ? ` ${body.split('\r\n').length}` : '';
  const how = fieldOf(head, 'Content-Transfer-Encoding') || '7bit';
  const id = quote(fieldOf(head, 'Content-ID'));
  const structure = `("${group}" "${kind}" ${wordsOf(type)} ${id} NIL "${how}" ${body.length}${lines} NIL ${disposition} NIL)`;
  return { head, body, parts: [], structure };
}
function sectionOf(raw: string, path: string): string {
  const whole = partOf(raw);
  if (path === 'HEADER') return `${whole.head}\r\n\r\n`;
  let part: Part | undefined = whole;
  for (const number of path.split('.'))
    part = part && part.parts.length > 0 ? part.parts[Number(number) - 1] : part;
  return part?.body ?? '';
}

/** A server with IMAP in this process, with mailboxes that a test can look into. */
export class FakeImap {
  readonly boxes = new Map<string, FakeBox>();
  readonly said: string[] = [];
  private readonly waiting = new Set<() => void>();
  readonly lines = new Set<Duplex>();
  abilities: string;
  readonly keywords: boolean;

  constructor({ abilities, keywords = true }: FakeImapOptions = {}) {
    this.abilities =
      abilities ??
      'IMAP4rev1 AUTH=PLAIN SASL-IR IDLE MOVE UIDPLUS CONDSTORE SPECIAL-USE LIST-EXTENDED';
    this.keywords = keywords;
    this.box('INBOX', '');
    this.box('Sent', String.raw`\Sent`);
    this.box('Drafts', String.raw`\Drafts`);
    this.box('Trash', String.raw`\Trash`);
  }
  box(path: string, marks = ''): FakeBox {
    const box: FakeBox = { era: 7, next: 1, marks, messages: [] };
    this.boxes.set(path, box);
    return box;
  }
  put(path: string, raw: string, ...flags: readonly string[]): FakeMessage {
    const box = this.boxes.get(path);
    if (!box) throw new Error(`There is no ${path}.`);
    const message = { uid: box.next, flags: new Set(flags), raw: raw.replaceAll(/\r?\n/g, '\r\n') };
    box.next += 1;
    box.messages.push(message);
    for (const wake of this.waiting) wake();
    return message;
  }
  in(path: string): readonly FakeMessage[] {
    return this.boxes.get(path)?.messages ?? [];
  }
  readonly dial: Dial = {
    open: async () => {
      const [here, there] = duplexPair();
      this.lines.add(there);
      void this.serve(there);
      return here;
    },
    secure: async (line) => line,
  };

  private select(set: string, box: FakeBox, uids: boolean): readonly FakeMessage[] {
    const last = uids ? box.next : box.messages.length;
    return box.messages.filter((message, at) => {
      const number = uids ? message.uid : at + 1;
      return set.split(',').some((part) => {
        const [from = 0, to = from] = part
          .split(':')
          .map((one) => (one === '*' ? last : Number(one)));
        return number >= Math.min(from, to) && number <= Math.max(from, to);
      });
    });
  }

  private async serve(line: Duplex): Promise<void> {
    const lines = new Lines(line);
    const say = (text: string): void => void line.write(Buffer.from(`${text}\r\n`, 'latin1'));
    let open: FakeBox | null = null;
    let known = false;
    say('* OK ready');
    for (;;) {
      let command = await lines.line();
      if (command === null) return;
      for (let size = /\{(\d+)\}$/.exec(command); size; size = /\{(\d+)\}$/.exec(command)) {
        say('+ go on');
        const piece = await lines.piece(Number(size[1]));
        command = `${command.slice(0, -size[0].length)}"${piece.replaceAll('"', '\u0001')}"${await lines.line()}`;
      }
      const [, tag = '', rest = ''] = /^(\S+) (.*)$/s.exec(command) ?? [];
      this.said.push(rest);
      const words = [...rest.matchAll(/"((?:[^"\\]|\\.)*)"|\((.*?)\)(?= |$)|(\S+)/gs)].map(
        ([, quoted, inside, plain]) => (quoted ?? inside ?? plain ?? '').replaceAll('\u0001', '"'),
      );
      const [first = ''] = words;
      const uid = first === 'UID';
      const [name = '', ...given] = uid ? words.slice(1) : words;
      const no = (why: string): void => say(`${tag} NO ${why}`);
      const ok = (more = ''): void => say(`${tag} OK ${more}done`);
      const [one = '', two = '', three = ''] = given;
      if (name === 'CAPABILITY') {
        say(`* CAPABILITY ${this.abilities}`);
        ok();
      } else if (name === 'STARTTLS') ok();
      else if (name === 'AUTHENTICATE' || name === 'LOGIN') {
        let coded = two;
        if (name === 'AUTHENTICATE' && coded === '') {
          say('+ ');
          coded = (await lines.line()) ?? '';
        }
        const secret =
          name === 'LOGIN' ? two : Buffer.from(coded, 'base64').toString().split('\0')[2];
        known = secret === PASSWORD;
        if (known) ok();
        else no('[AUTHENTICATIONFAILED] Wrong name or password');
      } else if (!known) no('Who is there?');
      else if (name === 'LIST') {
        for (const [path, { marks }] of this.boxes) say(`* LIST (${marks}) "/" "${path}"`);
        ok();
      } else if (name === 'STATUS') {
        const box = this.boxes.get(one);
        const look = box?.messages
          .map(({ uid: id, flags }) => `${id}${[...flags].join('')}`)
          .join('');
        const sum = [...(look ?? '')].reduce(
          (all, sign) => (all * 31 + sign.charCodeAt(0)) % 999_983,
          7,
        );
        say(`* STATUS "${one}" (UIDNEXT ${box?.next} HIGHESTMODSEQ ${sum})`);
        ok();
      } else if (name === 'SELECT') {
        open = this.boxes.get(one) ?? null;
        if (!open) {
          no('There is no such mailbox');
          continue;
        }
        say(`* ${open.messages.length} EXISTS`);
        say(`* OK [UIDVALIDITY ${open.era}] era`);
        say(`* OK [PERMANENTFLAGS (\\Seen \\Flagged${this.keywords ? String.raw` \*` : ''})] kept`);
        ok('[READ-WRITE] ');
      } else if (name === 'CREATE') {
        this.box(one);
        ok();
      } else if (name === 'DELETE') {
        if (this.boxes.delete(one)) ok();
        else no('There is no such mailbox');
      } else if (name === 'RENAME') {
        for (const [path, box] of this.boxes)
          if (path === one || path.startsWith(`${one}/`)) {
            this.boxes.delete(path);
            this.boxes.set(`${two}${path.slice(one.length)}`, box);
          }
        ok();
      } else if (name === 'APPEND') {
        const raw = given.at(-1) ?? '';
        const made = this.put(one, raw, ...two.split(' ').filter(Boolean));
        ok(
          this.abilities.includes('UIDPLUS')
            ? `[APPENDUID ${this.boxes.get(one)?.era} ${made.uid}] `
            : '',
        );
      } else if (name === 'IDLE') {
        say('+ idling');
        const wake = (): void => say(`* ${open?.messages.length ?? 0} EXISTS`);
        this.waiting.add(wake);
        await lines.line();
        this.waiting.delete(wake);
        ok();
      } else if (!open) ok();
      else if (name === 'FETCH') {
        for (const message of this.select(one, open, uid)) {
          const parts: string[] = [`UID ${message.uid}`];
          if (two.includes('FLAGS')) parts.push(`FLAGS (${[...message.flags].join(' ')})`);
          if (two.includes('INTERNALDATE')) parts.push('INTERNALDATE "29-Dec-2026 08:00:00 -0800"');
          if (two.includes('BODYSTRUCTURE'))
            parts.push(`BODYSTRUCTURE ${partOf(message.raw).structure}`);
          for (const [, path = '', from] of two.matchAll(/BODY\.PEEK\[([^\]]+)\](<0)?/g))
            parts.push(
              `BODY[${path}]${from ? '<0>' : ''} ${literal(sectionOf(message.raw, path))}`,
            );
          say(`* ${open.messages.indexOf(message) + 1} FETCH (${parts.join(' ')})`);
        }
        ok();
      } else if (name === 'STORE') {
        for (const message of this.select(one, open, uid))
          for (const flag of three.split(' '))
            if (two.startsWith('+')) message.flags.add(flag);
            else message.flags.delete(flag);
        ok();
      } else if (name === 'MOVE' || name === 'COPY') {
        const box = open;
        const chosen = this.select(one, box, uid);
        const made = chosen.map((message) => this.put(two, message.raw, ...message.flags).uid);
        if (name === 'MOVE') box.messages = box.messages.filter((other) => !chosen.includes(other));
        const from = chosen.map((message) => message.uid).join(',');
        if (this.abilities.includes('UIDPLUS'))
          say(`* OK [COPYUID ${this.boxes.get(two)?.era} ${from} ${made.join(',')}] moved`);
        ok();
      } else if (name === 'EXPUNGE') {
        const chosen = this.select(one, open, uid);
        open.messages = open.messages.filter(
          (other) => !(chosen.includes(other) && other.flags.has(String.raw`\Deleted`)),
        );
        ok();
      } else if (name === 'SEARCH') {
        const wanted = words.at(-1) ?? '';
        const found = open.messages.filter(({ raw }) => fieldOf(raw, 'Message-ID') === wanted);
        say(`* SEARCH${found.map((message) => ` ${message.uid}`).join('')}`);
        ok();
      } else ok();
    }
  }
}
