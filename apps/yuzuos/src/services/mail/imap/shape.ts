/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { decodeWords } from '../mime/letters.js';
import { joinParameters } from '../mime/header.js';
import { nameFor, type Shape, type Slot } from '../mime/shape.js';
import type { MailAttachment } from '@kgx/desktop/programs';
import { isList, textOf, type Value } from './read.js';

/** A part that has text, and where the server has it: `1.2`. */
export interface TextPart {
  readonly section: string;
  readonly encoding: string;
  readonly charset: string;
  readonly size: number;
}

function parameters(value: Value | undefined): Readonly<Record<string, string>> {
  if (!isList(value)) return {};
  const pairs = value.flatMap((name, at): readonly (readonly [string, string])[] =>
    at % 2 === 0 ? [[textOf(name).toLowerCase(), textOf(value[at + 1])]] : [],
  );
  return joinParameters(pairs);
}

interface Found {
  readonly slots: readonly Slot<TextPart>[];
  readonly files: readonly MailAttachment[];
}
const both = (all: readonly Found[]): Found => ({
  slots: all.flatMap(({ slots }) => slots),
  files: all.flatMap(({ files }) => files),
});

function many(parts: readonly Value[], kind: string, section: string): Found {
  const found = parts.map((part, at) =>
    walk(part, section === '' ? `${at + 1}` : `${section}.${at + 1}`),
  );
  if (kind !== 'alternative') return both(found);
  // The same letter in several ways: the last one that is understood is the best.
  const { slots, files } = both(found);
  const plain = slots.findLast((slot) => slot.plain !== null)?.plain ?? null;
  const html = slots.findLast((slot) => slot.html !== null)?.html ?? null;
  return { slots: plain || html ? [{ plain, html }] : [], files };
}

function walk(value: Value, section: string): Found {
  if (!isList(value)) return { slots: [], files: [] };
  if (isList(value[0])) {
    const end = value.findIndex((one) => !isList(one));
    return many(
      value.slice(0, end < 0 ? undefined : end),
      textOf(value[end]).toLowerCase(),
      section,
    );
  }
  const [group, kind, given, id, , how, size] = value;
  const type = `${textOf(group)}/${textOf(kind)}`.toLowerCase();
  const own = parameters(given);
  // Texts have a count of lines after the size, letters inside of letters much more.
  const after = type.startsWith('text/') ? 8 : type === 'message/rfc822' ? 10 : 7;
  const rest = value.slice(after);
  const disposition = rest.find(isList);
  const way = isList(disposition) ? textOf(disposition[0]).toLowerCase() : '';
  const named = isList(disposition) ? parameters(disposition[1]) : {};
  const name = named.filename ?? own.name ?? '';
  const encoding = textOf(how).toLowerCase();
  const here = section || '1';
  const bytes = Number(textOf(size)) || 0;
  const text = type === 'text/plain' || type === 'text/html';
  if (text && way !== 'attachment' && name === '') {
    const part = { section: here, encoding, charset: own.charset ?? '', size: bytes };
    const html = type === 'text/html';
    return { slots: [{ plain: html ? null : part, html: html ? part : null }], files: [] };
  }
  const inside = textOf(id).replaceAll(/[<>\s]/g, '');
  const file: MailAttachment = {
    id: `${here}/${encoding}`,
    name: nameFor(decodeWords(name), type),
    type,
    // Base64 says three bytes with four signs, and has line ends as well.
    size: encoding === 'base64' ? Math.floor((bytes * 57) / 78) : bytes,
    inside: inside !== '' && way !== 'attachment' ? inside : null,
  };
  return { slots: [], files: [file] };
}

/** Reads `BODYSTRUCTURE`: which parts are the letter, and which came with it. */
export const shapeOf = (value: Value | undefined): Shape<TextPart> => walk(value ?? null, '');
