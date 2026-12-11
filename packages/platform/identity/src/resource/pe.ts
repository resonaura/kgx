/* SPDX-License-Identifier: Apache-2.0. */
import { ByteReader, ByteWriter } from './bytes.js';
import type { Resource, ResourceKey } from './table.js';

const FILE_ALIGNMENT = 0x200;
const SECTION_ALIGNMENT = 0x1000;
const RSRC_RVA = 0x1000;
const PE_OFFSET = 0x80;
/** File offset of the optional header's CheckSum field. */
const CHECKSUM_OFFSET = PE_OFFSET + 4 + 20 + 64;

const alignUp = (value: number, alignment: number) => Math.ceil(value / alignment) * alignment;

/** Strings sort before ids, strings by their upper-case code units, ids by value. */
function compareKeys(a: ResourceKey, b: ResourceKey): number {
  if (typeof a === 'string' && typeof b === 'string') {
    const [x, y] = [a.toUpperCase(), b.toUpperCase()];
    return x < y ? -1 : x > y ? 1 : 0;
  }
  if (typeof a === 'string') return -1;
  if (typeof b === 'string') return 1;
  return a - b;
}

const sameKey = (a: ResourceKey, b: ResourceKey) =>
  typeof a === typeof b && (typeof a === 'string' ? compareKeys(a, b) === 0 : a === b);

function groupBy<T>(items: readonly T[], key: (item: T) => ResourceKey): [ResourceKey, T[]][] {
  const groups: [ResourceKey, T[]][] = [];
  for (const item of items) {
    const k = key(item);
    const group = groups.find(([existing]) => sameKey(existing, k));
    if (group) group[1].push(item);
    else groups.push([k, [item]]);
  }
  return groups.sort(([a], [b]) => compareKeys(a, b));
}

/** The `.rsrc` section: three directory levels (type, name, language), strings, data entries, data. */
function resourceSection(resources: readonly Resource[]): Uint8Array {
  const types = groupBy(resources, (r) => r.type).map(([type, items]) => ({
    type,
    names: groupBy(items, (r) => r.name).map(([name, byName]) => ({
      name,
      languages: [...byName].sort((a, b) => a.language - b.language),
    })),
  }));
  for (const { names } of types) {
    for (const { languages } of names) {
      const duplicate = languages.find(
        (r, i) => i > 0 && languages[i - 1]?.language === r.language,
      );
      if (duplicate) throw new Error(`Resource ${duplicate.type}/${duplicate.name} appears twice.`);
    }
  }
  const dirSize = (count: number) => 16 + count * 8;
  let offset = dirSize(types.length);
  const typeDirs = types.map(({ names }) => {
    const at = offset;
    offset += dirSize(names.length);
    return at;
  });
  const nameDirs = types.map(({ names }) =>
    names.map(({ languages }) => {
      const at = offset;
      offset += dirSize(languages.length);
      return at;
    }),
  );
  const strings = new Map<string, number>();
  for (const key of types.flatMap(({ type, names }) => [type, ...names.map((n) => n.name)])) {
    if (typeof key !== 'string') continue;
    const upper = key.toUpperCase();
    if (strings.has(upper)) continue;
    strings.set(upper, offset);
    offset += 2 + upper.length * 2;
  }
  offset = alignUp(offset, 4);
  const leaves = types.flatMap(({ names }) => names.flatMap(({ languages }) => languages));
  const entries = new Map<Resource, number>();
  for (const leaf of leaves) {
    entries.set(leaf, offset);
    offset += 16;
  }
  const data = new Map<Resource, number>();
  for (const leaf of leaves) {
    offset = alignUp(offset, 8);
    data.set(leaf, offset);
    offset += leaf.data.length;
  }

  const out = new ByteWriter();
  const directory = (named: number, ids: number) =>
    out.u32(0).u32(0).u16(0).u16(0).u16(named).u16(ids);
  const keyField = (key: ResourceKey) =>
    typeof key === 'number' ? key : 0x80000000 | (strings.get(key.toUpperCase()) ?? 0);
  const named = (keys: readonly ResourceKey[]) => keys.filter((k) => typeof k === 'string').length;

  directory(named(types.map((t) => t.type)), types.length - named(types.map((t) => t.type)));
  types.forEach(({ type }, i) => out.u32(keyField(type)).u32(0x80000000 | (typeDirs[i] ?? 0)));
  types.forEach(({ names }, i) => {
    const keys = names.map((n) => n.name);
    directory(named(keys), keys.length - named(keys));
    names.forEach(({ name }, j) =>
      out.u32(keyField(name)).u32(0x80000000 | (nameDirs[i]?.[j] ?? 0)),
    );
  });
  for (const { names } of types) {
    for (const { languages } of names) {
      directory(0, languages.length);
      for (const leaf of languages) out.u32(leaf.language).u32(entries.get(leaf) ?? 0);
    }
  }
  for (const [upper] of strings) out.u16(upper.length).utf16(upper, false);
  out.align(4);
  for (const leaf of leaves)
    out
      .u32(RSRC_RVA + (data.get(leaf) ?? 0))
      .u32(leaf.data.length)
      .u32(0)
      .u32(0);
  for (const leaf of leaves) out.align(8).bytes(leaf.data);
  return out.finish();
}

