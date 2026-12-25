/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

export type PdfName = { readonly kind: 'name'; readonly name: string };
export type PdfRef = { readonly kind: 'ref'; readonly ref: number; readonly gen: number };
export type PdfDict = {
  readonly kind: 'dict';
  readonly entries: Readonly<Record<string, PdfValue>>;
};
export type PdfStream = {
  readonly kind: 'stream';
  readonly dict: PdfDict;
  readonly bytes: Uint8Array;
};
export type PdfValue =
  null | boolean | number | string | PdfName | PdfRef | readonly PdfValue[] | PdfDict | PdfStream;

export const isDict = (v: PdfValue | undefined): v is PdfDict =>
  typeof v === 'object' && v !== null && 'kind' in v && v.kind === 'dict';
export const isStream = (v: PdfValue | undefined): v is PdfStream =>
  typeof v === 'object' && v !== null && 'kind' in v && v.kind === 'stream';
export const isRef = (v: PdfValue | undefined): v is PdfRef =>
  typeof v === 'object' && v !== null && 'kind' in v && v.kind === 'ref';
export const isName = (v: PdfValue | undefined): v is PdfName =>
  typeof v === 'object' && v !== null && 'kind' in v && v.kind === 'name';
/** The name a value holds, without its slash. */
export const nameOf = (v: PdfValue | undefined): string => (isName(v) ? v.name : '');
export const getField = (dict: PdfDict, key: string): PdfValue | undefined => dict.entries[key];

export const latin1 = (bytes: Uint8Array): string => {
  let out = '';
  for (let at = 0; at < bytes.length; at += 4096)
    out += String.fromCharCode(...bytes.subarray(at, at + 4096));
  return out;
};

function isWhitespace(c: number): boolean {
  return c === 0 || c === 9 || c === 10 || c === 12 || c === 13 || c === 32;
}
function isDelimiter(c: number): boolean {
  return (
    c === 40 ||
    c === 41 ||
    c === 60 ||
    c === 62 ||
    c === 91 ||
    c === 93 ||
    c === 123 ||
    c === 125 ||
    c === 47 ||
    c === 37
  );
}

export class Scanner {
  pos: number;
  constructor(
    readonly data: Uint8Array,
    start = 0,
  ) {
    this.pos = start;
  }

  skipSpace(): void {
    const { data } = this;
    while (this.pos < data.length) {
      const c = data[this.pos] ?? 0;
      if (isWhitespace(c)) {
        this.pos += 1;
      } else if (c === 37) {
        // % comment
        while (this.pos < data.length && data[this.pos] !== 10 && data[this.pos] !== 13) {
          this.pos += 1;
        }
      } else {
        break;
      }
    }
  }

  readWord(): string {
    this.skipSpace();
    const start = this.pos;
    while (this.pos < this.data.length) {
      const c = this.data[this.pos] ?? 0;
      if (isWhitespace(c) || isDelimiter(c)) break;
      this.pos += 1;
    }
    return latin1(this.data.subarray(start, this.pos));
  }

  readLiteralString(): string {
    this.pos += 1; // skip '('
    let depth = 1;
    let out = '';
    while (this.pos < this.data.length && depth > 0) {
      const c = this.data[this.pos] ?? 0;
      this.pos += 1;
      if (c === 92) {
        const next = this.data[this.pos] ?? 0;
        this.pos += 1;
        if (next === 110) out += '\n';
        else if (next === 114) out += '\r';
        else if (next === 116) out += '\t';
        else if (next === 98) out += '\b';
        else if (next === 102) out += '\f';
        else if (next === 10 || next === 13) {
          if (next === 13 && this.data[this.pos] === 10) this.pos += 1;
        } else if (next >= 48 && next <= 55) {
          let oct = String.fromCharCode(next);
          for (let k = 0; k < 2; k += 1) {
            const d = this.data[this.pos] ?? 0;
            if (d >= 48 && d <= 55) {
              oct += String.fromCharCode(d);
              this.pos += 1;
            } else break;
          }
          out += String.fromCharCode(parseInt(oct, 8) & 0xff);
        } else {
          out += String.fromCharCode(next);
        }
      } else if (c === 40) {
        depth += 1;
        out += '(';
      } else if (c === 41) {
        depth -= 1;
        if (depth > 0) out += ')';
      } else {
        out += String.fromCharCode(c);
      }
    }
    return out;
  }

