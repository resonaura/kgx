/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { renderMarkupLayer } from './markup.js';
import { presetById } from './presets.js';
import type { ImageTransform, PhotoEditState, RgbHistogram } from './types.js';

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

/** One way of a blur: every pixel becomes the mean of those up to `radius` away on its line. */
function blurLines(
  src: Uint8ClampedArray,
  out: Uint8ClampedArray,
  lines: number,
  length: number,
  lineStep: number,
  step: number,
  radius: number,
): void {
  const size = radius * 2 + 1;
  for (let line = 0; line < lines; line += 1) {
    const start = line * lineStep;
    const last = start + (length - 1) * step;
    for (let ch = 0; ch < 3; ch += 1) {
      let sum = (src[start + ch] ?? 0) * (radius + 1);
      for (let i = 1; i <= radius; i += 1) sum += src[Math.min(last, start + i * step) + ch] ?? 0;
      for (let i = 0; i < length; i += 1) {
        const at = start + i * step;
        out[at + ch] = sum / size;
        const enters = src[Math.min(last, at + (radius + 1) * step) + ch] ?? 0;
        const leaves = src[Math.max(start, at - radius * step) + ch] ?? 0;
        sum += enters - leaves;
      }
    }
  }
}

function boxBlur(
  src: Uint8ClampedArray,
  width: number,
  height: number,
  passes: number,
  radius: number,
): Uint8ClampedArray<ArrayBuffer> {
  const cur = new Uint8ClampedArray(src);
  const half = new Uint8ClampedArray(src);
  for (let pass = 0; pass < passes; pass += 1) {
    blurLines(cur, half, height, width, width * 4, 4, radius);
    blurLines(half, cur, width, height, 4, width * 4, radius);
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
  /** How much larger these pixels are than those that the edit was made on. */
  scale = 1,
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
  const contrastSlope = Math.max(0, (100 + contrast) / 100);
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
  const grainScale = Math.max(1, edit.grain.size * scale);
  const radius = Math.max(1, Math.round(scale));
  const grainColored = edit.grain.colored;
  const grainSeed = (edit.grain.seed + grainSeedOffset) | 0;

  let working = new Uint8ClampedArray(input.length);
  working.set(input);

  // Optional clarity (unsharp mask) or Gaussian-like soft blur before tonal grading
  if (adj.blur > 0.5) {
    working = boxBlur(working, width, height, Math.min(6, Math.ceil(adj.blur / 3)), radius);
  } else if (adj.clarity > 2) {
    const blurred = boxBlur(working, width, height, 1, radius);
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
    haloMap = boxBlur(mask, width, height, 2, radius);
  }

  const out = new Uint8ClampedArray(working.length);
  const histR = new Uint32Array(64);
  const histG = new Uint32Array(64);
  const histB = new Uint32Array(64);
  const histL = new Uint32Array(64);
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
  /** The picture as large as it is, when it was read by the host. */
  readonly whole?: {
    readonly width: number;
    readonly height: number;
    readonly source: CanvasImageSource;
  };
}

export interface BakedPhoto {
  readonly width: number;
  readonly height: number;
  readonly pixels: Uint8Array;
  /** Left out where there are no canvases. */
  readonly canvas?: HTMLCanvasElement;
}

function newCanvas(width: number, height: number) {
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext('2d');
  return context ? { canvas, context } : null;
}

/** Turned pixels on a canvas of their own, before they are cut. */
export function turnedPhoto(
  { width, height }: { readonly width: number; readonly height: number },
  source: Uint8ClampedArray | CanvasImageSource,
  { rotation, flipH, flipV, straighten }: ImageTransform,
): HTMLCanvasElement | null {
  let from: CanvasImageSource;
  if (source instanceof Uint8ClampedArray) {
    const plain = newCanvas(width, height);
    if (!plain) return null;
    const data = plain.context.createImageData(width, height);
    data.data.set(source);
    plain.context.putImageData(data, 0, 0);
    from = plain.canvas;
  } else from = source;
  const swapped = rotation === 90 || rotation === 270;
  const wide = swapped ? height : width;
  const high = swapped ? width : height;
  const turned = newCanvas(wide, high);
  if (!turned) return null;
  const { canvas, context } = turned;
  context.translate(wide / 2, high / 2);
  // Straightened as it is seen, and large enough that no corner is empty.
  context.rotate((straighten * Math.PI) / 180);
  const lean = (Math.abs(straighten) * Math.PI) / 180;
  const fill = Math.cos(lean) + Math.sin(lean) * Math.max(wide / high, high / wide);
  context.scale(fill, fill);
  context.rotate((rotation * Math.PI) / 180);
  context.scale(flipH ? -1 : 1, flipV ? -1 : 1);
  context.drawImage(from, -width / 2, -height / 2, width, height);
  return canvas;
}

/** A photo with all that was done to it. `scale` is its size against what was worked on. */
export function bakePhoto(source: DecodedBitmap, edit: PhotoEditState, scale = 1): BakedPhoto {
  const { width, height } = source;
  const { pixels } = gradeImagePixels(source.pixels, width, height, edit, 0, scale);
  const turned = turnedPhoto(source, pixels, edit.transform);
  if (turned) {
    const {
      x,
      y,
      width: w,
      height: h,
    } = edit.transform.crop ?? { x: 0, y: 0, width: 1, height: 1 };
    const wide = Math.max(1, Math.round(w * turned.width));
    const high = Math.max(1, Math.round(h * turned.height));
    const out = newCanvas(wide, high);
    if (out) {
      const [left, top] = [Math.round(x * turned.width), Math.round(y * turned.height)];
      out.context.drawImage(turned, left, top, wide, high, 0, 0, wide, high);
      renderMarkupLayer(out.context, edit.markup, wide, high, { exporting: true });
      const { data } = out.context.getImageData(0, 0, wide, high);
      const plain = new Uint8Array(data.buffer, data.byteOffset, data.byteLength);
      return { width: wide, height: high, pixels: plain, canvas: out.canvas };
    }
  }
  return {
    width,
    height,
    pixels: new Uint8Array(pixels.buffer, pixels.byteOffset, pixels.byteLength),
  };
}
