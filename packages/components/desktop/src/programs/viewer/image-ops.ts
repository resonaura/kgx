/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { encodePng } from '../media/png.js';
import { renderMarkupLayer } from './markup.js';
import { presetById } from './presets.js';
import type { PhotoEditState, RgbHistogram } from './types.js';

const clamp = (v: number): number => (v <= 0 ? 0 : v >= 255 ? 255 : v);

/** Fast deterministic hash returning signed noise in [-1, 1] with smooth Gaussian-like peak. */
function filmHash(x: number, y: number, seed: number): number {
  let h1 = Math.imul(x ^ seed, 374761393) + Math.imul(y ^ (seed << 5), 668265263);
  h1 = Math.imul(h1 ^ (h1 >>> 13), 1274126177);
  h1 = (h1 ^ (h1 >>> 16)) >>> 0;
  let h2 = Math.imul((x + 17) ^ (seed * 3), 2246822519) + Math.imul((y + 31) ^ seed, 3266489917);
  h2 = Math.imul(h2 ^ (h2 >>> 15), 668265263);
  h2 = (h2 ^ (h2 >>> 13)) >>> 0;
  // Triangular / approximate Gaussian distribution feels authentically photographic
  return h1 / 4294967295 + h2 / 4294967295 - 1;
}

function boxBlur3x3(
  src: Uint8ClampedArray,
  width: number,
  height: number,
  passes: number,
): Uint8ClampedArray<ArrayBuffer> {
  let cur = new Uint8ClampedArray(src.length);
  cur.set(src);
  let next = new Uint8ClampedArray(src.length);
  for (let p = 0; p < passes; p += 1) {
    for (let y = 0; y < height; y += 1) {
      const ym = Math.max(0, y - 1) * width;
      const y0 = y * width;
      const yp = Math.min(height - 1, y + 1) * width;
      for (let x = 0; x < width; x += 1) {
        const xm = Math.max(0, x - 1);
        const xp = Math.min(width - 1, x + 1);
        const dst = (y0 + x) * 4;
        for (let ch = 0; ch < 3; ch += 1) {
          const sum =
            (cur[(ym + xm) * 4 + ch] ?? 0) +
            (cur[(ym + x) * 4 + ch] ?? 0) +
            (cur[(ym + xp) * 4 + ch] ?? 0) +
            (cur[(y0 + xm) * 4 + ch] ?? 0) +
            (cur[(y0 + x) * 4 + ch] ?? 0) +
            (cur[(y0 + xp) * 4 + ch] ?? 0) +
            (cur[(yp + xm) * 4 + ch] ?? 0) +
            (cur[(yp + x) * 4 + ch] ?? 0) +
            (cur[(yp + xp) * 4 + ch] ?? 0);
          next[dst + ch] = Math.round(sum / 9);
        }
        next[dst + 3] = cur[dst + 3] ?? 255;
      }
    }
    const swap = cur;
    cur = next;
    next = swap;
  }
  return cur;
}

export interface GradedResult {
  readonly pixels: Uint8ClampedArray;
  readonly histogram: RgbHistogram;
}

/**
 * Applies full non-destructive color grading, filter presets, vignette, halation bloom,
 * clarity/blur, and luminance-weighted organic film grain, returning graded RGBA + 64-bin RGB histogram.
 */
