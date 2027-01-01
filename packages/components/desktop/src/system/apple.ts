/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

/** What of the system speaks with devices and services of Apple. It does so by its own means. */
export const APPLE_PARTS = [
  'airplay',
  'headphones',
  'photos',
  'notes',
  'reminders',
  'drive',
  'calendar',
  'findMy',
  'backgroundSync',
] as const;
export type ApplePart = (typeof APPLE_PARTS)[number];

export interface AppleWishes extends Readonly<Record<ApplePart, boolean>> {
  /** Without it none of the parts runs, whatever is wanted of each. */
  readonly on: boolean;
}

export const APPLE: AppleWishes = {
  on: true,
  airplay: true,
  headphones: true,
  photos: true,
  notes: true,
  reminders: true,
  drive: true,
  calendar: true,
  findMy: true,
  backgroundSync: true,
};

export const speaksWithApple = (wishes: AppleWishes, part: ApplePart): boolean =>
  wishes.on && wishes[part];

export function readAppleWishes(value: unknown, or: AppleWishes): AppleWishes {
  const given = typeof value === 'object' && value !== null ? value : {};
  const flag = (key: keyof AppleWishes): boolean => {
    const found: unknown = Reflect.get(given, key);
    return typeof found === 'boolean' ? found : or[key];
  };
  return {
    on: flag('on'),
    airplay: flag('airplay'),
    headphones: flag('headphones'),
    photos: flag('photos'),
    notes: flag('notes'),
    reminders: flag('reminders'),
    drive: flag('drive'),
    calendar: flag('calendar'),
    findMy: flag('findMy'),
    backgroundSync: flag('backgroundSync'),
  };
}
