/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { StorePort } from '../../core/ports.js';
import { createValue } from '../../core/value.js';
import type { Triple } from '../../core/color/matrix.js';
import { clamp } from '../../core/color/spaces.js';

/** What is done to all colours of a picture or a document. */
export interface ColorFilter {
  readonly id: string;
  readonly name: string;
  /** Every colour takes the hue of this one and keeps its light. Null leaves the colours. */
  readonly tint: Triple | null;
  /** How far, from 0 to 1. */
  readonly strength: number;
  /** From -1, where all is black, to 1, where all is white. */
  readonly light: number;
  /** Pictures inside become smaller. Null leaves them. */
  readonly pictures: { readonly longest: number; readonly quality: number } | null;
}

const PLAIN = { tint: null, strength: 1, light: 0, pictures: null } as const;
export const FILTERS: readonly ColorFilter[] = [
  { ...PLAIN, id: 'mono', name: 'Black & White', tint: [0.5, 0.5, 0.5] },
  { ...PLAIN, id: 'blue', name: 'Blue Tone', tint: [0.36, 0.5, 0.68] },
  { ...PLAIN, id: 'sepia', name: 'Sepia Tone', tint: [0.6, 0.49, 0.35] },
  { ...PLAIN, id: 'lighter', name: 'Lightness Increase', light: 0.25 },
  { ...PLAIN, id: 'darker', name: 'Lightness Decrease', light: -0.25 },
  { ...PLAIN, id: 'small', name: 'Reduce File Size', pictures: { longest: 1024, quality: 0.5 } },
];
export const isBuiltIn = ({ id }: ColorFilter): boolean => FILTERS.some((one) => one.id === id);

/** How bright a colour is for the blend modes of PDF (ISO 32000-2, 11.3.5.3). */
const lumOf = (r: number, g: number, b: number): number => 0.3 * r + 0.59 * g + 0.11 * b;

/** The hue of `tint` with the light of a colour; what falls out of the space is drawn to its grey. */
export function tinted([r, g, b]: Triple, tint: Triple): Triple {
  const light = lumOf(r, g, b);
  const by = light - lumOf(...tint);
  const [x, y, z] = [tint[0] + by, tint[1] + by, tint[2] + by];
  const least = Math.min(x, y, z);
  const most = Math.max(x, y, z);
  const pull = Math.min(
    least < 0 ? light / (light - least) : 1,
    most > 1 ? (1 - light) / (most - light) : 1,
  );
  const part = (one: number): number => light + (one - light) * pull;
  return [part(x), part(y), part(z)];
}

/** Changes four-byte pixels in their place. Holes stay as they are. */
export function filterPixels(pixels: Uint8Array | Uint8ClampedArray, filter: ColorFilter): void {
  const { tint, strength, light } = filter;
  if (!tint && light === 0) return;
  const to = light > 0 ? 255 : 0;
  const by = Math.abs(light);
  for (let at = 0; at < pixels.length; at += 4) {
    let color: Triple = [pixels[at] ?? 0, pixels[at + 1] ?? 0, pixels[at + 2] ?? 0];
    if (tint) {
      const [r, g, b] = tinted([color[0] / 255, color[1] / 255, color[2] / 255], tint);
      color = [
        color[0] + (r * 255 - color[0]) * strength,
        color[1] + (g * 255 - color[1]) * strength,
        color[2] + (b * 255 - color[2]) * strength,
      ];
    }
    for (const one of [0, 1, 2] as const)
      pixels[at + one] = Math.round(color[one] + (to - color[one]) * by);
  }
}

const isRecord = (value: unknown): value is Readonly<Record<string, unknown>> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);
const part = (value: unknown, least: number, most: number, usual: number): number =>
  typeof value === 'number' && Number.isFinite(value) ? clamp(value, least, most) : usual;

function readFilter(value: unknown): readonly ColorFilter[] {
  if (!isRecord(value) || typeof value.id !== 'string' || typeof value.name !== 'string') return [];
  const { id, name, tint, pictures } = value;
  const [r, g, b] = Array.isArray(tint) ? tint.map((one: unknown) => part(one, 0, 1, 0)) : [];
  return [
    {
      id,
      name,
      tint: r === undefined || g === undefined || b === undefined ? null : [r, g, b],
      strength: part(value.strength, 0, 1, 1),
      light: part(value.light, -1, 1, 0),
      pictures: isRecord(pictures)
        ? {
            longest: Math.round(part(pictures.longest, 64, 8192, 1024)),
            quality: part(pictures.quality, 0.05, 1, 0.5),
          }
        : null,
    },
  ];
}
export function readFilters(text: string | null): readonly ColorFilter[] {
  if (text === null) return [];
  try {
    const found: unknown = JSON.parse(text);
    return isRecord(found) && Array.isArray(found.filters) ? found.filters.flatMap(readFilter) : [];
  } catch {
    // Somebody else has written there: those that come with the system are still there.
    return [];
  }
}

/** The filters of the system and those of the person, the same for all programs. */
export class FilterBook {
  private readonly own;
  constructor(private readonly store?: StorePort) {
    this.own = createValue<readonly ColorFilter[]>(readFilters(store?.load() ?? null));
    this.subscribe = this.own.subscribe;
  }
  readonly subscribe: (listener: () => void) => () => void;
  private kept: { from: readonly ColorFilter[]; all: readonly ColorFilter[] } | undefined;
  readonly state = (): readonly ColorFilter[] => {
    const from = this.own.state();
    if (this.kept?.from !== from) this.kept = { from, all: [...FILTERS, ...from] };
    return this.kept.all;
  };
  find(id: string | null): ColorFilter | undefined {
    return id === null ? undefined : this.state().find((one) => one.id === id);
  }
  /** Another program may have changed them since. */
  readonly refresh = (): void => {
    const text = JSON.stringify({ filters: this.own.state() });
    const next = readFilters(this.store?.load() ?? text);
    if (JSON.stringify({ filters: next }) !== text) this.own.set(() => next);
  };
  private save(next: readonly ColorFilter[]): void {
    this.own.set(() => next);
    this.store?.save(JSON.stringify({ filters: next }));
  }
  /** A filter like `from`, or one that does nothing yet. */
  add(name: string, from?: ColorFilter): string {
    const taken = new Set(this.state().map(({ id }) => id));
    let count = 1;
    while (taken.has(`own-${count}`)) count += 1;
    const id = `own-${count}`;
    this.save([...this.own.state(), { ...PLAIN, ...from, id, name }]);
    return id;
  }
  change(id: string, patch: Partial<Omit<ColorFilter, 'id'>>): void {
    this.save(this.own.state().map((one) => (one.id === id ? { ...one, ...patch } : one)));
  }
  remove(id: string): void {
    this.save(this.own.state().filter((one) => one.id !== id));
  }
}
