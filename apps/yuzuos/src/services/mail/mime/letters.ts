/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

/** Quoted-printable as bytes. In a header `_` stands for a space. */
export function fromQuoted(text: string, header = false): Buffer {
  const out: number[] = [];
  const source = header
    ? text.replaceAll('_', ' ')
    : text.replaceAll(/=[ \t]*\r?\n|[ \t]*\r?\n/g, softly);
  for (let at = 0; at < source.length; at += 1) {
    const code = source.charCodeAt(at);
    const hex = code === 61 ? source.slice(at + 1, at + 3) : '';
    if (/^[\da-f]{2}$/i.test(hex)) {
      out.push(Number.parseInt(hex, 16));
      at += 2;
    } else out.push(code & 255);
  }
  return Buffer.from(out);
}
/** A line that ends with `=` goes on; spaces at the end of another are not its own. */
const softly = (end: string): string => (end.startsWith('=') ? '' : '\r\n');

/** The bytes of a part, as its `Content-Transfer-Encoding` says. */
export function decodePart(bytes: Buffer, encoding: string): Buffer {
  const how = encoding.trim().toLowerCase();
  if (how === 'base64') return Buffer.from(bytes.toString('latin1'), 'base64');
  if (how === 'quoted-printable') return fromQuoted(bytes.toString('latin1'));
  return bytes;
}

/** Letters of any age. A name of a charset that nobody knows is read as what fits. */
export function decodeText(bytes: Uint8Array, charset = ''): string {
  const name = charset.trim().toLowerCase();
  const known = name === '' || name === 'us-ascii' ? 'utf-8' : name;
  try {
    return new TextDecoder(known, { fatal: known === 'utf-8' }).decode(bytes);
  } catch {
    return new TextDecoder('windows-1252').decode(bytes);
  }
}

interface Word {
  readonly charset: string;
  readonly parts: Buffer[];
}
/** `=?utf-8?B?…?=` as letters. A letter may be cut between two words, so their bytes go together. */
export function decodeWords(text: string): string {
  const out: (string | Word)[] = [];
  let end = 0;
  for (const found of text.matchAll(/=\?([^?\s]+)\?([bq])\?([^?]*)\?=/gi)) {
    const [all, named = '', how = '', data = ''] = found;
    const between = text.slice(end, found.index);
    const charset = named.replace(/\*.*$/, '').toLowerCase();
    const bytes = how.toLowerCase() === 'b' ? Buffer.from(data, 'base64') : fromQuoted(data, true);
    const last = out.at(-1);
    // Only spaces between two words are not part of the text.
    const near = typeof last === 'object' && /^\s*$/.test(between);
    if (near && last.charset === charset) last.parts.push(bytes);
    else out.push(near ? '' : between, { charset, parts: [bytes] });
    end = found.index + all.length;
  }
  const letters = out.map((one) =>
    typeof one === 'string' ? one : decodeText(Buffer.concat(one.parts), one.charset),
  );
  return letters.join('') + text.slice(end);
}