/** The PE checksum: 16-bit one's-complement sum of the file, without the field, plus the length. */
export function peChecksum(bytes: Uint8Array): number {
  const read = new ByteReader(bytes, 'The PE file');
  const checksumAt = read.u32(0x3c) + 4 + 20 + 64;
  let sum = 0;
  for (let at = 0; at < bytes.length; at += 2) {
    if (at === checksumAt || at === checksumAt + 2) continue;
    sum += (bytes[at] ?? 0) | ((bytes[at + 1] ?? 0) << 8);
    sum = (sum & 0xffff) + (sum >>> 16);
  }
  sum = (sum & 0xffff) + (sum >>> 16);
  return (sum + bytes.length) >>> 0;
}

/** The DOS header and the stub that prints "This program cannot be run in DOS mode." */
function dosHeader(out: ByteWriter): void {
  out.u16(0x5a4d).u16(0x90).u16(3).u16(0).u16(4).u16(0).u16(0xffff).u16(0);
  out.u16(0xb8).u16(0).u16(0).u16(0).u16(0x40).u16(0);
  while (out.length < 0x3c) out.u8(0);
  out.u32(PE_OFFSET);
  out.bytes(Uint8Array.of(0x0e, 0x1f, 0xba, 0x0e, 0x00, 0xb4, 0x09, 0xcd, 0x21, 0xb8, 0x01, 0x4c));
  out.bytes(Uint8Array.of(0xcd, 0x21));
  out.bytes(new TextEncoder().encode('This program cannot be run in DOS mode.\r\r\n$'));
  while (out.length < PE_OFFSET) out.u8(0);
}

export interface DllOptions {
  /** Image version in the PE header, `[major, minor]`; Explorer shows the version resource. */
  readonly imageVersion?: readonly [number, number];
}

/**
 * A resource-only DLL: an x86 PE32 image with no code, no imports and no entry point, holding
 * only `resources`. Subsystem 4.0 and an i386 image let every Windows from 95 on load it, and
 * 64-bit Explorer reads icons from it as data, so shell registrations can name `icons.dll,-2`.
 */
