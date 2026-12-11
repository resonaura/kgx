/* SPDX-License-Identifier: Apache-2.0. */
import { ByteReader, ByteWriter } from './bytes.js';
import { RT, type Resource, type ResourceKey } from './table.js';

/** Memory flags the resource compiler records: moveable and discardable, pure for directories. */
function memoryFlags(type: ResourceKey): number {
  if (type === RT.icon) return 0x1010;
  if (type === RT.groupIcon) return 0x1030;
  return 0x0030;
}

function writeKey(out: ByteWriter, key: ResourceKey): void {
  if (typeof key === 'number') out.u16(0xffff).u16(key);
  else out.utf16(key.toUpperCase());
}

/**
 * A 32-bit `.res` file, the resource compiler's output that linkers and `cargo` build scripts
 * embed: an empty first entry marks the format, then each resource with its header.
 */
export function writeRes(resources: readonly Resource[]): Uint8Array {
  const out = new ByteWriter();
  // The marker entry: no data, a 32-byte header, type 0 and name 0.
  out.u32(0).u32(32).u16(0xffff).u16(0).u16(0xffff).u16(0);
  out.u32(0).u16(0).u16(0).u32(0).u32(0);
  for (const resource of resources) {
    const start = out.length;
    out.u32(resource.data.length).u32(0);
    writeKey(out, resource.type);
    writeKey(out, resource.name);
    out.align(4);
    out.u32(0).u16(memoryFlags(resource.type)).u16(resource.language).u32(0).u32(0);
    out.setU32(start + 4, out.length - start);
    out.bytes(resource.data).align(4);
  }
  return out.finish();
}

function readKey(read: ByteReader, at: number): { key: ResourceKey; next: number } {
  if (read.u16(at) === 0xffff) return { key: read.u16(at + 2), next: at + 4 };
  let end = at;
  while (read.u16(end) !== 0) end += 2;
  return { key: read.utf16(at, (end - at) / 2), next: end + 2 };
}

/** The resources of a 32-bit `.res` file, without the marker entry. */
export function readRes(bytes: Uint8Array): Resource[] {
  const read = new ByteReader(bytes, 'The .res file');
  if (read.u32(0) !== 0 || read.u32(4) !== 32 || read.u16(8) !== 0xffff) {
    throw new Error('Not a 32-bit .res file.');
  }
  const out: Resource[] = [];
  let at = 32;
  while (at < bytes.length) {
    const size = read.u32(at);
    const header = read.u32(at + 4);
    const type = readKey(read, at + 8);
    const name = readKey(read, type.next);
    const fixed = name.next + ((4 - ((name.next - at) % 4)) % 4);
    out.push({
      type: type.key,
      name: name.key,
      language: read.u16(fixed + 6),
      data: read.slice(at + header, size),
    });
    at += header + size;
    at += (4 - (at % 4)) % 4;
  }
  return out;
}
