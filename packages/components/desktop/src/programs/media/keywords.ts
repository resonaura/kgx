/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { chunkOf } from './png.js';

/*
 * Keywords of a picture, as other programs keep them: `dc:subject` in a packet of XMP, which lies in
 * a segment of a JPEG or a chunk of a PNG.
 */

const JPEG_HEAD = 'http://ns.adobe.com/xap/1.0/\0';
const PNG_HEAD = 'XML:com.adobe.xmp\0';
/** The length of a segment has two bytes, and counts itself. */
const SEGMENT = 0xffff - 2;

const ascii = (text: string): Uint8Array => Uint8Array.from(text, (char) => char.charCodeAt(0));
const begins = (bytes: Uint8Array, text: string, at: number): boolean =>
  at + text.length <= bytes.length &&
  [...text].every((char, index) => bytes[at + index] === char.charCodeAt(0));
const isJpeg = (bytes: Uint8Array): boolean => bytes[0] === 0xff && bytes[1] === 0xd8;
const isPng = (bytes: Uint8Array): boolean => begins(bytes, 'PNG', 1);

interface Place {
  /** Where the segment or the chunk lies, and where its words begin. */
  readonly start: number;
  readonly text: number;
  readonly end: number;
}

/** The packet, and where a new one may go. */
function look(bytes: Uint8Array): { readonly found: Place | null; readonly free: number } {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (isJpeg(bytes)) {
    let free = 2;
    for (let at = 2; at + 4 <= bytes.length && bytes[at] === 0xff;) {
      const kind = bytes[at + 1] ?? 0;
      if (kind === 0xda) break;
      const end = at + 2 + view.getUint16(at + 2);
      if (kind === 0xe1 && begins(bytes, JPEG_HEAD, at + 4))
        return { found: { start: at, text: at + 4 + JPEG_HEAD.length, end }, free };
      // After what says that this is a JPEG, and after the notes of the camera.
      if (kind === 0xe0 || kind === 0xe1) free = end;
      at = end;
    }
    return { found: null, free };
  }
  if (!isPng(bytes)) return { found: null, free: 0 };
  let free = 33;
  for (let at = 8; at + 12 <= bytes.length;) {
    const end = at + 12 + view.getUint32(at);
    if (begins(bytes, 'IDAT', at + 4)) break;
    if (begins(bytes, `iTXt${PNG_HEAD}`, at + 4)) {
      // Whether it is packed and how; then a language and a translated name, each up to a zero.
      const flags = at + 8 + PNG_HEAD.length;
      const language = bytes.indexOf(0, flags + 2);
      const text = bytes.indexOf(0, language + 1) + 1;
      if (bytes[flags] === 0 && language > 0 && text > 0 && text <= end - 4)
        return { found: { start: at, text, end }, free };
    }
    free = at === 8 ? end : free;
    at = end;
  }
  return { found: null, free };
}

const packetOf = (bytes: Uint8Array, { text, end }: Place): string =>
  new TextDecoder().decode(bytes.subarray(text, isPng(bytes) ? end - 4 : end));

const ENTITIES: Readonly<Record<string, string>> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
};
const plain = (text: string): string =>
  text.replace(/&(?:#x([\da-f]+)|#(\d+)|(\w+));/gi, (whole, hex, decimal, name) => {
    const code = hex ? parseInt(hex, 16) : decimal ? Number(decimal) : undefined;
    if (code !== undefined) return code <= 0x10ffff ? String.fromCodePoint(code) : whole;
    return ENTITIES[String(name)] ?? whole;
  });
const escaped = (text: string): string =>
  text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const SUBJECT = /<dc:subject\b[^>]*>([\s\S]*?)<\/dc:subject>/g;

/** A description that says nothing any more, once its keywords are taken out. */
const EMPTY = /<rdf:Description rdf:about=""(?: xmlns:[\w-]+="[^"]*")*>\s*<\/rdf:Description>/g;

/** Whether keywords can be written into a file of this name. */
export const takesKeywords = (name: string): boolean => /\.(jpe?g|png)$/i.test(name);

/** The words as they are kept: without spaces around them, and each once. */
export function tidyKeywords(words: readonly string[]): readonly string[] {
  const seen = new Set<string>();
  return words.flatMap((word) => {
    const trimmed = word.trim();
    const key = trimmed.toLowerCase();
    if (trimmed === '' || seen.has(key)) return [];
    seen.add(key);
    return [trimmed];
  });
}

export function keywordsOf(bytes: Uint8Array): readonly string[] {
  const { found } = look(bytes);
  if (!found) return [];
  const words = [...packetOf(bytes, found).matchAll(SUBJECT)].flatMap(([, inside = '']) =>
    [...inside.matchAll(/<rdf:li\b[^>]*>([\s\S]*?)<\/rdf:li>/g)].map(([, word = '']) =>
      plain(word),
    ),
  );
  return tidyKeywords(words);
}

function packetWith(before: string | null, words: readonly string[]): string {
  const items = words.map((word) => `<rdf:li>${escaped(word)}</rdf:li>`).join('');
  const subject =
    words.length === 0
      ? ''
      : '<rdf:Description rdf:about="" xmlns:dc="http://purl.org/dc/elements/1.1/">' +
        `<dc:subject><rdf:Bag>${items}</rdf:Bag></dc:subject></rdf:Description>`;
  const rest = before?.replace(SUBJECT, '').replace(EMPTY, '');
  const end = rest?.lastIndexOf('</rdf:RDF>') ?? -1;
  // What other programs wrote there stays.
  if (rest !== undefined && end >= 0) return rest.slice(0, end) + subject + rest.slice(end);
  return (
    '<?xpacket begin="\uFEFF" id="W5M0MpCehiHzreSzNTczkc9d"?><x:xmpmeta xmlns:x="adobe:ns:meta/">' +
    `<rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#">${subject}</rdf:RDF>` +
    '</x:xmpmeta><?xpacket end="w"?>'
  );
}

/** The same file with these keywords in place of those it had. Its picture is not touched. */
export function withKeywords(bytes: Uint8Array, words: readonly string[]): Uint8Array {
  if (!isJpeg(bytes) && !isPng(bytes)) return bytes;
  const { found, free } = look(bytes);
  if (!found && words.length === 0) return bytes;
  const packet = new TextEncoder().encode(
    packetWith(found ? packetOf(bytes, found) : null, tidyKeywords(words)),
  );
  let part: Uint8Array;
  if (isPng(bytes)) {
    const head = ascii(`${PNG_HEAD}\0\0\0\0`);
    const data = new Uint8Array(head.length + packet.length);
    data.set(head);
    data.set(packet, head.length);
    part = chunkOf('iTXt', data);
  } else {
    const head = ascii(JPEG_HEAD);
    const size = head.length + packet.length;
    if (size > SEGMENT) throw new Error('There are too many keywords for this file.');
    part = new Uint8Array(4 + size);
    part.set([0xff, 0xe1, (size + 2) >> 8, (size + 2) & 0xff]);
    part.set(head, 4);
    part.set(packet, 4 + head.length);
  }
  const [from, to] = found ? [found.start, found.end] : [free, free];
  const out = new Uint8Array(bytes.length - (to - from) + part.length);
  out.set(bytes.subarray(0, from));
  out.set(part, from);
  out.set(bytes.subarray(to), from + part.length);
  return out;
}
