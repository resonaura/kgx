/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

/** The characters that WinAnsiEncoding keeps at 0x80–0x9F, in order; a space where it has none. */
const HIGH = '€ ‚ƒ„…†‡ˆ‰Š‹Œ Ž  ‘’“”•–—˜™š›œ žŸ';

/** The text in the bytes of WinAnsiEncoding, or null when it has a character they cannot say. */
export function winAnsi(text: string): string | null {
  let out = '';
  for (const char of text) {
    const code = char.codePointAt(0) ?? 0;
    const high = char === ' ' ? -1 : HIGH.indexOf(char);
    if ((code >= 32 && code < 127) || (code >= 160 && code <= 255)) out += char;
    else if (high >= 0) out += String.fromCharCode(0x80 + high);
    else return null;
  }
  return out;
}

/** A string of bytes, written so that the file stays plain ASCII around its streams. */
export function pdfString(bytes: string): string {
  let out = '(';
  for (let at = 0; at < bytes.length; at += 1) {
    const code = bytes.charCodeAt(at) & 0xff;
    if (code === 40 || code === 41 || code === 92) out += `\\${String.fromCharCode(code)}`;
    else if (code >= 32 && code < 127) out += String.fromCharCode(code);
    else out += `\\${code.toString(8).padStart(3, '0')}`;
  }
  return `${out})`;
}

/** The bytes of a title or a name: ASCII as it is, everything else in UTF-16 with its mark. */
export function encodePdfText(text: string): string {
  if (/^[\x20-\x7e]*$/.test(text)) return text;
  let out = '\xfe\xff';
  for (let at = 0; at < text.length; at += 1) {
    const unit = text.charCodeAt(at);
    out += String.fromCharCode(unit >> 8, unit & 0xff);
  }
  return out;
}

export function decodePdfText(bytes: string): string {
  const raw = Uint8Array.from(bytes, (char) => char.charCodeAt(0) & 0xff);
  if (raw[0] === 0xfe && raw[1] === 0xff) {
    let out = '';
    for (let at = 2; at + 1 < raw.length; at += 2)
      out += String.fromCharCode(((raw[at] ?? 0) << 8) | (raw[at + 1] ?? 0));
    return out;
  }
  if (raw[0] === 0xef && raw[1] === 0xbb && raw[2] === 0xbf)
    return new TextDecoder().decode(raw.subarray(3));
  return new TextDecoder('windows-1252').decode(raw);
}
