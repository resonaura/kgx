/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { Message } from '../../locale/messages.js';
import { profileDigest } from './digest.js';
import {
  CHANNELS,
  CLASSES,
  HEADER_SIZE,
  IccReader,
  readHeader,
  readTags,
  type IccHeader,
  type IccTag,
} from './read.js';
import { readTag, type TagValue } from './tags.js';

/** Something that is not as the standard has it, and whether First Aid can put it right. */
export interface Finding {
  readonly text: Message;
  readonly tag?: string;
  readonly can: boolean;
}

const WHITE = [0xf6d6, 0x10000, 0xd32d] as const;
const ALWAYS = ['desc', 'cprt', 'wtpt'] as const;
/** The kinds of data that a tag may have; the others are not looked at. */
const TYPES: Readonly<Record<string, readonly string[]>> = {
  desc: ['mluc', 'desc'],
  cprt: ['mluc', 'text'],
  wtpt: ['XYZ'],
  rXYZ: ['XYZ'],
  gXYZ: ['XYZ'],
  bXYZ: ['XYZ'],
  rTRC: ['curv', 'para'],
  gTRC: ['curv', 'para'],
  bTRC: ['curv', 'para'],
  kTRC: ['curv', 'para'],
  A2B0: ['mft1', 'mft2', 'mAB'],
  A2B1: ['mft1', 'mft2', 'mAB'],
  A2B2: ['mft1', 'mft2', 'mAB'],
  B2A0: ['mft1', 'mft2', 'mBA'],
  B2A1: ['mft1', 'mft2', 'mBA'],
  B2A2: ['mft1', 'mft2', 'mBA'],
  gamt: ['mft1', 'mft2', 'mBA'],
  chad: ['sf32'],
};

/** What a profile of its class cannot be without (ICC.1:2022, 8). */
function required(
  { class: kind, space }: IccHeader,
  names: ReadonlySet<string>,
): readonly string[] {
  if (kind === 'link') return ['desc', 'cprt', 'A2B0'];
  if (kind === 'nmcl') return [...ALWAYS, 'ncl2'];
  if (kind === 'abst') return [...ALWAYS, 'A2B0'];
  if (kind === 'spac') return [...ALWAYS, 'A2B0', 'B2A0'];
  if (space === 'GRAY') return [...ALWAYS, 'kTRC'];
  if (kind === 'prtr' && !names.has('rXYZ'))
    return [...ALWAYS, 'A2B0', 'A2B1', 'A2B2', 'B2A0', 'B2A1', 'B2A2', 'gamt'];
  if (names.has('A2B0')) return kind === 'mntr' ? [...ALWAYS, 'B2A0'] : ALWAYS;
  return [...ALWAYS, 'rXYZ', 'gXYZ', 'bXYZ', 'rTRC', 'gTRC', 'bTRC'];
}

const KNOWN = [
  'Data overruns tag length.',
  'Curve data overruns tag length.',
  'Curve type is not correct.',
  'Parametric curve type isn’t correct.',
  'Gridpoints value is not correct.',
] as const satisfies readonly Message[];

function checkTag(bytes: Uint8Array, header: IccHeader, tag: IccTag): readonly Finding[] {
  const { name, at, size, type } = tag;
  const says = (text: Message, can = false): Finding => ({ text, tag: name, can });
  if (at + size > bytes.length || size < 8) return [says('Data overruns tag length.')];
  const found: Finding[] = [];
  if (TYPES[name] && !TYPES[name].includes(type)) return [says('Tag type is not correct.')];
  if (new IccReader(bytes).u32(at + 4) !== 0)
    found.push(says('Tag reserved field is not zero.', true));
  let value: TagValue;
  try {
    value = readTag(bytes, tag);
  } catch (error) {
    const told = KNOWN.find((one) => error instanceof Error && error.message === one);
    return [...found, says(told ?? 'Data overruns tag length.')];
  }
  if (value.kind === 'table') {
    const [device, near] = [CHANNELS[header.space], CHANNELS[header.pcs] ?? 3];
    const [into, out] = name.startsWith('A2B')
      ? [device, near]
      : [near, name === 'gamt' ? 1 : device];
    if (into !== undefined && value.into !== into)
      found.push(says('Number of input channels isn’t correct.'));
    if (out !== undefined && value.out !== out)
      found.push(says('Number of output channels isn’t correct.'));
  }
  if (value.kind === 'xyz' && value.values.length === 0)
    found.push(says('Tag size is not correct.'));
  if (value.kind === 'text' && value.texts.every(({ text }) => text.trim() === ''))
    found.push(says('Text contains invalid characters.'));
  return found;
}

