/* SPDX-License-Identifier: Apache-2.0 */

import type { TimeLocale } from '../locale/state.js';
import { formatSystemNumber } from '../locale/system.js';

export const roles = [
  'stereo',
  'FL',
  'FR',
  'FC',
  'SL',
  'SR',
  'LFE',
  'soundbar',
  'zone',
  'BL',
  'BR',
  'TFL',
  'TFR',
  'TRL',
  'TRR',
] as const;
export type Role = (typeof roles)[number];
export interface Position {
  x: number;
  y: number;
  z: number;
}
export interface SpatialRoomScene {
  width: number;
  depth: number;
  height: number;
  listener: Position;
  surface: 'studio' | 'living' | 'bedroom';
  auto: boolean;
}
export interface Member extends Position {
  id: string;
  role: Role;
  yaw: number;
  latency: number;
  offset: number;
  trim: number;
  invert: boolean;
  filter: 'off' | 'highpass' | 'lowpass';
  hz: number;
  slope: 12 | 24;
  mix: 'stereo' | 'mono' | 'left' | 'right';
  eq: number[];
  equalize: boolean;
  normalize: boolean;
  drift: boolean;
  measured?: number;
}
export const room: SpatialRoomScene = {
  width: 6,
  height: 3,
  depth: 5,
  listener: { x: 3, y: 1.2, z: 3 },
  surface: 'studio',
  auto: false,
};
export const bands = [31, 62, 125, 250, 500, 1000, 2000, 4000, 8000, 16000];
export function member(id: string, latency = 5, index = 0): Member {
  return {
    id,
    latency,
    x: index % 2 ? 4.5 : 1.5,
    z: 1 + (Math.floor(index / 2) % 4),
    y: 1.2,
    yaw: 0,
    role: 'stereo',
    offset: 0,
    trim: 0,
    invert: false,
    filter: 'off',
    hz: 80,
    slope: 24,
    mix: 'stereo',
    eq: bands.map(() => 0),
    equalize: false,
    normalize: false,
    drift: true,
  };
}
export const clamp = (n: number, min: number, max: number) => Math.max(min, Math.min(max, n));
export const distance = (a: Position, b: Position) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
export const travel = (meters: number) => (meters * 1000) / 343;
export const lengthLabel = (s: TimeLocale, m: number) =>
  formatSystemNumber(s, s.measurementSystem === 'metric' ? m : m / 0.3048, {
    style: 'unit',
    unit: s.measurementSystem === 'metric' ? 'meter' : 'foot',
    maximumFractionDigits: 3,
  });
