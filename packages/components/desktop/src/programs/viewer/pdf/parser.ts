/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import {
  normalizeRotation,
  type MarkupItem,
  type PdfDocumentModel,
  type PdfEmbeddedImage,
  type PdfPageModel,
} from './types.js';

type PdfRef = { readonly kind: 'ref'; readonly ref: number; readonly gen: number };
type PdfDict = { readonly kind: 'dict'; readonly entries: Readonly<Record<string, PdfValue>> };
type PdfStream = { readonly kind: 'stream'; readonly dict: PdfDict; readonly bytes: Uint8Array };
type PdfValue =
  null | boolean | number | string | PdfRef | readonly PdfValue[] | PdfDict | PdfStream;

const isDict = (v: PdfValue | undefined): v is PdfDict =>
  typeof v === 'object' && v !== null && 'kind' in v && v.kind === 'dict';
const isStream = (v: PdfValue | undefined): v is PdfStream =>
  typeof v === 'object' && v !== null && 'kind' in v && v.kind === 'stream';
const isRef = (v: PdfValue | undefined): v is PdfRef =>
  typeof v === 'object' && v !== null && 'kind' in v && v.kind === 'ref';
const getField = (dict: PdfDict, key: string): PdfValue | undefined => dict.entries[key];

const latin1 = (bytes: Uint8Array): string => {
  let out = '';
  for (let i = 0; i < bytes.length; i += 1) out += String.fromCharCode(bytes[i] ?? 0);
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

class Scanner {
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
        if (typeof keyVal !== 'string' || !keyVal.startsWith('/')) break;
        dict[keyVal.slice(1)] = this.readValue();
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
      return '/' + latin1(this.data.subarray(start, this.pos));
    }

    const word = this.readWord();
    if (word === 'true') return true;
    if (word === 'false') return false;
    if (word === 'null' || word === '') return null;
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

function indexOfAscii(haystack: Uint8Array, needle: string, from: number): number {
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

async function decompress(
  bytes: Uint8Array,
  format: 'deflate' | 'deflate-raw',
): Promise<Uint8Array> {
  if (typeof DecompressionStream === 'undefined') return bytes;
  const ds = new DecompressionStream(format);
  const writer = ds.writable.getWriter();
  const safe = new Uint8Array(bytes.byteLength);
  safe.set(bytes);
  void writer.write(safe).then(() => writer.close());
  const reader = ds.readable.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value);
    total += value.byteLength;
  }
  const out = new Uint8Array(total);
  let at = 0;
  for (const chunk of chunks) {
    out.set(chunk, at);
    at += chunk.byteLength;
  }
  return out;
}

async function decodeStream(stream: PdfStream): Promise<Uint8Array> {
  const rawFilter = getField(stream.dict, 'Filter');
  const filters = Array.isArray(rawFilter)
    ? rawFilter.filter((f): f is string => typeof f === 'string')
    : typeof rawFilter === 'string'
      ? [rawFilter]
      : [];
  let bytes = stream.bytes;
  for (const filter of filters) {
    if (filter === '/FlateDecode') {
      try {
        bytes = await decompress(bytes, 'deflate');
      } catch {
        try {
          bytes = await decompress(bytes, 'deflate-raw');
        } catch {
          return bytes;
        }
      }
    } else if (filter === '/ASCIIHexDecode') {
      const hex = latin1(bytes).replace(/[^0-9a-fA-F]/g, '');
      const out = new Uint8Array(Math.floor(hex.length / 2));
      for (let i = 0; i < out.length; i += 1) {
        out[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16) || 0;
      }
      bytes = out;
    }
  }
  return bytes;
}

function parseMarkupJson(raw: string): readonly MarkupItem[] {
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (item): item is MarkupItem =>
        typeof item === 'object' &&
        item !== null &&
        typeof (item as Record<string, unknown>)['id'] === 'string' &&
        typeof (item as Record<string, unknown>)['kind'] === 'string',
    );
  } catch {
    return [];
  }
}

