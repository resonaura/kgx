/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { swatch, type Swatch } from './colors.js';
export const FACES = [
  'Inter',
  'Nunito',
  'Space Grotesk',
  'Lora',
  'Playfair Display',
  'JetBrains Mono',
] as const;
export const MATERIALS = ['Clear', 'Tinted', 'Frosted', 'Solid'] as const;
export const TIMES = [-1, 60, 120, 300, 600, 1200, 1800, 3600] as const;
export const GRACE = [0, 5, 60, 300, 900, 3600, 14400, -1] as const;

export interface LockPreferences {
  saver: number;
  battery: number;
  mains: number;
  grace: number;
  clock: 'always' | 'locked' | 'never';
  family: (typeof FACES)[number];
  weight: number;
  material: (typeof MATERIALS)[number];
  tint: Swatch;
  opacity: number;
  refraction: number;
  blur: number;
  showUser: boolean;
  depth: boolean;
  hints: boolean;
  showMessage: boolean;
  message: string;
  identify: boolean;
  power: boolean;
  media: boolean;
  accessibility: boolean;
  reducedMotion: boolean;
  opaque: boolean;
  contrast: boolean;
  zoom: boolean;
  keyboard: boolean;
}

export const LOCK: LockPreferences = {
  saver: -1,
  battery: -1,
  mains: -1,
  grace: 0,
  clock: 'always',
  family: 'Inter',
  weight: 600,
  material: 'Clear',
  tint: 'infoForeground',
  opacity: 0.8,
  refraction: 0.65,
  blur: 6,
  showUser: true,
  depth: false,
  hints: true,
  showMessage: false,
  message: '',
  identify: false,
  power: false,
  media: true,
  accessibility: true,
  reducedMotion: false,
  opaque: false,
  contrast: false,
  zoom: false,
  keyboard: false,
};

export function readLock(raw: unknown, base = LOCK): LockPreferences {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return base;
  const r: Record<string, unknown> = Object.fromEntries(Object.entries(raw));
  const out = { ...base };
  for (const [key, value] of Object.entries(r)) {
    if (
      typeof value === 'boolean' &&
      typeof Object.getOwnPropertyDescriptor(LOCK, key)?.value === 'boolean'
    )
      Object.assign(out, { [key]: value });
  }
  const pick = <T extends string | number>(values: readonly T[], x: unknown, fallback: T) =>
    values.find((v) => v === x) ?? fallback;
  const range = (x: unknown, from: number, to: number, fallback: number) =>
    typeof x === 'number' && x >= from && x <= to ? x : fallback;
  return {
    ...out,
    saver: pick(TIMES, r.saver, base.saver),
    battery: pick(TIMES, r.battery, base.battery),
    mains: pick(TIMES, r.mains, base.mains),
    grace: pick(GRACE, r.grace, base.grace),
    clock: pick(['always', 'locked', 'never'] as const, r.clock, base.clock),
    family: pick(FACES, r.family, base.family),
    material: pick(MATERIALS, r.material, base.material),
    weight: range(r.weight, 100, 900, base.weight),
    blur: range(r.blur, 0, 32, base.blur),
    opacity: range(r.opacity, 0.15, 1, base.opacity),
    refraction: range(r.refraction, 0, 1, base.refraction),
    tint: swatch(r.tint, base.tint),
    message: typeof r.message === 'string' ? r.message.trimEnd().slice(0, 160) : base.message,
  };
}

export function idlePhase(p: LockPreferences, plugged: boolean, elapsedMs: number) {
  const display = plugged ? p.mains : p.battery;
  const after = (seconds: number) => (seconds < 0 ? Infinity : seconds * 1000);
  const start = Math.min(after(p.saver), after(display));
  return {
    saver: elapsedMs >= start,
    blank: elapsedMs >= after(display),
    locked: elapsedMs >= start + after(p.grace),
  };
}
