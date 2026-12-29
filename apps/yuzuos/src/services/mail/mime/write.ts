/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { randomUUID } from 'node:crypto';
import type { Address, Outgoing, OutgoingFile } from '@kgx/desktop/programs';

/** Nothing that a person or another letter wrote begins a new line of a header. */
const oneLine = (text: string): string => text.replaceAll(/[\r\n\0]+/g, ' ').trim();
const isPlain = (text: string): boolean => /^[\x20-\x7e]*$/.test(text);

/** Letters outside of ASCII as words of at most 75 signs, none cut inside of a letter. */
export function encodeWords(text: string): string {
  const line = oneLine(text);
  if (isPlain(line) && !line.includes('=?')) return line;
  const words: string[] = [];
  let part = '';
  for (const letter of line) {
    if (Buffer.byteLength(part + letter) > 42) {
      words.push(part);
      part = '';
    }
    part += letter;
  }
  return [...words, part]
    .map((one) => `=?utf-8?B?${Buffer.from(one).toString('base64')}?=`)
    .join('\r\n ');
}

export function writeAddress({ name, address }: Address): string {
  const where = oneLine(address).replaceAll(/[<>\s]/g, '');
  const said = oneLine(name);
  if (said === '') return where;
  if (!isPlain(said)) return `${encodeWords(said)} <${where}>`;
  const quoted = /^[\w !#$%&'*+/=?^`{|}~-]+$/.test(said)
    ? said
    : `"${said.replaceAll(/["\\]/g, String.raw`\$&`)}"`;
  return `${quoted} <${where}>`;
}
const writePeople = (people: readonly Address[]): string => people.map(writeAddress).join(',\r\n ');

/** `Tue, 29 Dec 2026 08:15:00 -0800` */
export function writeDate(at: number): string {
  const day = new Date(at);
  const away = -day.getTimezoneOffset();
  const two = (value: number): string => String(Math.floor(value)).padStart(2, '0');
  const zone = `${away < 0 ? '-' : '+'}${two(Math.abs(away) / 60)}${two(Math.abs(away) % 60)}`;
  const wall = new Date(at + away * 60_000).toUTCString().replace(' GMT', '');
  return `${wall} ${zone}`;
}

export function toQuoted(text: string): string {
  const lines = text.replaceAll(/\r\n?|\n/g, '\n').split('\n');
  return lines
    .map((line) => {
      const signs = [...Buffer.from(line)].map((code, at, all) => {
        const last = at === all.length - 1;
        const same =
          (code > 32 && code < 127 && code !== 61) || ((code === 32 || code === 9) && !last);
        return same
          ? String.fromCharCode(code)
          : `=${code.toString(16).toUpperCase().padStart(2, '0')}`;
      });
      let [out, width] = ['', 0];
      for (const sign of signs) {
        if (width + sign.length > 75) {
          out += '=\r\n';
          width = 0;
        }
        out += sign;
        width += sign.length;
      }
      return out;
    })
    .join('\r\n');
}

interface Part {
  readonly head: readonly string[];
  readonly body: string;
}
const textPart = (type: string, text: string): Part => ({
  head: [`Content-Type: ${type}; charset=utf-8`, 'Content-Transfer-Encoding: quoted-printable'],
  body: toQuoted(text),
});
/** Names outside of ASCII as RFC 2231 has them, which all programs of today read. */
const named = (key: string, name: string): string => {
  const line = oneLine(name).replaceAll(/["\\/]/g, '_');
  const coded = encodeURIComponent(line).replaceAll(
    /['()*!]/g,
    (sign) => `%${sign.charCodeAt(0).toString(16).toUpperCase()}`,
  );
  return isPlain(line) ? `${key}="${line}"` : `${key}*=utf-8''${coded}`;
};
function filePart({ name, type, inside, bytes }: OutgoingFile): Part {
  const known = /^[\w.+-]+\/[\w.+-]+$/.test(type) ? type : 'application/octet-stream';
  return {
    head: [
      `Content-Type: ${known};\r\n ${named('name', name)}`,
      'Content-Transfer-Encoding: base64',
      `Content-Disposition: ${inside === null ? 'attachment' : 'inline'};\r\n ${named('filename', name)}`,
      ...(inside === null ? [] : [`Content-ID: <${oneLine(inside).replaceAll(/[<>\s]/g, '')}>`]),
    ],
    body: Buffer.from(bytes)
      .toString('base64')
      .replaceAll(/.{76}(?=.)/g, '$&\r\n'),
  };
}
function together(kind: string, parts: readonly Part[]): Part {
  const [only] = parts;
  if (parts.length === 1 && only) return only;
  const edge = `=_${randomUUID()}`;
  const all = parts.map(({ head, body }) => `--${edge}\r\n${head.join('\r\n')}\r\n\r\n${body}\r\n`);
  return {
    head: [`Content-Type: multipart/${kind};\r\n boundary="${edge}"`],
    body: `${all.join('')}--${edge}--`,
  };
}

/** A letter as it goes over the wire. Who gets it in secret is only in the copy of the sender. */
export function writeMessage(
  { message, body, files }: Pick<Outgoing, 'message' | 'body' | 'files'>,
  secret = false,
): Buffer {
  const inside = files.filter((file) => file.inside !== null && body.html !== null);
  const others = files.filter((file) => !inside.includes(file));
  const html =
    body.html === null
      ? []
      : [together('related', [textPart('text/html', body.html), ...inside.map(filePart)])];
  const letter = together('alternative', [textPart('text/plain', body.text), ...html]);
  const { head, body: content } = together('mixed', [letter, ...others.map(filePart)]);
  const names = (all: readonly string[]): string =>
    all.map((one) => oneLine(one).replaceAll(/\s/g, '')).join('\r\n ');
  const fields = [
    `Date: ${writeDate(message.at)}`,
    `From: ${writeAddress(message.from)}`,
    message.to.length > 0 && `To: ${writePeople(message.to)}`,
    message.cc.length > 0 && `Cc: ${writePeople(message.cc)}`,
    secret && message.bcc.length > 0 && `Bcc: ${writePeople(message.bcc)}`,
    message.reply.length > 0 && `Reply-To: ${writePeople(message.reply)}`,
    `Subject: ${encodeWords(message.subject)}`,
    message.name !== '' && `Message-ID: ${names([message.name])}`,
    message.after.length > 0 && `In-Reply-To: ${names(message.after.slice(-1))}`,
    message.after.length > 0 && `References: ${names(message.after.slice(-20))}`,
    'MIME-Version: 1.0',
    ...head,
  ].filter((line): line is string => typeof line === 'string');
  return Buffer.from(`${fields.join('\r\n')}\r\n\r\n${content}\r\n`);
}