/** Parses a real `%PDF` binary into an editable document model with pages, streams, images, and markup. */
export async function parsePdf(bytes: Uint8Array): Promise<PdfDocumentModel> {
  const objects = new Map<number, PdfValue>();
  const scanner = new Scanner(bytes);

  // Locate indirect objects (`N M obj ... endobj`)
  let pos = 0;
  while (pos < bytes.length) {
    const objIdx = indexOfAscii(bytes, ' obj', pos);
    if (objIdx < 0) break;
    // Scan backwards from objIdx for `<num> <gen>`
    let start = objIdx - 1;
    while (start > 0 && bytes[start] !== 10 && bytes[start] !== 13 && bytes[start] !== 37) {
      start -= 1;
    }
    const header = latin1(bytes.subarray(start, objIdx)).trim();
    const match = /(\d+)\s+(\d+)$/.exec(header);
    if (!match) {
      pos = objIdx + 4;
      continue;
    }
    const objNum = Number(match[1]);
    scanner.pos = objIdx + 4;
    const value = scanner.readValue();
    scanner.skipSpace();
    if (isDict(value) && latin1(bytes.subarray(scanner.pos, scanner.pos + 6)) === 'stream') {
      scanner.pos += 6;
      if (bytes[scanner.pos] === 13 && bytes[scanner.pos + 1] === 10) scanner.pos += 2;
      else if (bytes[scanner.pos] === 10 || bytes[scanner.pos] === 13) scanner.pos += 1;
      const streamStart = scanner.pos;
      const declaredLen =
        typeof getField(value, 'Length') === 'number'
          ? (getField(value, 'Length') as number)
          : undefined;
      let streamEnd =
        declaredLen !== undefined && streamStart + declaredLen <= bytes.length
          ? streamStart + declaredLen
          : indexOfAscii(bytes, 'endstream', streamStart);
      if (streamEnd < streamStart) streamEnd = bytes.length;
      const endTag = indexOfAscii(bytes, 'endstream', streamEnd);
      objects.set(objNum, {
        kind: 'stream',
        dict: value,
        bytes: bytes.subarray(streamStart, streamEnd),
      });
      pos = endTag >= 0 ? endTag + 9 : streamEnd;
    } else {
      objects.set(objNum, value);
      const endObj = indexOfAscii(bytes, 'endobj', scanner.pos);
      pos = endObj >= 0 ? endObj + 6 : scanner.pos + 1;
    }
  }

  // Locate trailer dict for Root & Info
  let rootRef: PdfValue | undefined;
  let infoRef: PdfValue | undefined;
  let trailerPos = indexOfAscii(bytes, 'trailer', 0);
  while (trailerPos >= 0) {
    scanner.pos = trailerPos + 7;
    const tr = scanner.readValue();
    if (isDict(tr)) {
      if (getField(tr, 'Root')) rootRef = getField(tr, 'Root');
      if (getField(tr, 'Info')) infoRef = getField(tr, 'Info');
    }
    trailerPos = indexOfAscii(bytes, 'trailer', trailerPos + 7);
  }

  const deref = (val: PdfValue | undefined): PdfValue | undefined =>
    isRef(val) ? objects.get(val.ref) : val;

  // Fallback: find Catalog directly if no trailer (e.g., xref stream PDF 1.5+)
  let catalog = deref(rootRef);
  if (!isDict(catalog)) {
    for (const val of objects.values()) {
      if (isDict(val) && getField(val, 'Type') === '/Catalog') {
        catalog = val;
        break;
      }
    }
  }

  const infoVal = deref(infoRef);
  const info = isDict(infoVal) ? infoVal.entries : {};
  const title = typeof info['Title'] === 'string' ? info['Title'] : '';
  const author = typeof info['Author'] === 'string' ? info['Author'] : '';
  const subject = typeof info['Subject'] === 'string' ? info['Subject'] : '';

  const pages: PdfPageModel[] = [];
  const collectPages = async (
    nodeVal: PdfValue | undefined,
    inheritedBox: readonly number[],
    inheritedRotate: number,
  ): Promise<void> => {
    const node = deref(nodeVal);
    if (!isDict(node)) return;
    const rawBox = deref(getField(node, 'MediaBox'));
    const box =
      Array.isArray(rawBox) && rawBox.length >= 4
        ? rawBox.map((v) => (typeof v === 'number' ? v : 0))
        : inheritedBox;
    const rawRot = getField(node, 'Rotate');
    const rot = typeof rawRot === 'number' ? rawRot : inheritedRotate;
    if (getField(node, 'Type') === '/Pages') {
      const kids = deref(getField(node, 'Kids'));
      if (Array.isArray(kids)) {
        for (const kid of kids) await collectPages(kid, box, rot);
      }
      return;
    }
    if (getField(node, 'Type') !== '/Page') return;

    const width = Math.max(72, Math.abs((box[2] ?? 612) - (box[0] ?? 0)));
    const height = Math.max(72, Math.abs((box[3] ?? 792) - (box[1] ?? 0)));
    const contents = deref(getField(node, 'Contents'));
    const streamParts: string[] = [];
    const appendContent = async (val: PdfValue | undefined): Promise<void> => {
      const resolved = deref(val);
      if (isStream(resolved)) {
        const decoded = await decodeStream(resolved);
        streamParts.push(new TextDecoder('latin1').decode(decoded));
      } else if (Array.isArray(resolved)) {
        for (const item of resolved) await appendContent(item);
      }
    };
    await appendContent(contents);

    const images: Record<string, PdfEmbeddedImage> = {};
    const resources = deref(getField(node, 'Resources'));
    if (isDict(resources)) {
      const xobjs = deref(getField(resources, 'XObject'));
      if (isDict(xobjs)) {
        for (const [name, xRef] of Object.entries(xobjs.entries)) {
          const xObj = deref(xRef);
          if (!isStream(xObj) || getField(xObj.dict, 'Subtype') !== '/Image') continue;
          const rawW = getField(xObj.dict, 'Width');
          const rawH = getField(xObj.dict, 'Height');
          const imgW = typeof rawW === 'number' ? rawW : 0;
          const imgH = typeof rawH === 'number' ? rawH : 0;
          if (imgW <= 0 || imgH <= 0) continue;
          const filter = getField(xObj.dict, 'Filter');
          if (filter === '/DCTDecode') {
            images[name] = { width: imgW, height: imgH, data: xObj.bytes, format: 'jpeg' };
          } else {
            const decoded = await decodeStream(xObj);
            const cs = getField(xObj.dict, 'ColorSpace');
            images[name] = {
              width: imgW,
              height: imgH,
              data: decoded,
              format: cs === '/DeviceGray' ? 'gray' : 'rgb',
            };
          }
        }
      }
    }

    let markup: readonly MarkupItem[] = [];
    const savedMarkup = deref(getField(node, 'YuzuMarkup'));
    if (isStream(savedMarkup)) {
      const decoded = await decodeStream(savedMarkup);
      markup = parseMarkupJson(new TextDecoder().decode(decoded));
    } else if (typeof savedMarkup === 'string') {
      markup = parseMarkupJson(savedMarkup);
    }

    pages.push({
      id: `page-${pages.length + 1}`,
      width,
      height,
      rotation: normalizeRotation(rot),
      stream: streamParts.join('\n'),
      ...(Object.keys(images).length > 0 ? { images } : {}),
      markup,
    });
  };

  if (isDict(catalog)) {
    await collectPages(getField(catalog, 'Pages'), [0, 0, 612, 792], 0);
  }
  if (pages.length === 0) {
    pages.push({
      id: 'page-1',
      width: 612,
      height: 792,
      rotation: 0,
      stream:
        'BT /F2 18 Tf 72 700 Td (PDF Document) Tj /F1 12 Tf 0 -28 Td (This PDF uses advanced streams; you can still annotate and export pages.) Tj ET',
      markup: [],
    });
  }

  return { title, author, subject, pages };
}