  readHexString(): string {
    this.pos += 1; // skip '<'
    let hex = '';
    while (this.pos < this.data.length && this.data[this.pos] !== 62) {
      const c = this.data[this.pos] ?? 0;
      if (!isWhitespace(c)) hex += String.fromCharCode(c);
      this.pos += 1;
    }
    if (this.data[this.pos] === 62) this.pos += 1;
    if (hex.length % 2 === 1) hex += '0';
    let out = '';
    for (let i = 0; i < hex.length; i += 2) {
      out += String.fromCharCode(parseInt(hex.slice(i, i + 2), 16) || 0);
    }
    return out;
  }

  readValue(): PdfValue {
    this.skipSpace();
    if (this.pos >= this.data.length) return null;
    const c = this.data[this.pos] ?? 0;
    const next = this.data[this.pos + 1] ?? 0;

    if (c === 60 && next === 60) {
      this.pos += 2;
      const dict: Record<string, PdfValue> = {};
      while (this.pos < this.data.length) {
        this.skipSpace();
        if (this.data[this.pos] === 62 && this.data[this.pos + 1] === 62) {
          this.pos += 2;
          break;
        }
        const keyVal = this.readValue();
        if (!isName(keyVal)) break;
        dict[keyVal.name] = this.readValue();
      }
      return { kind: 'dict', entries: dict };
    }
    if (c === 60) return this.readHexString();
    if (c === 40) return this.readLiteralString();
    if (c === 91) {
      this.pos += 1;
      const list: PdfValue[] = [];
      while (this.pos < this.data.length) {
        this.skipSpace();
        if (this.data[this.pos] === 93) {
          this.pos += 1;
          break;
        }
        const item = this.readValue();
        list.push(item);
      }
      return list;
    }
    if (c === 47) {
      this.pos += 1;
      const start = this.pos;
      while (this.pos < this.data.length) {
        const ch = this.data[this.pos] ?? 0;
        if (isWhitespace(ch) || isDelimiter(ch)) break;
        this.pos += 1;
      }
      return { kind: 'name', name: latin1(this.data.subarray(start, this.pos)) };
    }

    const word = this.readWord();
    if (word === 'true') return true;
    if (word === 'false') return false;
    if (word === 'null') return null;
    if (word === '') {
      // A stray closing mark: step over it, or a list would never end.
      this.pos += 1;
      return null;
    }
    const num = Number(word);
    if (!Number.isNaN(num)) {
      const saved = this.pos;
      const w2 = this.readWord();
      const gen = Number(w2);
      if (w2 !== '' && !Number.isNaN(gen) && Number.isInteger(num) && Number.isInteger(gen)) {
        const w3 = this.readWord();
        if (w3 === 'R') return { kind: 'ref', ref: num, gen };
      }
      this.pos = saved;
      return num;
    }
    return word;
  }
}

export function indexOfAscii(haystack: Uint8Array, needle: string, from: number): number {
  const len = needle.length;
  const limit = haystack.length - len;
  const first = needle.charCodeAt(0);
  for (let i = from; i <= limit; i += 1) {
    if (haystack[i] !== first) continue;
    let ok = true;
    for (let j = 1; j < len; j += 1) {
      if (haystack[i + j] !== needle.charCodeAt(j)) {
        ok = false;
        break;
      }
    }
    if (ok) return i;
  }
  return -1;
}
