/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { Address } from '@kgx/desktop/programs';
import { decodeText, decodeWords } from './letters.js';

/** The fields of a header by their names in small letters; a name may come more than once. */
export type Header = ReadonlyMap<string, readonly string[]>;

export function readHeader(bytes: Buffer): Header {
  const fields = new Map<string, string[]>();
  const text = decodeText(bytes);
  const [head = ''] = text.split(/\r?\n\r?\n/, 1);
  for (const line of head.replaceAll(/\r?\n(?=[ \t])/g, '').split(/\r?\n/)) {
    const [, name, value] = /^([!-9;-~]+)[ \t]*:(.*)$/.exec(line) ?? [];
    if (name === undefined || value === undefined) continue;
    const key = name.toLowerCase();
    fields.set(key, [...(fields.get(key) ?? []), value.trim()]);
  }
  return fields;
}
export const field = (header: Header, name: string): string => header.get(name)?.[0] ?? '';

/** Splits at a sign that is not in quotes, in brackets or in a comment. */
function split(text: string, signs: string): readonly string[] {
  const out: string[] = [];
  let [part, depth, quoted, angle] = ['', 0, false, false];
  for (let at = 0; at < text.length; at += 1) {
    const sign = text[at] ?? '';
    if (sign === '\\') {
      part += sign + (text[at + 1] ?? '');
      at += 1;
      continue;
    }
    if (sign === '"' && depth === 0) quoted = !quoted;
    else if (!quoted && sign === '(') depth += 1;
    else if (!quoted && sign === ')') depth = Math.max(0, depth - 1);
    else if (!quoted && depth === 0 && sign === '<') angle = true;
    else if (!quoted && depth === 0 && sign === '>') angle = false;
    if (!quoted && depth === 0 && !angle && signs.includes(sign)) {
      out.push(part);
      part = '';
    } else part += sign;
  }
  return [...out, part];
}
const plain = (name: string): string =>
  decodeWords(
    name
      .trim()
      .replace(/^"([\s\S]*)"$/, '$1')
      .replaceAll(/\\(.)/g, '$1'),
  )
    .replaceAll(/\s+/g, ' ')
    .trim();

/** `"Weber, Ines" <ines@example.com>, jun@example.com (Jun)`, and groups of them. */
export function readAddresses(text: string): readonly Address[] {
  return split(text, ',;').flatMap((one) => {
    // The name of a group stands before its people.
    const [, inside = one] =
      split(one, ':').length > 1 ? (/^[^:]*:([\s\S]*)$/.exec(one) ?? []) : [];
    const [, name = '', address = ''] = /^([\s\S]*)<([^<>]*)>[^<>]*$/.exec(inside) ?? [];
    if (address.trim() !== '') return [{ name: plain(name), address: address.trim() }];
    const [, bare = '', comment = ''] =
      /^\s*([^\s()"]+@[^\s()"]+)\s*(?:\(([\s\S]*)\))?/.exec(inside) ?? [];
    return bare === '' ? [] : [{ name: plain(comment), address: bare }];
  });
}

/** `text/html; charset="utf-8"; name*0*=…` with its parameters put together. */
export function readParameters(text: string): {
  readonly value: string;
  readonly parameters: Readonly<Record<string, string>>;
} {
  const [value = '', ...rest] = split(text, ';');
  const pairs = rest.flatMap((one): readonly (readonly [string, string])[] => {
    const [, name = '', given = ''] = /^\s*([^=\s]+)\s*=\s*([\s\S]*?)\s*$/.exec(one) ?? [];
    return name === ''
      ? []
      : [[name.toLowerCase(), given.replace(/^"([\s\S]*)"$/, '$1').replaceAll(/\\(.)/g, '$1')]];
  });
  return { value: value.trim().toLowerCase(), parameters: joinParameters(pairs) };
}

/** Puts `name*0*`, `name*1` and `name*` (RFC 2231) together to one `name`. */
export function joinParameters(
  pairs: readonly (readonly [name: string, value: string])[],
): Readonly<Record<string, string>> {
  const out: Record<string, string> = {};
  const parts = new Map<string, { at: number; coded: boolean; value: string }[]>();
  for (const [name, value] of pairs) {
    const [, base = '', at, coded] = /^([^*]+)(?:\*(\d+))?(\*)?$/.exec(name) ?? [];
    if (base === '') continue;
    if (at === undefined && coded === undefined) out[base] ??= decodeWords(value);
    else
      parts.set(base, [
        ...(parts.get(base) ?? []),
        { at: Number(at ?? 0), coded: coded !== undefined, value },
      ]);
  }
  for (const [name, all] of parts) {
    const sorted = all.toSorted((a, b) => a.at - b.at);
    const [, charset = ''] = /^([^']*)'[^']*'/.exec(sorted[0]?.value ?? '') ?? [];
    const bytes = sorted.map(({ value, coded }, at) => {
      if (!coded) return Buffer.from(value);
      const text = at === 0 ? value.replace(/^[^']*'[^']*'/, '') : value;
      return Buffer.from(
        text.replaceAll(/%([\da-f]{2})/gi, (_, hex: string) =>
          String.fromCharCode(Number.parseInt(hex, 16)),
        ),
        'latin1',
      );
    });
    out[name] = decodeText(Buffer.concat(bytes), charset);
  }
  return out;
}

export const readNames = (text: string): readonly string[] => text.match(/<[^<>\s]+>/g) ?? [];

/** Where one leaves a list: a page rather than a letter. */
export function leaveOf(header: Header): string | null {
  const all = readNames(field(header, 'list-unsubscribe')).map((one) => one.slice(1, -1));
  return (
    all.find((one) => /^https:/i.test(one)) ?? all.find((one) => /^mailto:/i.test(one)) ?? null
  );
}

/** What a header says of a letter. Without a date of its own it has the one of the server. */
export function letterOf(header: Header, arrived: number, now = Date.now()) {
  const people = (name: string): readonly Address[] => readAddresses(field(header, name));
  const said = Date.parse(field(header, 'date').replace(/\s*\([^)]*\)\s*$/, ''));
  const at = Number.isFinite(said) ? said : arrived;
  const after = [
    ...readNames(field(header, 'references')),
    ...readNames(field(header, 'in-reply-to')),
  ];
  return {
    from: people('from')[0] ?? people('sender')[0] ?? { name: '', address: '' },
    to: people('to'),
    cc: people('cc'),
    bcc: people('bcc'),
    reply: people('reply-to'),
    subject: decodeWords(field(header, 'subject')).replaceAll(/\s+/g, ' ').trim(),
    // Junk likes to come from the future, where it would stay on top.
    at: at > now + 86_400_000 ? arrived : at,
    name: readNames(field(header, 'message-id'))[0] ?? '',
    after: [...new Set(after)],
    leave: leaveOf(header),
  };
}
