/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { plainHtml, type MailAttachment, type MailBody } from '@kgx/desktop/programs';

/** Text of a letter that is read: as words, as HTML, or as both, which then say the same. */
export interface Slot<Part> {
  readonly plain: Part | null;
  readonly html: Part | null;
}
/** What a letter is made of, whatever the server speaks. */
export interface Shape<Part> {
  readonly slots: readonly Slot<Part>[];
  readonly files: readonly MailAttachment[];
}

const SIGNS: Readonly<Record<string, string>> = { '&': '&amp;', '<': '&lt;', '>': '&gt;' };
const asHtml = (text: string): string =>
  `<div style="white-space:pre-wrap">${text.replaceAll(/[&<>]/g, (sign) => SIGNS[sign] ?? sign)}</div>`;

/** Puts the texts of a letter together, once they are there. */
export function bodyOf<Part>(
  { slots }: Shape<Part>,
  textOf: (part: Part) => string | undefined,
): MailBody {
  const said = slots.map(({ plain, html }) => ({
    plain: plain && (textOf(plain) ?? null),
    html: html && (textOf(html) ?? null),
  }));
  const words = said.map(({ plain, html }) => plain?.trim() || (html ? plainHtml(html) : ''));
  const text = words.filter(Boolean).join('\n\n').replaceAll('\r\n', '\n').trim();
  if (said.every(({ html }) => html === null)) return { text, html: null };
  return { text, html: said.map(({ plain, html }) => html ?? asHtml(plain ?? '')).join('\n') };
}

/** A name for what came without one: `image.png`. */
export function nameFor(given: string, type: string): string {
  const name = given.replaceAll(/[\\/\p{Cc}]/gu, '_').trim();
  if (name !== '' && !/^\.+$/.test(name)) return name.slice(0, 200);
  const [group = 'file', kind = ''] = type.split('/');
  if (type === 'message/rfc822') return 'message.eml';
  const end = { jpeg: 'jpg', plain: 'txt', 'svg+xml': 'svg', 'octet-stream': 'bin' }[kind] ?? kind;
  return `${group === 'application' ? 'file' : group}.${end.replaceAll(/[^\w]/g, '') || 'bin'}`;
}
