/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { Triple } from '../color/matrix.js';

/** Reads numbers from the big end, as profiles have them. Nothing is read beyond the end. */
export class IccReader {
  private readonly view: DataView;
  constructor(readonly bytes: Uint8Array) {
    this.view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  }
  get size(): number {
    return this.bytes.length;
  }
  u8(at: number): number {
    return this.view.getUint8(at);
  }
  u16(at: number): number {
    return this.view.getUint16(at);
  }
  u32(at: number): number {
    return this.view.getUint32(at);
  }
  /** 15 bits and 16 after the point. */
  fixed(at: number): number {
    return this.view.getInt32(at) / 65_536;
  }
  xyz(at: number): Triple {
    return [this.fixed(at), this.fixed(at + 4), this.fixed(at + 8)];
  }
  ascii(at: number, length: number): string {
    return String.fromCharCode(...this.bytes.subarray(at, at + length));
  }
  /** Two bytes for a letter. */
  wide(at: number, length: number): string {
    const codes: number[] = [];
    for (let to = 0; to + 1 < length; to += 2) codes.push(this.u16(at + to));
    return String.fromCharCode(...codes);
  }
}

export const HEADER_SIZE = 128;
export const CLASSES = ['scnr', 'mntr', 'prtr', 'link', 'spac', 'abst', 'nmcl'] as const;
export type ProfileClass = (typeof CLASSES)[number];
/** The colours that a value of each space has. */
export const CHANNELS: Readonly<Record<string, number>> = {
  XYZ: 3,
  Lab: 3,
  Luv: 3,
  YCbr: 3,
  Yxy: 3,
  RGB: 3,
  GRAY: 1,
  HSV: 3,
  HLS: 3,
  CMYK: 4,
  CMY: 3,
  '2CLR': 2,
  '3CLR': 3,
  '4CLR': 4,
  '5CLR': 5,
  '6CLR': 6,
  '7CLR': 7,
  '8CLR': 8,
};

export interface IccHeader {
  readonly size: number;
  readonly cmm: string;
  readonly version: string;
  readonly class: string;
  readonly space: string;
  readonly pcs: string;
  readonly made: Date | null;
  readonly magic: string;
  readonly platform: string;
  readonly flags: number;
  readonly manufacturer: string;
  readonly model: string;
  readonly intent: number;
  readonly illuminant: Triple;
  readonly creator: string;
  /** Sixteen bytes as text; null where they were never counted. */
  readonly id: string | null;
}
export interface IccTag {
  readonly name: string;
  readonly at: number;
  readonly size: number;
  readonly type: string;
}

/** `GRAY` stays and `Lab ` loses its end. What is empty is empty. */
const word = (reader: IccReader, at: number): string => reader.ascii(at, 4).replace(/[\0 ]+$/, '');

export function dateAt(reader: IccReader, at: number): Date | null {
  const [year, month, ...rest] = [0, 2, 4, 6, 8, 10].map((by) => reader.u16(at + by));
  if (!year || !month) return null;
  const date = new Date(Date.UTC(year, month - 1, ...rest));
  return Number.isNaN(date.getTime()) ? null : date;
}

export function readHeader(bytes: Uint8Array): IccHeader {
  if (bytes.length < HEADER_SIZE + 4) throw new Error('The profile is invalid.');
  const reader = new IccReader(bytes);
  const id = [...bytes.subarray(84, 100)];
  return {
    size: reader.u32(0),
    cmm: word(reader, 4),
    version: `${reader.u8(8)}.${reader.u8(9) >> 4}.${reader.u8(9) & 15}`,
    class: word(reader, 12),
    space: word(reader, 16),
    pcs: word(reader, 20),
    made: dateAt(reader, 24),
    magic: word(reader, 36),
    platform: word(reader, 40),
    flags: reader.u32(44),
    manufacturer: word(reader, 48),
    model: word(reader, 52),
    intent: reader.u32(64),
    illuminant: reader.xyz(68),
    creator: word(reader, 80),
    id: id.every((one) => one === 0)
      ? null
      : id.map((one) => one.toString(16).padStart(2, '0')).join(''),
  };
}

/** The table of tags as it stands. A tag that lies outside of the file has no type. */
export function readTags(bytes: Uint8Array): readonly IccTag[] {
  const reader = new IccReader(bytes);
  const count = Math.min(
    reader.u32(HEADER_SIZE),
    Math.floor((bytes.length - HEADER_SIZE - 4) / 12),
  );
  return Array.from({ length: count }, (_, index) => {
    const from = HEADER_SIZE + 4 + index * 12;
    const at = reader.u32(from + 4);
    const size = reader.u32(from + 8);
    return {
      name: reader.ascii(from, 4),
      at,
      size,
      type: at + 8 <= bytes.length && size >= 8 ? word(reader, at) : '',
    };
  });
}