export function speakerPosition(p: Member, l: Position) {
  const d = distance(p, l);
  return {
    role: p.role === 'stereo' || p.role === 'zone' || p.role === 'soundbar' ? 'MONO' : p.role,
    distanceM: d,
    azimuthDeg: (Math.atan2(p.x - l.x, l.z - p.z) * 180) / Math.PI,
    elevationDeg: d ? (Math.asin((p.y - l.y) / d) * 180) / Math.PI : 0,
  };
}
export interface Alignment extends Member {
  volume?: number;
  delay: number;
  effective: number;
  distance: number;
  gainDb: number;
}
export class AudioSyncEngine {
  private previous = new Map<string, { reference: number; sample: number; ppm: number }>();
  /** Endpoint timestamps and the master clock must use the same unit. */
  observe(id: string, reference: number, sample: number) {
    const last = this.previous.get(id);
    if (
      !Number.isFinite(reference) ||
      !Number.isFinite(sample) ||
      (last && reference <= last.reference)
    )
      return last?.ppm ?? 0;
    const current = last
      ? clamp(((sample - last.sample) / (reference - last.reference) - 1) * 1e6, -1000, 1000)
      : 0;
    const ppm = last?.ppm ? last.ppm * 0.85 + current * 0.15 : current;
    this.previous.set(id, { reference, sample, ppm });
    return ppm;
  }
  ratio(id: string) {
    return 1 / (1 + (this.previous.get(id)?.ppm ?? 0) / 1e6);
  }
  telemetry(id: string): {
    readonly ppm: number;
    readonly bufferHealth: number;
    readonly lock: 'locked' | 'adapting' | 'warning';
  } {
    const ppm = Number((this.previous.get(id)?.ppm ?? 0).toFixed(1));
    const abs = Math.abs(ppm);
    const lock = abs <= 12 ? 'locked' : abs <= 55 ? 'adapting' : 'warning';
    const bufferHealth = Math.round(clamp(100 - abs * 0.45, 55, 100));
    return { ppm, bufferHealth, lock };
  }
  align(members: Member[], scene: SpatialRoomScene): Alignment[] {
    const data = members.map((m) => {
      const meters = distance(m, scene.listener);
      // Microphone arrival already includes propagation, DAC and transport.
      const effective = m.measured ?? m.latency + (scene.auto ? travel(meters) : 0);
      return {
        ...m,
        effective,
        distance: meters,
        gainDb: clamp(
          m.trim +
            (scene.auto && m.measured === undefined
              ? 20 * Math.log10(Math.max(0.1, meters) / 2)
              : 0),
          -24,
          12,
        ),
      };
    });
    const target = Math.max(0, ...data.map((m) => m.effective));
    const shift = Math.max(0, ...data.map((m) => m.effective - target - m.offset));
    return data.map((m) => ({ ...m, delay: Math.max(0, target - m.effective + m.offset + shift) }));
  }
}
export interface CalibrationResult {
  id: string;
  arrival: number;
  level: number;
  inverted: boolean;
  confidence: number;
}
export function chirp(rate: number) {
  const n = Math.round(rate * 0.09),
    a = Math.log(Math.min(16000, rate * 0.42) / 180);
  return Float32Array.from(
    { length: n },
    (_, i) =>
      0.07 *
      Math.sin(((2 * Math.PI * 180 * n) / (rate * a)) * Math.expm1((a * i) / n)) *
      Math.sin((Math.PI * i) / n) ** 2,
  );
}
export function rms(x: Float32Array) {
  let energy = 0;
  for (const y of x) energy += y * y;
  return Math.sqrt(energy / Math.max(1, x.length));
}
function fft(x: Float64Array, y: Float64Array, inverse = false) {
  const n = x.length;
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    while (j & bit) {
      j ^= bit;
      bit >>= 1;
    }
    j |= bit;
    if (i < j) {
      [x[i], x[j]] = [x[j], x[i]];
      [y[i], y[j]] = [y[j], y[i]];
    }
  }
  for (let half = 1; half < n; half *= 2) {
    const angle = ((inverse ? 1 : -1) * Math.PI) / half;
    for (let i = 0; i < half; i++) {
      const c = Math.cos(angle * i),
        s = Math.sin(angle * i);
      for (let k = i; k < n; k += 2 * half) {
        const j = k + half,
          re = c * x[j] - s * y[j],
          im = c * y[j] + s * x[j];
        x[j] = x[k] - re;
        y[j] = y[k] - im;
        x[k] += re;
        y[k] += im;
      }
    }
  }
}
/** Linear GCC-PHAT with sub-sample interpolation. Reject silence and uncorrelated captures. */
export function arrival(
  id: string,
  reference: Float32Array,
  recorded: Float32Array,
  rate: number,
): CalibrationResult {
  if (
    !reference.length ||
    recorded.length < reference.length ||
    recorded.length > 1e6 ||
    !Number.isFinite(rate) ||
    rate <= 0
  )
    throw new RangeError('capture');
  const n = 2 ** Math.ceil(Math.log2(reference.length + recorded.length));
  const x = new Float64Array(n),
    y = new Float64Array(n),
    u = new Float64Array(n),
    v = new Float64Array(n);
  x.set(recorded);
  u.set(reference);
  fft(x, y);
  fft(u, v);
  for (let i = 0; i < n; i++) {
    const re = x[i] * u[i] + y[i] * v[i],
      im = y[i] * u[i] - x[i] * v[i];
    const scale = Math.max(1e-8, Math.hypot(re, im));
    x[i] = re / scale;
    y[i] = im / scale;
  }
  fft(x, y, true);
  let peak = 0,
    total = 0;
  const last = recorded.length - reference.length;
  for (let i = 0; i <= last; i++) {
    if (Math.abs(x[i]) > Math.abs(x[peak])) peak = i;
    total += x[i] ** 2;
  }
  const confidence = Math.abs(x[peak]) / Math.max(1e-9, Math.sqrt(total / (last + 1)));
  const amp = rms(recorded.subarray(peak, peak + reference.length));
  if (!Number.isFinite(confidence) || confidence < 7 || amp < 1e-6) throw new Error('no impulse');
  const left = Math.abs(x[peak - 1] ?? 0),
    right = Math.abs(x[peak + 1] ?? 0);
  const fraction =
    peak && peak < last
      ? clamp((right - left) / (4 * Math.abs(x[peak]) - 2 * left - 2 * right || 1), -0.5, 0.5)
      : 0;
  return {
    id,
    arrival: ((peak + fraction) * 1000) / rate,
    confidence,
    level: 20 * Math.log10(amp),
    inverted: x[peak] < 0,
  };
}
export function calibrated(members: Member[], results: CalibrationResult[]) {
  const quietest = Math.min(...results.map((r) => r.level));
  return members.map((m) => {
    const r = results.find((r) => r.id === m.id);
    return r
      ? {
          ...m,
          measured: r.arrival,
          offset: 0,
          trim: clamp(quietest - r.level, -24, 12),
          invert: r.inverted,
        }
      : m;
  });
}
