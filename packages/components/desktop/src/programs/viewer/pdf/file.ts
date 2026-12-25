/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import {
  getField,
  indexOfAscii,
  isDict,
  isName,
  isRef,
  isStream,
  latin1,
  nameOf,
  Scanner,
  type PdfDict,
  type PdfStream,
  type PdfValue,
} from './objects.js';

/** The objects of a file by number, the newest version of each, and what its trailers name. */
export interface PdfObjects {
  readonly objects: ReadonlyMap<number, PdfValue>;
  readonly trailer: Readonly<Record<string, PdfValue>>;
  readonly deref: (value: PdfValue | undefined) => PdfValue | undefined;
}

async function inflate(bytes: Uint8Array, format: 'deflate' | 'deflate-raw'): Promise<Uint8Array> {
  const unpacker = new DecompressionStream(format);
  const writer = unpacker.writable.getWriter();
  // Bytes after the end of the data fail the writer; what came out before them is whole.
  const written = writer
    .write(new Uint8Array(bytes))
    .then(() => writer.close())
    .catch(() => undefined);
  const reader = unpacker.readable.getReader();
  const chunks: Uint8Array[] = [];
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      chunks.push(value);
    }
  } catch (error) {
    if (chunks.length === 0) throw error;
  }
  await written;
  const out = new Uint8Array(chunks.reduce((sum, chunk) => sum + chunk.byteLength, 0));
  let at = 0;
  for (const chunk of chunks) {
    out.set(chunk, at);
    at += chunk.byteLength;
  }
  return out;
}

/** The bytes a stream stands for. Filters of pictures are left alone. */
export async function decodeStream(stream: PdfStream): Promise<Uint8Array> {
  const filter = getField(stream.dict, 'Filter');
  const names = (Array.isArray(filter) ? filter : [filter]).filter(isName).map((one) => one.name);
  let { bytes } = stream;
  for (const name of names) {
    if (name === 'FlateDecode' || name === 'Fl') {
      bytes = await inflate(bytes, 'deflate').catch(() => inflate(bytes, 'deflate-raw'));
    } else if (name === 'ASCIIHexDecode' || name === 'AHx') {
      const hex = latin1(bytes).replace(/[^0-9a-fA-F]/g, '');
      bytes = Uint8Array.from({ length: Math.floor(hex.length / 2) }, (_, at) =>
        parseInt(hex.slice(at * 2, at * 2 + 2), 16),
      );
    } else {
      break;
    }
  }
  return bytes;
}

interface Placed {
  readonly value: PdfValue;
  /** Where in the file it is: a later version of an object replaces an earlier one. */
  readonly at: number;
}

/** A stream whose length is itself an object is measured once all objects are known. */
interface Unmeasured {
  readonly id: number;
  readonly start: number;
  readonly length: number;
}

function indexTop(bytes: Uint8Array): {
  readonly found: Map<number, Placed>;
  readonly unmeasured: readonly Unmeasured[];
  readonly rolls: readonly { readonly stream: PdfStream; readonly at: number }[];
} {
  const found = new Map<number, Placed>();
  const unmeasured: Unmeasured[] = [];
  const rolls: { stream: PdfStream; at: number }[] = [];
  const scanner = new Scanner(bytes);
  let pos = 0;
  while (pos < bytes.length) {
    const at = indexOfAscii(bytes, 'obj', pos);
    if (at < 0) break;
    const header = /(\d+)\s+(\d+)\s*$/.exec(latin1(bytes.subarray(Math.max(0, at - 24), at)));
    if (!header) {
      pos = at + 3;
      continue;
    }
    const id = Number(header[1]);
    scanner.pos = at + 3;
    const value = scanner.readValue();
    scanner.skipSpace();
    if (!isDict(value) || latin1(bytes.subarray(scanner.pos, scanner.pos + 6)) !== 'stream') {
      found.set(id, { value, at });
      const end = indexOfAscii(bytes, 'endobj', scanner.pos);
      pos = end >= 0 ? end + 6 : scanner.pos + 1;
      continue;
    }
    let start = scanner.pos + 6;
    if (bytes[start] === 13 && bytes[start + 1] === 10) start += 2;
    else if (bytes[start] === 10 || bytes[start] === 13) start += 1;
    const declared = getField(value, 'Length');
    const known = typeof declared === 'number' && start + declared <= bytes.length;
    const mark = indexOfAscii(bytes, 'endstream', known ? start + declared : start);
    const end = known ? start + declared : mark >= 0 ? mark : bytes.length;
    const stream: PdfStream = { kind: 'stream', dict: value, bytes: bytes.subarray(start, end) };
    found.set(id, { value: stream, at });
    if (isRef(declared)) unmeasured.push({ id, start, length: declared.ref });
    if (nameOf(getField(value, 'Type')) === 'ObjStm') rolls.push({ stream, at });
    pos = mark >= 0 ? mark + 9 : bytes.length;
  }
  return { found, unmeasured, rolls };
}

/** Objects kept together in one packed stream, as files since PDF 1.5 have them. */
async function unroll(stream: PdfStream): Promise<readonly (readonly [number, PdfValue])[]> {
  const count = getField(stream.dict, 'N');
  const first = getField(stream.dict, 'First');
  if (typeof count !== 'number' || typeof first !== 'number') return [];
  const data = await decodeStream(stream);
  const head = new Scanner(data);
  const places: (readonly [number, number])[] = [];
  for (let at = 0; at < count; at += 1) {
    const id = Number(head.readWord());
    const offset = Number(head.readWord());
    if (Number.isInteger(id) && Number.isInteger(offset)) places.push([id, offset]);
  }
  return places.map(([id, offset]) => [id, new Scanner(data, first + offset).readValue()] as const);
}

export async function readPdfObjects(bytes: Uint8Array): Promise<PdfObjects> {
  const { found, unmeasured, rolls } = indexTop(bytes);
  const trailer: Record<string, PdfValue> = {};
  const learn = (dict: PdfDict): void => {
    for (const key of ['Root', 'Info', 'Encrypt'])
      if (dict.entries[key] !== undefined) trailer[key] = dict.entries[key];
  };
  for (const { value } of found.values())
    if (isStream(value) && nameOf(getField(value.dict, 'Type')) === 'XRef') learn(value.dict);
  const scanner = new Scanner(bytes);
  for (let at = indexOfAscii(bytes, 'trailer', 0); at >= 0;) {
    scanner.pos = at + 7;
    const dict = scanner.readValue();
    if (isDict(dict)) learn(dict);
    at = indexOfAscii(bytes, 'trailer', at + 7);
  }
  for (const { id, start, length } of unmeasured) {
    const size = found.get(length)?.value;
    const placed = found.get(id);
    if (typeof size !== 'number' || !placed || !isStream(placed.value)) continue;
    if (start + size > bytes.length) continue;
    found.set(id, {
      at: placed.at,
      value: { ...placed.value, bytes: bytes.subarray(start, start + size) },
    });
  }
  // What a protected file packs away cannot be read here.
  for (const { stream, at } of trailer['Encrypt'] === undefined ? rolls : []) {
    for (const [id, value] of await unroll(stream).catch(() => [])) {
      const known = found.get(id);
      if (!known || known.at <= at) found.set(id, { value, at });
    }
  }
  const objects = new Map([...found].map(([id, placed]) => [id, placed.value] as const));
  const deref = (value: PdfValue | undefined): PdfValue | undefined => {
    let now = value;
    for (let step = 0; isRef(now) && step < 16; step += 1) now = objects.get(now.ref);
    return now;
  };
  return { objects, trailer, deref };
}