const same = (one: Uint8Array, other: Uint8Array): boolean =>
  one.length === other.length && one.every((byte, at) => byte === other[at]);

/** All that is wrong with a profile, in the order of its file. */
export function checkProfile(bytes: Uint8Array): readonly Finding[] {
  let header: IccHeader;
  try {
    header = readHeader(bytes);
  } catch {
    return [{ text: 'The profile is invalid.', can: false }];
  }
  if (header.magic !== 'acsp') return [{ text: 'The profile is invalid.', can: false }];
  const reader = new IccReader(bytes);
  const found: Finding[] = [];
  const says = (text: Message, can: boolean): void => void found.push({ text, can });
  const major = reader.u8(8);
  if (bytes.length % 4 !== 0) says('File length is not padded to a multiple of four.', true);
  if (header.size !== bytes.length)
    // A file that is shorter than it says has lost something.
    says(
      'File length is different than length in profile header.',
      header.size < bytes.length || bytes.length % 4 !== 0,
    );
  if (major < 2 || major > 5) says('Header version isn’t correct.', false);
  if (!CLASSES.some((one) => one === header.class))
    says('Header profile class is not correct.', false);
  if (!(header.space in CHANNELS)) says('Header data space is not correct.', false);
  if (header.pcs !== 'XYZ' && header.pcs !== 'Lab' && header.class !== 'link')
    says('Header connection space is not correct.', false);
  if (header.intent > 3) says('Header rendering intent is not correct.', true);
  if (WHITE.some((one, at) => Math.abs(reader.u32(68 + at * 4) - one) > 2))
    says('Header white point is not D50.', true);
  if (major >= 4) {
    if (header.id === null) says('Header message digest (MD5) is missing.', true);
    else if (!same(bytes.subarray(84, 100), profileDigest(bytes)))
      says('Header message digest (MD5) is not correct.', true);
  }
  if (bytes.subarray(100, HEADER_SIZE).some((one) => one !== 0))
    says('Header padding is not null.', true);
  const tags = readTags(bytes);
  const names = new Set(tags.map(({ name }) => name));
  for (const name of required(header, names))
    if (!names.has(name))
      found.push({ text: 'Required tag is not present.', tag: name, can: false });
  for (const tag of tags) found.push(...checkTag(bytes, header, tag));
  return found;
}

/** The profile with all put right that can be, without a change of what it says of colours. */
export function repairProfile(bytes: Uint8Array): Uint8Array {
  const header = readHeader(bytes);
  const lost = header.size > bytes.length && bytes.length % 4 === 0;
  const file = new Uint8Array(Math.ceil(bytes.length / 4) * 4);
  file.set(bytes);
  const view = new DataView(file.buffer);
  if (!lost) view.setUint32(0, file.length);
  if (header.intent > 3) view.setUint32(64, 0);
  WHITE.forEach((one, at) => view.setUint32(68 + at * 4, one));
  file.fill(0, 100, HEADER_SIZE);
  for (const { at, size, type } of readTags(file))
    if (type !== '' && size >= 8) view.setUint32(at + 4, 0);
  if (view.getUint8(8) >= 4) file.set(profileDigest(file), 84);
  return file;
}
