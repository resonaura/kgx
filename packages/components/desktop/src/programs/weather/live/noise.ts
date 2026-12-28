/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

export const TEX = 128;
const TEX_MASK = TEX - 1;

function hash2d(ix: number, iy: number, seed: number): number {
  let n = Math.imul(ix, 374761393) + Math.imul(iy, 668265263) + Math.imul(seed, 1442695041);
  n = (n ^ (n >>> 13)) * 1274126177;
  return ((n ^ (n >>> 16)) >>> 0) / 4294967295;
}

function tileableValueNoise(x: number, y: number, period: number, seed: number): number {
  const gx = x * period;
  const gy = y * period;
  const x0 = Math.floor(gx);
  const y0 = Math.floor(gy);
  const fx = gx - x0;
  const fy = gy - y0;
  const ux = fx * fx * fx * (fx * (fx * 6 - 15) + 10);
  const uy = fy * fy * fy * (fy * (fy * 6 - 15) + 10);
  const ix0 = ((x0 % period) + period) % period;
  const iy0 = ((y0 % period) + period) % period;
  const ix1 = (ix0 + 1) % period;
  const iy1 = (iy0 + 1) % period;
  const a = hash2d(ix0, iy0, seed);
  const b = hash2d(ix1, iy0, seed);
  const c = hash2d(ix0, iy1, seed);
  const d = hash2d(ix1, iy1, seed);
  return a + (b - a) * ux + (c - a) * uy + (a - b - c + d) * ux * uy;
}

function bakeFbmField(seed: number, octaves: readonly (readonly [number, number])[]): Float32Array {
  const out = new Float32Array(TEX * TEX);
  const totalAmp = octaves.reduce((sum, [, amp]) => sum + amp, 0);
  for (let y = 0; y < TEX; y++) {
    for (let x = 0; x < TEX; x++) {
      let sum = 0;
      for (let o = 0; o < octaves.length; o++) {
        const [freq, amp] = octaves[o]!;
        sum += tileableValueNoise(x / TEX, y / TEX, freq, seed + o * 31) * amp;
      }
      out[y * TEX + x] = sum / totalAmp;
    }
  }
  return out;
}

let cachedMacro: Float32Array | null = null;
let cachedDetail: Float32Array | null = null;

export function cloudFields(): readonly [Float32Array, Float32Array] {
  if (!cachedMacro) {
    cachedMacro = bakeFbmField(17, [
      [3, 0.5],
      [6, 0.27],
      [12, 0.14],
      [24, 0.065],
      [48, 0.025],
    ]);
    cachedDetail = bakeFbmField(89, [
      [4, 0.48],
      [8, 0.28],
      [16, 0.15],
      [32, 0.09],
    ]);
  }
  return [cachedMacro, cachedDetail!];
}

export function sampleTile(field: Float32Array, fx: number, fy: number): number {
  const xf = Math.floor(fx);
  const yf = Math.floor(fy);
  const tx = fx - xf;
  const ty = fy - yf;
  const x0 = xf & TEX_MASK;
  const y0 = yf & TEX_MASK;
  const x1 = (x0 + 1) & TEX_MASK;
  const y1 = (y0 + 1) & TEX_MASK;
  const r0 = y0 << 7;
  const r1 = y1 << 7;
  const v00 = field[r0 + x0]!;
  const v10 = field[r0 + x1]!;
  const v01 = field[r1 + x0]!;
  const v11 = field[r1 + x1]!;
  return v00 + (v10 - v00) * tx + (v01 - v00) * ty + (v00 - v10 - v01 + v11) * tx * ty;
}

export function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - edge0) / Math.max(1e-5, edge1 - edge0)));
  return t * t * (3 - 2 * t);
}
