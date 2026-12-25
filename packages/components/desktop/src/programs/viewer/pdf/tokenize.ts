/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

export type PdfStreamToken =
  | { readonly kind: 'num'; readonly value: number }
  | { readonly kind: 'str'; readonly value: string }
  | { readonly kind: 'name'; readonly value: string }
  | { readonly kind: 'arr'; readonly value: readonly PdfStreamToken[] }
  | { readonly kind: 'op'; readonly value: string };

/** Tokenizes a PDF page content stream into operands and drawing/text operators. */
export function tokenizePdfStream(stream: string): readonly PdfStreamToken[] {
  const tokens: PdfStreamToken[] = [];
  let i = 0;
  const n = stream.length;

  const readString = (): string => {
    i += 1;
    let depth = 1;
    let out = '';
    while (i < n && depth > 0) {
      const ch = stream[i] ?? '';
      i += 1;
      if (ch === '\\') {
        const next = stream[i] ?? '';
        i += 1;
        if (next === 'n') out += '\n';
        else if (next === 'r') out += '\r';
        else if (next === 't') out += '\t';
        else if (next >= '0' && next <= '7') {
          let oct = next;
          for (
            let k = 0;
            k < 2 && i < n && (stream[i] ?? '') >= '0' && (stream[i] ?? '') <= '7';
            k += 1
          ) {
            oct += stream[i] ?? '';
            i += 1;
          }
          out += String.fromCharCode(parseInt(oct, 8) & 0xff);
        } else {
          out += next;
        }
      } else if (ch === '(') {
        depth += 1;
        out += '(';
      } else if (ch === ')') {
        depth -= 1;
        if (depth > 0) out += ')';
      } else {
        out += ch;
      }
    }
    return out;
  };

  const readHex = (): string => {
    i += 1;
    let hex = '';
    while (i < n && stream[i] !== '>') {
      const ch = stream[i] ?? '';
      if (!/\s/.test(ch)) hex += ch;
      i += 1;
    }
    if (stream[i] === '>') i += 1;
    if (hex.length % 2 === 1) hex += '0';
    let out = '';
    for (let k = 0; k < hex.length; k += 2) {
      out += String.fromCharCode(parseInt(hex.slice(k, k + 2), 16) || 0);
    }
    return out;
  };

  const readOne = (): PdfStreamToken | null => {
    while (i < n) {
      const ch = stream[i] ?? '';
      if (/\s/.test(ch)) i += 1;
      else if (ch === '%') {
        while (i < n && stream[i] !== '\n' && stream[i] !== '\r') i += 1;
      } else break;
    }
    if (i >= n) return null;
    const ch = stream[i] ?? '';
    if (ch === '(') return { kind: 'str', value: readString() };
    if (ch === '<' && stream[i + 1] !== '<') return { kind: 'str', value: readHex() };
    if (ch === '<' && stream[i + 1] === '<') {
      let depth = 0;
      while (i < n) {
        if (stream[i] === '<' && stream[i + 1] === '<') {
          depth += 1;
          i += 2;
        } else if (stream[i] === '>' && stream[i + 1] === '>') {
          depth -= 1;
          i += 2;
          if (depth <= 0) break;
        } else i += 1;
      }
      return readOne();
    }
    if (ch === '[') {
      i += 1;
      const items: PdfStreamToken[] = [];
      while (i < n) {
        while (i < n && /\s/.test(stream[i] ?? '')) i += 1;
        if (stream[i] === ']') {
          i += 1;
          break;
        }
        const item = readOne();
        if (!item) break;
        items.push(item);
      }
      return { kind: 'arr', value: items };
    }
    if (ch === '/') {
      i += 1;
      const start = i;
      while (i < n && !/[\s()<>[\]{}/%]/.test(stream[i] ?? '')) i += 1;
      return { kind: 'name', value: stream.slice(start, i) };
    }
    const start = i;
    while (i < n && !/[\s()<>[\]{}/%]/.test(stream[i] ?? '')) i += 1;
    const word = stream.slice(start, i);
    const num = Number(word);
    if (word !== '' && !Number.isNaN(num)) return { kind: 'num', value: num };
    return { kind: 'op', value: word };
  };

  while (i < n) {
    const tok = readOne();
    if (!tok) break;
    tokens.push(tok);
  }
  return tokens;
}
