/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { computeSolarState, type SolarSchedule } from '@kgx/ui';
import {
  chain,
  dimmedColors,
  filterColors,
  FILTERS,
  invertedColors,
  isPlain,
  PLAIN,
  warmColors,
  type ColorMatrix,
  type FilterKind,
  type Rgb,
} from './colors.js';

export const NIGHT_MODES = ['off', 'custom', 'sun'] as const;
export type NightMode = (typeof NIGHT_MODES)[number];
export const INVERTS = ['off', 'smart', 'classic'] as const;
export type Invert = (typeof INVERTS)[number];

export interface NightWishes {
  readonly mode: NightMode;
  /** Minutes since midnight. */
  readonly from: number;
  readonly to: number;
  /** From 0 to 1. */
  readonly warmth: number;
  /** What the person has switched by hand, until the schedule says something else. */
  readonly byHand: { readonly on: boolean; readonly until: number } | null;
}

/** How the person wants to see the screen. */
export interface SightWishes {
  readonly night: NightWishes;
  readonly filter: { readonly kind: FilterKind; readonly strength: number; readonly tint: Rgb };
  readonly invert: Invert;
  /** Bright parts are a little darker, so that a flash is less of one. */
  readonly dim: boolean;
}

const DAY = 24 * 60;
const MINUTE_MS = 60_000;

export const SIGHT: SightWishes = {
  night: { mode: 'off', from: 22 * 60, to: 7 * 60, warmth: 0.5, byHand: null },
  filter: { kind: 'none', strength: 1, tint: [1, 0.6, 0.25] },
  invert: 'off',
  dim: false,
};

const fields = (value: unknown): Readonly<Record<string, unknown>> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)
    ? Object.fromEntries(Object.entries(value))
    : {};
const within = (value: unknown, or: number, low: number, high: number): number =>
  typeof value === 'number' && value >= low && value <= high ? value : or;

function readTint(value: unknown, or: Rgb): Rgb {
  if (!Array.isArray(value) || value.length !== 3) return or;
  const [r, g, b] = value.map((part: unknown) => within(part, -1, 0, 1));
  return r === undefined || g === undefined || b === undefined || Math.min(r, g, b) < 0
    ? or
    : [r, g, b];
}

export function readSight(value: unknown, or: SightWishes): SightWishes {
  if (value === undefined) return or;
  const all = fields(value);
  const night = fields(all.night);
  const filter = fields(all.filter);
  const byHand = fields(night.byHand);
  return {
    night: {
      mode: NIGHT_MODES.find((mode) => mode === night.mode) ?? or.night.mode,
      from: Math.round(within(night.from, or.night.from, 0, DAY - 1)),
      to: Math.round(within(night.to, or.night.to, 0, DAY - 1)),
      warmth: within(night.warmth, or.night.warmth, 0, 1),
      byHand:
        typeof byHand.on === 'boolean' && typeof byHand.until === 'number'
          ? { on: byHand.on, until: byHand.until }
          : null,
    },
    filter: {
      kind: FILTERS.find((kind) => kind === filter.kind) ?? or.filter.kind,
      strength: within(filter.strength, or.filter.strength, 0, 1),
      tint: readTint(filter.tint, or.filter.tint),
    },
    invert: INVERTS.find((kind) => kind === all.invert) ?? or.invert,
    dim: typeof all.dim === 'boolean' ? all.dim : or.dim,
  };
}

/** The next time that a clock shows these minutes. */
function nextTime(now: Date, minutes: number): Date {
  const at = new Date(now);
  at.setHours(Math.floor(minutes / 60), minutes % 60, 0, 0);
  if (at <= now) at.setDate(at.getDate() + 1);
  return at;
}

/** What the schedule says by itself, and when it says something else. */
function planned(night: NightWishes, solar: SolarSchedule, now: Date): { on: boolean; next: Date } {
  if (night.mode === 'custom' && night.from !== night.to) {
    const minutes = now.getHours() * 60 + now.getMinutes();
    const { from, to } = night;
    const on = from < to ? minutes >= from && minutes < to : minutes >= from || minutes < to;
    return { on, next: nextTime(now, on ? to : from) };
  }
  // Real time counts here, and not the hour that the person looks at in the wallpaper settings.
  const sun = computeSolarState(now, { ...solar, previewMinutes: null });
  if (night.mode === 'sun') return { on: sun.isDark, next: sun.nextTransitionAt };
  const morning = sun.isDark
    ? sun.nextTransitionAt
    : computeSolarState(new Date(sun.nextTransitionAt.getTime() + MINUTE_MS), {
        ...solar,
        previewMinutes: null,
      }).nextTransitionAt;
  return { on: false, next: morning };
}

/** Whether colours are warm now, and when that may change. */
export function nightNow(
  night: NightWishes,
  solar: SolarSchedule,
  now: Date,
): { readonly on: boolean; readonly next: Date } {
  const plan = planned(night, solar, now);
  const { byHand } = night;
  if (!byHand || byHand.until <= now.getTime()) return plan;
  return { on: byHand.on, next: new Date(byHand.until) };
}

/** The night switched by hand: until the schedule changes, or until morning without one. */
export function switchNight(
  night: NightWishes,
  solar: SolarSchedule,
  on: boolean,
  now = new Date(),
): NightWishes {
  const plan = planned(night, solar, now);
  return { ...night, byHand: plan.on === on ? null : { on, until: plan.next.getTime() } };
}

/** Everything that the colours of the screen go through, or null where nothing is changed. */
export function screenColors(sight: SightWishes, night: boolean): ColorMatrix | null {
  let all: ColorMatrix = PLAIN;
  if (sight.invert !== 'off') all = chain(all, invertedColors(sight.invert === 'smart'));
  const { kind, strength, tint } = sight.filter;
  all = chain(all, filterColors(kind, strength, tint));
  if (sight.dim) all = chain(all, dimmedColors(0.14));
  if (night) all = chain(all, warmColors(sight.night.warmth));
  return isPlain(all) ? null : all;
}
