/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

/** What printers are asked for, by the numbers of the standard (RFC 8011) and of CUPS. */
export const OP = {
  print: 0x0002,
  cancel: 0x0008,
  job: 0x0009,
  jobs: 0x000a,
  hold: 0x000c,
  release: 0x000d,
  restart: 0x000e,
  pause: 0x0010,
  resume: 0x0011,
  change: 0x0014,
  standard: 0x4001,
  printers: 0x4002,
  remove: 0x4004,
} as const;
export const GROUP = { operation: 1, job: 2, printer: 4 } as const;
const END = 3;

const TAG = {
  integer: 0x21,
  boolean: 0x22,
  enum: 0x23,
  resolution: 0x32,
  range: 0x33,
  begin: 0x34,
  textWithLanguage: 0x35,
  nameWithLanguage: 0x36,
  end: 0x37,
  name: 0x42,
  keyword: 0x44,
  uri: 0x45,
  charset: 0x47,
  language: 0x48,
  mime: 0x49,
} as const;
type Kind =
  'integer' | 'boolean' | 'enum' | 'name' | 'keyword' | 'uri' | 'charset' | 'language' | 'mime';

export interface Field {
  readonly kind: Kind;
  readonly name: string;
  readonly values: readonly (string | number | boolean)[];
}
export const field = (
  kind: Kind,
  name: string,
  ...values: readonly (string | number | boolean)[]
): Field => ({ kind, name, values });

export interface Asked {
  readonly op: number;
  readonly fields: readonly Field[];
  readonly job?: readonly Field[];
  readonly data?: Uint8Array;
}

const text = new TextEncoder();
/** The standard has names of at most 255 bytes, and no half letters in them. */
function short(value: string, most: number): Uint8Array {
  const all = text.encode(value);
  if (all.length <= most) return all;
  let end = most;
  while (end > 0 && ((all[end] ?? 0) & 0xc0) === 0x80) end -= 1;
  return all.subarray(0, end);
}

function bytesOf(kind: Kind, value: string | number | boolean): Uint8Array {
  if (typeof value === 'boolean') return Uint8Array.of(value ? 1 : 0);
  if (typeof value === 'number') {
    const four = new Uint8Array(4);
    new DataView(four.buffer).setInt32(0, value);
    return four;
  }
  return short(value, kind === 'uri' ? 1023 : 255);
}

export function writeIpp({ op, fields, job = [], data }: Asked, id: number): Uint8Array {
  const out: Uint8Array[] = [];
  const head = new Uint8Array(8);
  const view = new DataView(head.buffer);
  view.setUint16(0, 0x0200);
  view.setUint16(2, op);
  view.setUint32(4, id);
  out.push(head);
  const part = (bytes: Uint8Array): void => {
    out.push(Uint8Array.of(bytes.length >> 8, bytes.length & 255), bytes);
  };
  const group = (tag: number, list: readonly Field[]): void => {
    out.push(Uint8Array.of(tag));
    for (const { kind, name, values } of list)
      for (const [index, value] of values.entries()) {
        out.push(Uint8Array.of(TAG[kind]));
        part(index === 0 ? text.encode(name) : new Uint8Array());
        part(bytesOf(kind, value));
      }
  };
  // These two come first in every request.
  group(GROUP.operation, [
    field('charset', 'attributes-charset', 'utf-8'),
    field('language', 'attributes-natural-language', 'en'),
    ...fields,
  ]);
  if (job.length > 0) group(GROUP.job, job);
  out.push(Uint8Array.of(END));
  if (data) out.push(data);
  const all = new Uint8Array(out.reduce((sum, { length }) => sum + length, 0));
  let at = 0;
  for (const one of out) {
    all.set(one, at);
    at += one.length;
  }
  return all;
}

export type Value = string | number | boolean;
/** The values of a printer or a job; what this system has no use for is left out. */
export class Facts {
  constructor(private readonly known: ReadonlyMap<string, readonly Value[]>) {}
  all(name: string): readonly Value[] {
    return this.known.get(name) ?? [];
  }
  texts(name: string): readonly string[] {
    return this.all(name).filter((one) => typeof one === 'string');
  }
  numbers(name: string): readonly number[] {
    return this.all(name).filter((one) => typeof one === 'number');
  }
  text(name: string): string {
    return this.texts(name)[0] ?? '';
  }
  number(name: string): number | undefined {
    return this.numbers(name)[0];
  }
  is(name: string): boolean | undefined {
    return this.all(name).find((one) => typeof one === 'boolean');
  }
}
export interface Answer {
  readonly status: number;
  readonly groups: readonly { readonly tag: number; readonly facts: Facts }[];
}

const BROKEN = 'The answer of the printing service is not understood.';

function valueOf(tag: number, bytes: Uint8Array): Value | undefined {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (tag === TAG.integer || tag === TAG.enum)
    return bytes.length === 4 ? view.getInt32(0) : undefined;
  if (tag === TAG.boolean) return bytes.length === 1 ? bytes[0] === 1 : undefined;
  if (tag === TAG.textWithLanguage || tag === TAG.nameWithLanguage) {
    if (bytes.length < 4) return undefined;
    const from = 2 + view.getUint16(0);
    if (from + 2 > bytes.length) return undefined;
    return new TextDecoder().decode(bytes.subarray(from + 2, from + 2 + view.getUint16(from)));
  }
  return tag >= 0x40 && tag < 0x4a ? new TextDecoder().decode(bytes) : undefined;
}

/** Reads what a printer or the service said. It comes over the network: every length is checked. */
export function readIpp(bytes: Uint8Array): Answer {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (bytes.length < 9) throw new Error(BROKEN);
  const groups: { tag: number; facts: Facts }[] = [];
  let known = new Map<string, Value[]>();
  let name = '';
  // The parts of a value that has values in it carry names of their own.
  let deep = 0;
  let at = 8;
  const part = (): Uint8Array => {
    if (at + 2 > bytes.length) throw new Error(BROKEN);
    const from = at + 2;
    at = from + view.getUint16(at);
    if (at > bytes.length) throw new Error(BROKEN);
    return bytes.subarray(from, at);
  };
  for (;;) {
    const tag = bytes[at];
    if (tag === undefined) throw new Error(BROKEN);
    at += 1;
    if (tag === END) return { status: view.getUint16(2), groups };
    if (tag < 0x10) {
      known = new Map();
      deep = 0;
      groups.push({ tag, facts: new Facts(known) });
      continue;
    }
    const called = new TextDecoder().decode(part());
    const value = part();
    if (tag === TAG.end) deep = Math.max(0, deep - 1);
    if (called !== '' && deep === 0) name = called;
    if (tag === TAG.begin) deep += 1;
    if (deep > 0 || tag === TAG.end) continue;
    const read = valueOf(tag, value);
    if (read === undefined) continue;
    const list = known.get(name);
    if (list) list.push(read);
    else known.set(name, [read]);
  }
}
