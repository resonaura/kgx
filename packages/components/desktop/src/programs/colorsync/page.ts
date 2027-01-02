/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { Triple } from '../../core/color/matrix.js';
import { fromHex } from '../../core/color/spaces.js';
import {
  STANDARD_ENTRIES,
  standardBytes,
  type ColorDevice,
  type ColorPort,
  type ColorState,
  type ProfileEntry,
} from '../../core/icc/port.js';
import { Profile } from '../../core/icc/profile.js';
import type { StorePort } from '../../core/ports.js';
import type { PrintingPort } from '../../core/printing.js';
import { createValue } from '../../core/value.js';

interface Picker {
  readonly open: () => Promise<{ readonly sRGBHex: string }>;
}
declare global {
  interface Window {
    /** A browser of the Chromium family lets the person take a colour from the whole screen. */
    readonly EyeDropper?: new () => Picker;
  }
}

/** The person chose nothing: they pressed Escape. */
const isAway = (error: unknown): boolean =>
  error instanceof DOMException && error.name === 'AbortError';
/** The way to a colour of the screen, where the browser has one. */
export function screenPicker(): (() => Promise<Triple | null>) | undefined {
  const Dropper = typeof window !== 'undefined' ? window.EyeDropper : undefined;
  if (!Dropper) return undefined;
  return async () => {
    try {
      return fromHex((await new Dropper().open()).sRGBHex);
    } catch (error) {
      if (isAway(error)) return null;
      throw error;
    }
  };
}

/** What the browser says of the screen; it does not name the profile itself. */
const displayProfileId = (): string =>
  typeof window === 'undefined' || typeof window.matchMedia !== 'function'
    ? (globalThis as { process?: { platform?: string } }).process?.platform === 'darwin'
      ? 'p3'
      : 'srgb'
    : window.matchMedia('(color-gamut: rec2020)').matches
      ? 'rec2020'
      : window.matchMedia('(color-gamut: p3)').matches
        ? 'p3'
        : 'srgb';

interface Kept {
  readonly id: string;
  readonly name: string;
  readonly bytes: Uint8Array;
}
/** A page may keep a few megabytes in all. */
const MOST = 1_500_000;
const isRecord = (value: unknown): value is Readonly<Record<string, unknown>> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);
const encode = (bytes: Uint8Array): string => {
  let text = '';
  for (let at = 0; at < bytes.length; at += 4096)
    text += String.fromCharCode(...bytes.subarray(at, at + 4096));
  return btoa(text);
};
interface Saved {
  readonly profiles: readonly Kept[];
  readonly devices: Readonly<Record<string, string>>;
}
function load(text: string | null): Saved {
  const none: Saved = { profiles: [], devices: {} };
  if (text === null) return none;
  try {
    const found: unknown = JSON.parse(text);
    if (!isRecord(found)) return none;
    const { profiles, devices } = found;
    return {
      profiles: (Array.isArray(profiles) ? profiles : []).flatMap((one: unknown) =>
        isRecord(one) &&
        typeof one.id === 'string' &&
        typeof one.name === 'string' &&
        typeof one.data === 'string'
          ? [
              {
                id: one.id,
                name: one.name,
                bytes: Uint8Array.from(atob(one.data), (char) => char.charCodeAt(0)),
              },
            ]
          : [],
      ),
      devices: isRecord(devices)
        ? Object.fromEntries(
            Object.entries(devices).flatMap(([id, one]) =>
              typeof one === 'string' ? [[id, one]] : [],
            ),
          )
        : {},
    };
  } catch {
    // Somebody else has written there: the page begins with the profiles of the system.
    return none;
  }
}

/** The profiles of a page: the standard ones, and those that the person has brought. */
export function pageColors(store?: StorePort, printing?: PrintingPort): ColorPort {
  let saved = load(store?.load() ?? null);
  const entries = (): readonly ProfileEntry[] => [
    ...STANDARD_ENTRIES,
    ...saved.profiles.map(({ id, name, bytes }): ProfileEntry => {
      const { header } = new Profile(bytes);
      return { id, name, place: 'user', class: header.class, space: header.space, locked: false };
    }),
  ];
  const devices = (): readonly ColorDevice[] => {
    const display = displayProfileId();
    const printers = printing?.state().printers.filter(({ color }) => color) ?? [];
    return [
      { id: 'display', name: 'Display', kind: 'display', factory: display, current: display },
      ...printers.map(({ id, name, model }): ColorDevice => ({
        id: `printer:${id}`,
        name,
        kind: 'printer',
        model,
        factory: 'cmyk',
        current: saved.devices[`printer:${id}`] ?? 'cmyk',
      })),
    ];
  };
  const read = (): ColorState => ({ profiles: entries(), devices: devices(), reading: false });
  const value = createValue<ColorState>(read());
  const keep = (next: Saved): void => {
    const room = next.profiles.reduce((sum, { bytes }) => sum + bytes.length, 0);
    if (room > MOST) throw new Error('There is no room for this profile on a page.');
    saved = next;
    store?.save(
      JSON.stringify({
        profiles: next.profiles.map(({ id, name, bytes }) => ({ id, name, data: encode(bytes) })),
        devices: next.devices,
      }),
    );
    value.set(read);
  };
  const pick = screenPicker();
  const missing = (): never => {
    throw new Error('This profile is not there any more.');
  };
  return {
    state: value.state,
    subscribe: value.subscribe,
    refresh: async () => {
      await printing?.refresh();
      value.set(read);
    },
    read: async (id) =>
      standardBytes(id) ?? saved.profiles.find((one) => one.id === id)?.bytes ?? missing(),
    save: async (id, bytes) =>
      keep({
        ...saved,
        profiles: saved.profiles.map((one) => (one.id === id ? { ...one, bytes } : one)),
      }),
    add: async (name, bytes) => {
      let count = 1;
      while (saved.profiles.some(({ id }) => id === `user-${count}`)) count += 1;
      const id = `user-${count}`;
      keep({ ...saved, profiles: [...saved.profiles, { id, name, bytes }] });
      return id;
    },
    remove: async (id) =>
      keep({
        profiles: saved.profiles.filter((one) => one.id !== id),
        devices: Object.fromEntries(Object.entries(saved.devices).filter(([, one]) => one !== id)),
      }),
    assign: async (device, profile) => {
      if (device === 'display')
        throw new Error('A browser does not let a page change the profile of the display.');
      const { [device]: _, ...others } = saved.devices;
      keep({ ...saved, devices: profile === null ? others : { ...others, [device]: profile } });
    },
    ...(pick ? { pick } : {}),
  };
}