export function gradeImagePixels(
  input: Uint8Array | Uint8ClampedArray,
  width: number,
  height: number,
  edit: PhotoEditState,
  grainSeedOffset = 0,
): GradedResult {
  const preset = presetById(edit.preset);
  const strength = Math.max(0, Math.min(1, edit.presetIntensity));
  const adj = edit.adjustments;

  const exposure = adj.exposure + (preset.exposure ?? 0) * strength;
  const brightness = adj.brightness;
  const contrast = adj.contrast + (preset.contrast ?? 0) * strength;
  const highlights = adj.highlights + (preset.highlights ?? 0) * strength;
  const shadows = adj.shadows + (preset.shadows ?? 0) * strength;
  const saturation = adj.saturation + (preset.saturation ?? 0) * strength;
  const vibrance = adj.vibrance + (preset.vibrance ?? 0) * strength;
  const warmth = adj.warmth + (preset.warmth ?? 0) * strength;
  const tint = adj.tint + (preset.tint ?? 0) * strength;
  const fade = Math.max(0, Math.min(100, adj.fade + (preset.fade ?? 0) * strength));
  const vignette = adj.vignette + (preset.vignette ?? 0) * strength;
  const halation = Math.max(0, Math.min(100, adj.halation + (preset.halation ?? 0) * strength));

  const expMul = Math.pow(2, exposure / 65);
  const brightAdd = brightness * 1.15;
  const contrastFactor = (100 + contrast) / 100;
  const contrastSlope = contrastFactor * contrastFactor;
  const satMul = Math.max(0, 1 + saturation / 100);
  const vibAmt = vibrance / 100;
  const warmR = warmth * 0.55;
  const warmB = -warmth * 0.55;
  const tintG = -tint * 0.45;
  const tintRB = tint * 0.22;
  const fadeLift = (fade / 100) * 44;
  const fadeScale = (255 - fadeLift) / 255;

  const shadowTint = preset.shadowTint;
  const highlightTint = preset.highlightTint;
  const mono = preset.monochrome;
  const sepiaAmt = (preset.sepia ?? 0) * strength;

  const grainAmt = Math.max(0, Math.min(100, edit.grain.amount));
  const grainScale = Math.max(1, edit.grain.size);
  const grainColored = edit.grain.colored;
  const grainSeed = (edit.grain.seed + grainSeedOffset) | 0;

  let working = new Uint8ClampedArray(input.length);
  working.set(input);

  // Optional clarity (unsharp mask) or Gaussian-like soft blur before tonal grading
  if (adj.blur > 0.5) {
    working = boxBlur3x3(working, width, height, Math.min(6, Math.ceil(adj.blur / 3)));
  } else if (adj.clarity > 2) {
    const blurred = boxBlur3x3(working, width, height, 1);
    const amount = (adj.clarity / 100) * 1.15;
    for (let i = 0; i < working.length; i += 4) {
      working[i] = clamp((working[i] ?? 0) + ((working[i] ?? 0) - (blurred[i] ?? 0)) * amount);
      working[i + 1] = clamp(
        (working[i + 1] ?? 0) + ((working[i + 1] ?? 0) - (blurred[i + 1] ?? 0)) * amount,
      );
      working[i + 2] = clamp(
        (working[i + 2] ?? 0) + ((working[i + 2] ?? 0) - (blurred[i + 2] ?? 0)) * amount,
      );
    }
  }

  // Optional halation pre-pass: extract bright highlights, blur, and add warm red/amber bloom
  let haloMap: Uint8ClampedArray | null = null;
  if (halation > 2) {
    const mask = new Uint8ClampedArray(working.length);
    for (let i = 0; i < working.length; i += 4) {
      const lum =
        0.2126 * (working[i] ?? 0) +
        0.7152 * (working[i + 1] ?? 0) +
        0.0722 * (working[i + 2] ?? 0);
      if (lum > 185) {
        const excess = ((lum - 185) / 70) * 255;
        mask[i] = clamp(excess);
        mask[i + 1] = clamp(excess * 0.42);
        mask[i + 2] = clamp(excess * 0.14);
      }
      mask[i + 3] = 255;
    }
    haloMap = boxBlur3x3(mask, width, height, 2);
  }

  const out = new Uint8ClampedArray(working.length);
  const histR = new Uint16Array(64);
  const histG = new Uint16Array(64);
  const histB = new Uint16Array(64);
  const histL = new Uint16Array(64);
  const halfW = width * 0.5;
  const halfH = height * 0.5;
  const invHalfW = halfW > 0 ? 1 / halfW : 0;
  const invHalfH = halfH > 0 ? 1 / halfH : 0;
  const haloStrength = (halation / 100) * 0.58;

  for (let y = 0; y < height; y += 1) {
    const dy = (y - halfH) * invHalfH;
    const dy2 = dy * dy;
    const gy = Math.floor(y / grainScale);
    const row = y * width * 4;
    for (let x = 0; x < width; x += 1) {
      const idx = row + x * 4;
      let r = (working[idx] ?? 0) * expMul + brightAdd;
      let g = (working[idx + 1] ?? 0) * expMul + brightAdd;
      let b = (working[idx + 2] ?? 0) * expMul + brightAdd;
      const a = working[idx + 3] ?? 255;

      // Highlights & Shadows tonal masks
      const lum0 = (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
      if (shadows !== 0) {
        const sMask = Math.max(0, 1 - lum0 * 1.65);
        const sLift = sMask * sMask * shadows * 0.85;
        r += sLift;
        g += sLift;
        b += sLift;
      }
      if (highlights !== 0) {
        const hMask = Math.max(0, (lum0 - 0.38) * 1.6);
        const hShift = hMask * hMask * highlights * 0.75;
        r += hShift;
        g += hShift;
        b += hShift;
      }

      // Contrast
      if (contrast !== 0) {
        r = (r - 128) * contrastSlope + 128;
        g = (g - 128) * contrastSlope + 128;
        b = (b - 128) * contrastSlope + 128;
      }

      // Warmth & Tint
      r += warmR + tintRB;
      g += tintG;
      b += warmB + tintRB;

      // Saturation & Vibrance
      const lum1 = 0.2126 * r + 0.7152 * g + 0.0722 * b;
      if (vibAmt !== 0 || saturation !== 0) {
        const hi = Math.max(r, g, b);
        const lo = Math.min(r, g, b);
        const curSat = hi > 1 ? (hi - lo) / hi : 0;
        const totalSat = Math.max(0, satMul + vibAmt * (1 - curSat));
        r = lum1 + (r - lum1) * totalSat;
        g = lum1 + (g - lum1) * totalSat;
        b = lum1 + (b - lum1) * totalSat;
      }

      // Preset split-toning (shadows vs highlights)
      if (shadowTint && strength > 0) {
        const w = Math.max(0, 1 - lum1 / 140) * strength;
        r += shadowTint[0] * w;
        g += shadowTint[1] * w;
        b += shadowTint[2] * w;
      }
      if (highlightTint && strength > 0) {
        const w = Math.max(0, (lum1 - 115) / 140) * strength;
        r += highlightTint[0] * w;
        g += highlightTint[1] * w;
        b += highlightTint[2] * w;
      }

      // Monochrome preset (Noir / Silver)
      if (mono && strength > 0) {
        const gray = mono[0] * r + mono[1] * g + mono[2] * b;
        r = r + (gray - r) * strength;
        g = g + (gray - g) * strength;
        b = b + (gray - b) * strength;
      }

      // Sepia toning
      if (sepiaAmt > 0) {
        const sr = r * 0.393 + g * 0.769 + b * 0.189;
        const sg = r * 0.349 + g * 0.686 + b * 0.168;
        const sb = r * 0.272 + g * 0.534 + b * 0.131;
        r = r + (sr - r) * sepiaAmt;
        g = g + (sg - g) * sepiaAmt;
        b = b + (sb - b) * sepiaAmt;
      }

      // Halation warm bloom
      if (haloMap) {
        r += (haloMap[idx] ?? 0) * haloStrength;
        g += (haloMap[idx + 1] ?? 0) * haloStrength;
        b += (haloMap[idx + 2] ?? 0) * haloStrength;
      }

      // Matte fade (lift blacks)
      if (fadeLift > 0) {
        r = r * fadeScale + fadeLift;
        g = g * fadeScale + fadeLift;
        b = b * fadeScale + fadeLift;
      }

      // Vignette
      if (vignette !== 0) {
        const dx = (x - halfW) * invHalfW;
        const dist2 = Math.min(1.6, dx * dx + dy2);
        const factor = Math.max(0, dist2 - 0.22) * (vignette / 100) * 0.62;
        if (vignette > 0) {
          const mul = Math.max(0.18, 1 - factor);
          r *= mul;
          g *= mul;
          b *= mul;
        } else {
          const lift = -factor * 155;
          r += lift;
          g += lift;
          b += lift;
        }
      }

      // Organic luminance-weighted film grain
      if (grainAmt > 0) {
        const gx = Math.floor(x / grainScale);
        const lNorm = Math.max(0, Math.min(1, (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255));
        // Midtone peak envelope: authentic silver halide structure
        const envelope = 0.28 + 0.72 * (4 * lNorm * (1 - lNorm));
        const power = (grainAmt / 100) * 58 * envelope;
        if (grainColored) {
          r += filmHash(gx, gy, grainSeed) * power;
          g += filmHash(gx, gy, grainSeed + 1013) * power * 0.92;
          b += filmHash(gx, gy, grainSeed + 2029) * power * 1.06;
        } else {
          const n = filmHash(gx, gy, grainSeed) * power;
          r += n;
          g += n;
          b += n;
        }
      }

      const cr = clamp(Math.round(r));
      const cg = clamp(Math.round(g));
      const cb = clamp(Math.round(b));
      out[idx] = cr;
      out[idx + 1] = cg;
      out[idx + 2] = cb;
      out[idx + 3] = a;

      const br = cr >> 2;
      const bg = cg >> 2;
      const bb = cb >> 2;
      const bl = Math.round(0.2126 * cr + 0.7152 * cg + 0.0722 * cb) >> 2;
      histR[br] = (histR[br] ?? 0) + 1;
      histG[bg] = (histG[bg] ?? 0) + 1;
      histB[bb] = (histB[bb] ?? 0) + 1;
      histL[bl] = (histL[bl] ?? 0) + 1;
    }
  }

  let peak = 1;
  for (let i = 1; i < 63; i += 1) {
    peak = Math.max(peak, histR[i] ?? 0, histG[i] ?? 0, histB[i] ?? 0, histL[i] ?? 0);
  }
  return { pixels: out, histogram: { r: histR, g: histG, b: histB, luma: histL, peak } };
}

export interface DecodedBitmap {
  readonly width: number;
  readonly height: number;
  readonly pixels: Uint8ClampedArray;
}

/** Transforms, crops, grades, and renders markup for final PNG export of an edited photograph. */
export function bakeEditedPhotoPng(source: DecodedBitmap, edit: PhotoEditState): Uint8Array {
  const { pixels } = gradeImagePixels(source.pixels, source.width, source.height, edit);
  if (typeof document !== 'undefined') {
    const base = document.createElement('canvas');
    base.width = source.width;
    base.height = source.height;
    const bCtx = base.getContext('2d');
    if (bCtx) {
      const imgData = bCtx.createImageData(source.width, source.height);
      imgData.data.set(pixels);
      bCtx.putImageData(imgData, 0, 0);

      const rot = edit.transform.rotation;
      const swapped = rot === 90 || rot === 270;
      const fullW = swapped ? source.height : source.width;
      const fullH = swapped ? source.width : source.height;

      const transformed = document.createElement('canvas');
      transformed.width = fullW;
      transformed.height = fullH;
      const tCtx = transformed.getContext('2d');
      if (tCtx) {
        tCtx.save();
        tCtx.translate(fullW / 2, fullH / 2);
        const totalRad = ((rot + edit.transform.straighten) * Math.PI) / 180;
        tCtx.rotate(totalRad);
        if (Math.abs(edit.transform.straighten) > 0.1) {
          const rad = (Math.abs(edit.transform.straighten) * Math.PI) / 180;
          const fillScale =
            Math.cos(rad) +
            Math.sin(rad) * Math.max(source.width / source.height, source.height / source.width);
          tCtx.scale(fillScale, fillScale);
        }
        tCtx.scale(edit.transform.flipH ? -1 : 1, edit.transform.flipV ? -1 : 1);
        tCtx.drawImage(base, -source.width / 2, -source.height / 2);
        tCtx.restore();

        const crop = edit.transform.crop;
        const sx = crop ? Math.round(crop.x * fullW) : 0;
        const sy = crop ? Math.round(crop.y * fullH) : 0;
        const sw = crop ? Math.max(16, Math.round(crop.width * fullW)) : fullW;
        const sh = crop ? Math.max(16, Math.round(crop.height * fullH)) : fullH;

        const outCanvas = document.createElement('canvas');
        outCanvas.width = sw;
        outCanvas.height = sh;
        const oCtx = outCanvas.getContext('2d');
        if (oCtx) {
          oCtx.drawImage(transformed, sx, sy, sw, sh, 0, 0, sw, sh);
          renderMarkupLayer(oCtx, edit.markup, sw, sh, { exporting: true });
          const finalPixels = oCtx.getImageData(0, 0, sw, sh).data;
          return encodePng(
            new Uint8Array(finalPixels.buffer, finalPixels.byteOffset, finalPixels.byteLength),
            sw,
            sh,
          );
        }
      }
    }
  }
  return encodePng(
    new Uint8Array(pixels.buffer, pixels.byteOffset, pixels.byteLength),
    source.width,
    source.height,
  );
}
