/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { Triple } from '../color/matrix.js';
import { RGB_SPACES, type RgbSpaceId } from '../color/spaces.js';
import type { Port } from '../ports.js';
import { pressProfile } from './press.js';
import { displayProfile, grayProfile } from './write.js';

/** Whose the profile is, which is also who may change it. */
export const PROFILE_PLACES = ['system', 'local', 'user', 'other'] as const;
export type ProfilePlace = (typeof PROFILE_PLACES)[number];

export interface ProfileEntry {
  readonly id: string;
  readonly name: string;
  readonly place: ProfilePlace;
  readonly class: string;
  readonly space: string;
  readonly path?: string;
  /** It can be neither changed nor removed here. */
  readonly locked: boolean;
}

export const DEVICE_KINDS = ['display', 'printer', 'camera', 'scanner'] as const;
export type ColorDeviceKind = (typeof DEVICE_KINDS)[number];
export interface ColorDevice {
  readonly id: string;
  readonly name: string;
  readonly kind: ColorDeviceKind;
  readonly model?: string;
  /** The one that it came with. */
  readonly factory: string | null;
  /** The one that is used now. */
  readonly current: string | null;
}

export interface ColorState {
  readonly profiles: readonly ProfileEntry[];
  readonly devices: readonly ColorDevice[];
  readonly reading: boolean;
}

/** The profiles of the computer, and which of them its devices have. */
export interface ColorPort extends Port<ColorState> {
  readonly read: (id: string) => Promise<Uint8Array>;
  readonly refresh: () => Promise<void>;
  /** Writes a repaired profile in the place of the old one. */
  readonly save: (id: string, bytes: Uint8Array) => Promise<void>;
  /** Puts a profile to those of the person, and gives its id. */
  readonly add: (name: string, bytes: Uint8Array) => Promise<string>;
  readonly remove: (id: string) => Promise<void>;
  /** Null gives a device the one back that it came with. */
  readonly assign: (device: string, profile: string | null) => Promise<void>;
  /** Lets the person take a colour from the screen, in sRGB. Null when they changed their mind. */
  readonly pick?: () => Promise<Triple | null>;
}

interface Standard {
  readonly id: string;
  readonly name: string;
  readonly class: string;
  readonly space: string;
  readonly make: () => Uint8Array;
}
const display = (id: RgbSpaceId): Standard => ({
  id,
  name: RGB_SPACES[id].name,
  class: 'mntr',
  space: 'RGB',
  make: () => displayProfile(RGB_SPACES[id]),
});
/** The spaces that every computer knows. They are made of their numbers when somebody needs them. */
export const STANDARDS: readonly Standard[] = [
  display('adobe'),
  display('p3'),
  {
    id: 'cmyk',
    name: 'Generic CMYK',
    class: 'prtr',
    space: 'CMYK',
    make: () => pressProfile('Generic CMYK'),
  },
  {
    id: 'gray',
    name: 'Generic Gray Gamma 2.2',
    class: 'mntr',
    space: 'GRAY',
    make: () => grayProfile('Generic Gray Gamma 2.2', 2.2),
  },
  display('generic'),
  display('rec709'),
  display('rec2020'),
  display('romm'),
  display('dci'),
  display('srgb'),
];
export const STANDARD_ENTRIES: readonly ProfileEntry[] = STANDARDS.map(
  ({ id, name, class: kind, space }) => ({
    id,
    name,
    place: 'system',
    class: kind,
    space,
    locked: true,
  }),
);
const made = new Map<string, Uint8Array>();
export function standardBytes(id: string): Uint8Array | undefined {
  const had = made.get(id);
  if (had) return had;
  const bytes = STANDARDS.find((one) => one.id === id)?.make();
  if (bytes) made.set(id, bytes);
  return bytes;
}
