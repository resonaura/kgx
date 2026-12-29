/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { Triple } from '../color/matrix.js';
import { adaptation, matrixOf, xyzOfChroma, type Curve, type RgbSpace } from '../color/spaces.js';
import { profileDigest } from './digest.js';
import { HEADER_SIZE, type ProfileClass } from './read.js';

/** The numbers of one tag, in the order in which they stand. */
class Tag {
  private readonly bytes: number[] = [];
  constructor(type: string) {
    this.word(type).u32(0);
  }
  word(text: string): this {
    for (const char of text.padEnd(4)) this.bytes.push(char.charCodeAt(0));
    return this;
  }
  u8(...values: readonly number[]): this {
    this.bytes.push(...values);
    return this;
  }
  u16(...values: readonly number[]): this {
    for (const one of values) this.bytes.push((one >> 8) & 255, one & 255);
    return this;
  }
  u32(value: number): this {
    return this.u16(Math.floor(value / 65_536) & 65_535, value & 65_535);
  }
  fixed(...values: readonly number[]): this {
    for (const one of values) this.u32(Math.round(one * 65_536) >>> 0);
    return this;
  }
  get done(): Uint8Array {
    return Uint8Array.from(this.bytes);
  }
}

export const textTag = (text: string): Uint8Array => {
  const tag = new Tag('mluc')
    .u32(1)
    .u32(12)
    .word('enUS')
    .u32(text.length * 2)
    .u32(28);
  return tag.u16(...Array.from({ length: text.length }, (_, at) => text.charCodeAt(at))).done;
};
export const xyzTag = (value: Triple): Uint8Array => new Tag('XYZ').fixed(...value).done;
export const curveTag = ({ g, a, b, c, d }: Curve): Uint8Array =>
  a === undefined && c === undefined
    ? new Tag('para').u16(0, 0).fixed(g).done
    : new Tag('para').u16(3, 0).fixed(g, a ?? 1, b ?? 0, c ?? 0, d ?? 0).done;

/** A grid of two bytes for a value, all from 0 to 1, as `mft2`. */
export function gridTag(
  into: number,
  out: number,
  points: number,
  valueAt: (at: readonly number[]) => readonly number[],
): Uint8Array {
  const tag = new Tag('mft2').u8(into, out, points, 0).fixed(1, 0, 0, 0, 1, 0, 0, 0, 1).u16(2, 2);
  for (let one = 0; one < into; one += 1) tag.u16(0, 65_535);
  const count = points ** into;
  for (let index = 0; index < count; index += 1) {
    const at = Array.from(
      { length: into },
      (_, one) => (Math.floor(index / points ** (into - 1 - one)) % points) / (points - 1),
    );
    tag.u16(...valueAt(at).map((one) => Math.round(Math.min(1, Math.max(0, one)) * 65_535)));
  }
  for (let one = 0; one < out; one += 1) tag.u16(0, 65_535);
  return tag.done;
}

export interface ProfileParts {
  readonly class: ProfileClass;
  readonly space: string;
  readonly pcs: 'XYZ' | 'Lab';
  /** Tags of the same bytes lie in the file once. */
  readonly tags: readonly (readonly [name: string, bytes: Uint8Array])[];
  readonly made?: Date;
  readonly version?: readonly [number, number];
}

const padded = (size: number): number => Math.ceil(size / 4) * 4;

export function writeProfile({
  class: kind,
  space,
  pcs,
  tags,
  made,
  version = [4, 0x40],
}: ProfileParts): Uint8Array {
  const places = new Map<Uint8Array, number>();
  let end = HEADER_SIZE + 4 + tags.length * 12;
  for (const [, bytes] of tags) {
    if (places.has(bytes)) continue;
    places.set(bytes, end);
    end += padded(bytes.length);
  }
  const file = new Uint8Array(end);
  const view = new DataView(file.buffer);
  const word = (at: number, text: string): void => {
    [...text.padEnd(4)].forEach((char, by) => view.setUint8(at + by, char.charCodeAt(0)));
  };
  view.setUint32(0, end);
  view.setUint8(8, version[0]);
  view.setUint8(9, version[1]);
  word(12, kind);
  word(16, space);
  word(20, pcs);
  const date = made ?? new Date(Date.UTC(2026, 0, 1));
  [
    date.getUTCFullYear(),
    date.getUTCMonth() + 1,
    date.getUTCDate(),
    date.getUTCHours(),
    date.getUTCMinutes(),
    date.getUTCSeconds(),
  ].forEach((one, at) => view.setUint16(24 + at * 2, one));
  word(36, 'acsp');
  // D50, as the standard writes it.
  [0xf6d6, 0x10000, 0xd32d].forEach((one, at) => view.setUint32(68 + at * 4, one));
  word(80, 'KGX');
  view.setUint32(HEADER_SIZE, tags.length);
  tags.forEach(([name, bytes], at) => {
    const from = HEADER_SIZE + 4 + at * 12;
    const place = places.get(bytes) ?? 0;
    word(from, name);
    view.setUint32(from + 4, place);
    view.setUint32(from + 8, bytes.length);
    file.set(bytes, place);
  });
  file.set(profileDigest(file), 84);
  return file;
}

const COPYRIGHT = 'No copyright, use freely';
const D50_TAG = xyzTag([0xf6d6 / 65_536, 1, 0xd32d / 65_536]);

/** The profile of a display, by the light it has. */
export function displayProfile(space: RgbSpace, made?: Date): Uint8Array {
  const [x, y, z] = matrixOf(space);
  const curve = curveTag(space.curve);
  const chad = new Tag('sf32').fixed(...adaptation(xyzOfChroma(space.white)).flat()).done;
  return writeProfile({
    class: 'mntr',
    space: 'RGB',
    pcs: 'XYZ',
    ...(made ? { made } : {}),
    tags: [
      ['desc', textTag(space.name)],
      ['cprt', textTag(COPYRIGHT)],
      ['wtpt', D50_TAG],
      ['chad', chad],
      ['rXYZ', xyzTag([x[0], y[0], z[0]])],
      ['gXYZ', xyzTag([x[1], y[1], z[1]])],
      ['bXYZ', xyzTag([x[2], y[2], z[2]])],
      ['rTRC', curve],
      ['gTRC', curve],
      ['bTRC', curve],
    ],
  });
}

export const grayProfile = (name: string, gamma: number): Uint8Array =>
  writeProfile({
    class: 'mntr',
    space: 'GRAY',
    pcs: 'XYZ',
    tags: [
      ['desc', textTag(name)],
      ['cprt', textTag(COPYRIGHT)],
      ['wtpt', D50_TAG],
      ['kTRC', curveTag({ g: gamma })],
    ],
  });

/** For devices whose colours only a grid can tell of, as those of a printer. */
export interface GridParts {
  readonly name: string;
  readonly space: string;
  readonly white: Triple;
  readonly toPcs: Uint8Array;
  readonly fromPcs: Uint8Array;
  readonly gamut: Uint8Array;
}
export const printerProfile = ({
  name,
  space,
  white,
  toPcs,
  fromPcs,
  gamut,
}: GridParts): Uint8Array =>
  writeProfile({
    class: 'prtr',
    space,
    pcs: 'Lab',
    tags: [
      ['desc', textTag(name)],
      ['cprt', textTag(COPYRIGHT)],
      ['wtpt', xyzTag(white)],
      ['A2B0', toPcs],
      ['A2B1', toPcs],
      ['A2B2', toPcs],
      ['B2A0', fromPcs],
      ['B2A1', fromPcs],
      ['B2A2', fromPcs],
      ['gamt', gamut],
    ],
  });