export function writeResourceDll(
  resources: readonly Resource[],
  options: DllOptions = {},
): Uint8Array {
  const section = resourceSection(resources);
  const rawSize = alignUp(Math.max(section.length, 1), FILE_ALIGNMENT);
  const imageSize = RSRC_RVA + alignUp(Math.max(section.length, 1), SECTION_ALIGNMENT);
  const [major, minor] = options.imageVersion ?? [0, 0];
  const out = new ByteWriter();
  dosHeader(out);
  out.u32(0x00004550); // "PE\0\0"
  // COFF header: i386, one section, no timestamp so builds repeat; executable 32-bit DLL.
  out.u16(0x14c).u16(1).u32(0).u32(0).u32(0).u16(0xe0).u16(0x2102);
  // Optional header (PE32).
  out.u16(0x10b).u8(1).u8(0);
  out.u32(0).u32(rawSize).u32(0); // code, initialized data, uninitialized data
  out.u32(0).u32(RSRC_RVA).u32(RSRC_RVA); // entry point, base of code, base of data
  out.u32(0x10000000).u32(SECTION_ALIGNMENT).u32(FILE_ALIGNMENT);
  out
    .u16(4)
    .u16(0)
    .u16(major & 0xffff)
    .u16(minor & 0xffff)
    .u16(4)
    .u16(0);
  out.u32(0).u32(imageSize).u32(FILE_ALIGNMENT).u32(0); // checksum filled below
  out.u16(2).u16(0x0500); // GUI subsystem; NX compatible, no SEH
  out.u32(0x100000).u32(0x1000).u32(0x100000).u32(0x1000).u32(0).u32(16);
  for (let i = 0; i < 16; i += 1) {
    if (i === 2) out.u32(RSRC_RVA).u32(section.length);
    else out.u32(0).u32(0);
  }
  // Section table.
  out.bytes(new TextEncoder().encode('.rsrc\0\0\0'));
  out.u32(section.length).u32(RSRC_RVA).u32(rawSize).u32(FILE_ALIGNMENT);
  out.u32(0).u32(0).u16(0).u16(0).u32(0x40000040); // initialized data, readable
  out.align(FILE_ALIGNMENT);
  out.bytes(section);
  while (out.length < FILE_ALIGNMENT + rawSize) out.u8(0);
  out.setU32(CHECKSUM_OFFSET, peChecksum(out.finish()));
  return out.finish();
}

/** The resources of a PE image (PE32 or PE32+), in directory order. */
export function readPeResources(bytes: Uint8Array): Resource[] {
  const read = new ByteReader(bytes, 'The PE file');
  if (read.u16(0) !== 0x5a4d) throw new Error('Not a PE file: no MZ header.');
  const pe = read.u32(0x3c);
  if (read.u32(pe) !== 0x00004550) throw new Error('Not a PE file: no PE signature.');
  const sections = read.u16(pe + 6);
  const optional = pe + 24;
  const magic = read.u16(optional);
  const dirs = optional + (magic === 0x20b ? 112 : 96);
  const rva = read.u32(dirs + 16);
  if (rva === 0) return [];
  const table = optional + read.u16(pe + 20);
  let base = -1;
  for (let i = 0; i < sections; i += 1) {
    const at = table + i * 40;
    const start = read.u32(at + 12);
    if (rva >= start && rva < start + Math.max(read.u32(at + 8), read.u32(at + 16))) {
      base = read.u32(at + 20) + (rva - start);
    }
  }
  if (base < 0) throw new Error('The PE resource directory is outside every section.');
  const key = (field: number): ResourceKey =>
    field & 0x80000000
      ? read.utf16(base + (field & 0x7fffffff) + 2, read.u16(base + (field & 0x7fffffff)))
      : field & 0xffff;
  const walk = (offset: number, depth: number, path: ResourceKey[], out: Resource[]) => {
    if (depth > 2) throw new Error('The PE resource directory is deeper than three levels.');
    const at = base + offset;
    const count = read.u16(at + 12) + read.u16(at + 14);
    for (let i = 0; i < count; i += 1) {
      const entry = at + 16 + i * 8;
      const name = key(read.u32(entry));
      const target = read.u32(entry + 4);
      if (target & 0x80000000) {
        walk(target & 0x7fffffff, depth + 1, [...path, name], out);
        continue;
      }
      const leaf = base + target;
      const [type = 0, resourceName = 0] = path;
      out.push({
        type,
        name: resourceName,
        language: typeof name === 'number' ? name : 0,
        data: read.slice(base + (read.u32(leaf) - rva), read.u32(leaf + 4)),
      });
    }
    return out;
  };
  return walk(0, 0, [], []);
}
