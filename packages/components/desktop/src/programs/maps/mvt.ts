/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

/** Reads vector tiles of the open Mapbox format, version 2. Only what drawing needs is kept. */

export type FeatureKind = 'point' | 'line' | 'area';
export type FieldValue = string | number | boolean;
export interface TileFeature {
  readonly kind: FeatureKind;
  readonly fields: Readonly<Record<string, FieldValue>>;
  /** Each part is x, y, x, y … in the units of the layer. */
  readonly parts: readonly Int16Array[];
}
export interface TileLayer {
  readonly extent: number;
  readonly features: readonly TileFeature[];
}
export type VectorTile = ReadonlyMap<string, TileLayer>;

const utf8 = new TextDecoder();

class Reader {
  at = 0;
  readonly bytes: Uint8Array;
  constructor(bytes: Uint8Array) {
    this.bytes = bytes;
  }
  get more(): boolean {
    return this.at < this.bytes.length;
  }
  number(): number {
    let value = 0;
    let scale = 1;
    for (let count = 0; count < 10; count += 1) {
      const byte = this.bytes[this.at];
      if (byte === undefined) throw new RangeError('The tile ends too early');
      this.at += 1;
      value += (byte & 127) * scale;
      if (byte < 128) return value;
      scale *= 128;
    }
    throw new RangeError('A number in the tile is too long');
  }
  part(): Uint8Array {
    const size = this.number();
    const end = this.at + size;
    if (end > this.bytes.length) throw new RangeError('The tile ends too early');
    const found = this.bytes.subarray(this.at, end);
    this.at = end;
    return found;
  }
  view(size: number): DataView {
    if (this.at + size > this.bytes.length) throw new RangeError('The tile ends too early');
    const found = new DataView(this.bytes.buffer, this.bytes.byteOffset + this.at, size);
    this.at += size;
    return found;
  }
  skip(wire: number): void {
    if (wire === 0) this.number();
    else if (wire === 1) this.view(8);
    else if (wire === 2) this.part();
    else if (wire === 5) this.view(4);
    else throw new RangeError(`The tile has a field of an unknown sort: ${wire}`);
  }
}

/** Calls `take` for every field, which says whether it has read the value. */
function each(bytes: Uint8Array, take: (field: number, reader: Reader) => boolean): void {
  const reader = new Reader(bytes);
  while (reader.more) {
    const tag = reader.number();
    if (!take(Math.floor(tag / 8), reader)) reader.skip(tag % 8);
  }
}
const signed = (value: number): number => (value % 2 === 0 ? value / 2 : -(value + 1) / 2);

function valueOf(bytes: Uint8Array): FieldValue {
  let value: FieldValue = '';
  each(bytes, (field, reader) => {
    if (field === 1) value = utf8.decode(reader.part());
    else if (field === 2) value = reader.view(4).getFloat32(0, true);
    else if (field === 3) value = reader.view(8).getFloat64(0, true);
    else if (field === 4 || field === 5) value = reader.number();
    else if (field === 6) value = signed(reader.number());
    else if (field === 7) value = reader.number() !== 0;
    else return false;
    return true;
  });
  return value;
}

const packed = (bytes: Uint8Array): readonly number[] => {
  const reader = new Reader(bytes);
  const all: number[] = [];
  while (reader.more) all.push(reader.number());
  return all;
};

function partsOf(bytes: Uint8Array, points: boolean): readonly Int16Array[] {
  const reader = new Reader(bytes);
  const parts: Int16Array[] = [];
  let part: number[] = [];
  let x = 0;
  let y = 0;
  const end = (): void => {
    if (part.length > 0) parts.push(Int16Array.from(part));
    part = [];
  };
  while (reader.more) {
    const command = reader.number();
    const id = command & 7;
    if (id === 7) continue;
    if (id !== 1 && id !== 2) throw new RangeError('The tile has an unknown line');
    for (let count = command >> 3; count > 0; count -= 1) {
      if (id === 1 && !points) end();
      x += signed(reader.number());
      y += signed(reader.number());
      part.push(x, y);
    }
  }
  end();
  return parts;
}

function featureOf(
  bytes: Uint8Array,
  keys: readonly string[],
  values: readonly FieldValue[],
): TileFeature | undefined {
  let tags: readonly number[] = [];
  let type = 0;
  let geometry: Uint8Array | undefined;
  each(bytes, (field, reader) => {
    if (field === 2) tags = packed(reader.part());
    else if (field === 3) type = reader.number();
    else if (field === 4) geometry = reader.part();
    else return false;
    return true;
  });
  const kind = ([undefined, 'point', 'line', 'area'] as const)[type];
  if (kind === undefined || geometry === undefined) return undefined;
  const fields: Record<string, FieldValue> = {};
  for (let at = 0; at + 1 < tags.length; at += 2) {
    const key = keys[tags[at] ?? -1];
    const value = values[tags[at + 1] ?? -1];
    if (key !== undefined && value !== undefined) fields[key] = value;
  }
  return { kind, fields, parts: partsOf(geometry, kind === 'point') };
}

export function readTile(bytes: Uint8Array): VectorTile {
  const layers = new Map<string, TileLayer>();
  each(bytes, (outer, tile) => {
    if (outer !== 3) return false;
    let name = '';
    let extent = 4096;
    const keys: string[] = [];
    const values: FieldValue[] = [];
    const features: Uint8Array[] = [];
    each(tile.part(), (field, reader) => {
      if (field === 1) name = utf8.decode(reader.part());
      else if (field === 2) features.push(reader.part());
      else if (field === 3) keys.push(utf8.decode(reader.part()));
      else if (field === 4) values.push(valueOf(reader.part()));
      else if (field === 5) extent = reader.number();
      else return false;
      return true;
    });
    layers.set(name, {
      extent,
      features: features.flatMap((one) => featureOf(one, keys, values) ?? []),
    });
    return true;
  });
  return layers;
}
