/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { Wire } from '../wire.js';

/** What a server says: words, pieces, `NIL` as null, and lists of them. */
export type Value = string | Buffer | null | readonly Value[];

export interface Said {
  /** `*`, `+`, or the name of the command that it answers. */
  readonly tag: string;
  /** `OK`, `NO`, `BAD`, `BYE` and `PREAUTH` say how it went. */
  readonly status: string | null;
  readonly code: readonly string[];
  readonly text: string;
  readonly values: readonly Value[];
}

class Reader {
  private piece = 0;
  private at = 0;
  constructor(private readonly pieces: readonly (string | Buffer)[]) {}

  /** The sign that is next; a piece of data counts as one. */
  private look(): string | Buffer | undefined {
    const piece = this.pieces[this.piece];
    if (typeof piece !== 'string') return piece;
    if (this.at < piece.length) return piece[this.at];
    this.piece += 1;
    this.at = 0;
    return this.pieces[this.piece] === undefined ? undefined : this.look();
  }
  private skip(): void {
    if (typeof this.pieces[this.piece] === 'string') this.at += 1;
    else {
      this.piece += 1;
      this.at = 0;
    }
  }
  private quoted(): string {
    let out = '';
    for (let sign = this.look(); sign !== undefined && sign !== '"'; sign = this.look()) {
      this.skip();
      if (sign === '\\') {
        sign = this.look() ?? '';
        this.skip();
      }
      out += String(sign);
    }
    this.skip();
    return Buffer.from(out, 'latin1').toString('utf8');
  }
  /** `BODY[HEADER.FIELDS (DATE)]<0>` is one word. */
  private word(): string {
    let [out, depth] = ['', 0];
    for (let sign = this.look(); typeof sign === 'string'; sign = this.look()) {
      if (depth === 0 && (sign === ' ' || sign === '(' || sign === ')')) break;
      if (sign === '[') depth += 1;
      if (sign === ']') depth -= 1;
      out += sign;
      this.skip();
    }
    return out;
  }
  list(deep = 0): readonly Value[] {
    const out: Value[] = [];
    for (let sign = this.look(); sign !== undefined; sign = this.look()) {
      if (typeof sign !== 'string') {
        out.push(sign);
        this.skip();
      } else if (sign === ' ') this.skip();
      else if (sign === ')') {
        this.skip();
        if (deep > 0) return out;
      } else if (sign === '(') {
        this.skip();
        if (deep > 60) throw new Error('The server sends what is no mail.');
        out.push(this.list(deep + 1));
      } else if (sign === '"') {
        this.skip();
        out.push(this.quoted());
      } else {
        const word = this.word();
        out.push(word.toUpperCase() === 'NIL' ? null : word);
      }
    }
    return out;
  }
}

/** Reads one answer, with the pieces of data in it. */
export async function hear(wire: Wire, wait?: number): Promise<Said> {
  const pieces: (string | Buffer)[] = [];
  for (;;) {
    const line = (await wire.read(wait)).toString('latin1');
    const [, size] = /\{(\d+)\}$/.exec(line) ?? [];
    if (size === undefined) {
      pieces.push(line);
      break;
    }
    pieces.push(line.slice(0, line.lastIndexOf('{')), await wire.bytes(Number(size)));
  }
  const first = typeof pieces[0] === 'string' ? pieces[0] : '';
  const [, tag = '', rest = ''] = /^(\S+) ?(.*)$/s.exec(first) ?? [];
  const [, status, , inside, text = ''] =
    /^(OK|NO|BAD|BYE|PREAUTH)\b ?(\[([^\]]*)\])? ?(.*)$/is.exec(rest) ?? [];
  const words = (said: string): string => Buffer.from(said, 'latin1').toString('utf8').trim();
  if (status !== undefined)
    return {
      tag,
      status: status.toUpperCase(),
      code: inside?.split(' ') ?? [],
      text: words(text),
      values: [],
    };
  if (tag === '+') return { tag, status: null, code: [], text: words(rest), values: [] };
  const values = new Reader([rest, ...pieces.slice(1)]).list();
  return { tag, status: null, code: [], text: '', values };
}

export const isList = (value: Value | undefined): value is readonly Value[] => Array.isArray(value);
export const textOf = (value: Value | undefined): string =>
  Buffer.isBuffer(value) ? value.toString('utf8') : typeof value === 'string' ? value : '';
/** `NAME value NAME value` by its names in large letters. */
export function pairs(values: readonly Value[]): ReadonlyMap<string, Value> {
  const out = new Map<string, Value>();
  for (let at = 0; at + 1 < values.length; at += 2)
    out.set(textOf(values[at]).toUpperCase(), values[at + 1] ?? null);
  return out;
}

/** Names of mailboxes come in a UTF-7 of their own: `&BB8EQAQ4BDIENQRC-`. */
export const readName = (name: string): string =>
  name.replaceAll(/&([^-]*)-/g, (_, coded: string) => {
    if (coded === '') return '&';
    const bytes = Buffer.from(coded.replaceAll(',', '/'), 'base64');
    return bytes
      .subarray(0, bytes.length - (bytes.length % 2))
      .swap16()
      .toString('utf16le');
  });
export const writeName = (name: string): string =>
  name.replaceAll('&', '&-').replaceAll(/[^\x20-\x7e]+/g, (part) => {
    const coded = Buffer.from(part, 'utf16le').swap16().toString('base64');
    return `&${coded.replace(/=+$/, '').replaceAll('/', ',')}-`;
  });
