/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { cloudFields, sampleTile, smoothstep, TEX } from './live/noise.js';
import { drawCrispSkyDetails } from './live/stars.js';
import {
  blendCloudProfiles,
  blendSkyPalettes,
  createCloudProfile,
  sampleSkyStop,
  skyPaletteOf,
  type CloudProfile,
  type SkyPalette,
} from './palette.js';
import type { SkyLightningBolt, SkyShootingStar, SkyStarPoint, WeatherSceneKind } from './types.js';

export {
  blendSkyPalettes,
  createCloudProfile,
  skyGradientMaterial,
  skyPaletteOf,
  type CloudProfile,
  type SkyPalette,
} from './palette.js';

/** Precomputed fast exponential decay table for `[0, 12]` replacing 80k+ per-frame `Math.exp` calls. */
const EXP_LUT_MAX = 12;
const EXP_LUT_SIZE = 1024;
const EXP_LUT_SCALE = (EXP_LUT_SIZE - 1) / EXP_LUT_MAX;
const EXP_LUT = (() => {
  const out = new Float32Array(EXP_LUT_SIZE);
  for (let i = 0; i < EXP_LUT_SIZE; i += 1) {
    out[i] = Math.exp(-((i / (EXP_LUT_SIZE - 1)) * EXP_LUT_MAX));
  }
  return out;
})();

function fastExpNeg(x: number): number {
  if (x <= 0) return 1;
  if (x >= EXP_LUT_MAX) return 0;
  return EXP_LUT[(x * EXP_LUT_SCALE) | 0]!;
}

function seeded(n: number): number {
  const s = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return s - Math.floor(s);
}

function hashKey(key: string): number {
  let h = 2166136261;
  for (let i = 0; i < key.length; i++) {
    h ^= key.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0) % 1_000_000;
}

export class SkyRenderer {
  private readonly stars: readonly SkyStarPoint[];
  private readonly sessionSeed: number;
  private cloudProfile: CloudProfile;
  private targetProfile: CloudProfile;
  private lastLocationKey: string | null = null;
  private sweepVelocity = 0;
  private driftMacroX = 0;
  private driftDetailX = 0;
  private driftDetailY = 0;
  private driftWarpX = 0;
  private blendedPalette: SkyPalette | null = null;
  private transitionRemaining = 0;
  private lastTargetScene: WeatherSceneKind | null = null;
  private lightningFlash = 0;
  private nextLightningIn = 3.2;
  private activeBolt: SkyLightningBolt | null = null;
  private shootingStar: SkyShootingStar = {
    active: false,
    u: 0,
    v: 0,
    vu: 0,
    vv: 0,
    age: 0,
    cooldown: 6.5,
  };
  private imageBuffer: ImageData | null = null;
  private bufW = 0;
  private bufH = 0;
  private xScratchW = 0;
  private xScratch = new Float32Array(0);

  constructor(seed: number = Math.floor(Math.random() * 1_000_000)) {
    this.sessionSeed = seed;
    this.cloudProfile = createCloudProfile(seed);
    this.targetProfile = this.cloudProfile;
    this.stars = Array.from({ length: 240 }, (_, i) => {
      const s = i + (seed % 997) * 0.13;
      const mag = seeded(s * 7.3 + 3);
      const bright = mag > 0.93;
      const mid = mag > 0.7;
      const tintPick = seeded(s * 13.7 + 6);
      return {
        u: seeded(s * 3.1 + 1),
        v: Math.pow(seeded(s * 5.7 + 2), 1.38) * 0.78,
        r: bright ? 1.15 + (mag - 0.93) * 5.2 : mid ? 0.78 + (mag - 0.7) * 1.4 : 0.45 + mag * 0.45,
        brightness: bright ? 0.95 : mid ? 0.72 : 0.36 + mag * 0.34,
        phase: seeded(s * 9.1 + 4) * Math.PI * 2,
        freq: 0.65 + seeded(s * 11.3 + 5) * 1.6,
        tint: tintPick > 0.76 ? 'warm' : tintPick < 0.34 ? 'cool' : 'white',
        halo: bright,
      };
    });
  }

  get flashIntensity(): number {
    return this.lightningFlash;
  }
  get currentStarOpacity(): number {
    return this.blendedPalette?.starOpacity ?? 0;
  }
  get isTransitioning(): boolean {
    return this.transitionRemaining > 0.01 || this.sweepVelocity > 0.15;
  }
  get lastImageBuffer(): ImageData | null {
    return this.imageBuffer;
  }
  get needsCrispOverlay(): boolean {
    return (
      this.currentStarOpacity > 0.01 ||
      this.activeBolt !== null ||
      this.lightningFlash > 0.01 ||
      this.lastTargetScene === 'thunderstorm'
    );
  }

  step(
    dt: number,
    _width: number,
    _height: number,
    scene: WeatherSceneKind,
    windSpeed: number,
    locationKey?: string,
  ): void {
    const clampedDt = Math.min(0.08, Math.max(0, dt));
    const speedFactor = 0.45 + Math.min(2.4, windSpeed / 18);

    // Switching cities smoothly glides into a fresh randomized cloud formation with zero teleport.
    if (locationKey !== undefined && locationKey !== this.lastLocationKey) {
      const initial = this.lastLocationKey === null;
      this.lastLocationKey = locationKey;
      const next = createCloudProfile(this.sessionSeed + hashKey(locationKey));
      if (initial) {
        this.cloudProfile = next;
        this.targetProfile = next;
      } else {
        this.targetProfile = next;
        this.sweepVelocity = 16;
        this.transitionRemaining = Math.max(this.transitionRemaining, 1.6);
      }
    }

    const dir = this.cloudProfile.driftDir;
    const sweep = this.sweepVelocity * clampedDt;
    this.sweepVelocity *= Math.exp(-clampedDt * 2.4);
    if (this.sweepVelocity < 0.05) this.sweepVelocity = 0;

    // Independent modulo-TEX accumulators with unit stride -> 100% seamless infinite loop.
    this.driftMacroX =
      (((this.driftMacroX + dir * (clampedDt * 1.35 * speedFactor + sweep)) % TEX) + TEX) % TEX;
    this.driftDetailX =
      (((this.driftDetailX + dir * (clampedDt * 2.35 * speedFactor + sweep * 1.25)) % TEX) + TEX) %
      TEX;
    this.driftDetailY =
      (((this.driftDetailY + clampedDt * 0.55 * speedFactor + sweep * 0.45) % TEX) + TEX) % TEX;
    this.driftWarpX =
      (((this.driftWarpX + dir * (clampedDt * 1.75 * speedFactor + sweep * 0.9)) % TEX) + TEX) %
      TEX;

    // Smoothly interpolate sky palette and cloud formation parameters across weather/city changes.
    const targetPalette = skyPaletteOf(scene);
    if (!this.blendedPalette) {
      this.blendedPalette = targetPalette;
      this.lastTargetScene = scene;
      this.transitionRemaining = 0;
    } else {
      if (this.lastTargetScene !== scene) {
        this.lastTargetScene = scene;
        this.transitionRemaining = 1.6;
      }
      if (this.transitionRemaining > 0) {
        const blend = 1 - Math.exp(-clampedDt * 2.3);
        this.blendedPalette = blendSkyPalettes(this.blendedPalette, targetPalette, blend);
        this.cloudProfile = blendCloudProfiles(this.cloudProfile, this.targetProfile, blend);
        this.transitionRemaining = Math.max(0, this.transitionRemaining - clampedDt);
        if (this.transitionRemaining === 0) {
          this.blendedPalette = targetPalette;
          this.cloudProfile = {
            ...this.cloudProfile,
            ...blendCloudProfiles(this.cloudProfile, this.targetProfile, 1),
          };
        }
      }
    }

    if (scene === 'thunderstorm') {
      this.lightningFlash = Math.max(0, this.lightningFlash - clampedDt * 3.2);
      if (this.activeBolt) {
        this.activeBolt.age += clampedDt;
        if (this.activeBolt.age >= this.activeBolt.duration) this.activeBolt = null;
      }
      this.nextLightningIn -= clampedDt;
      if (this.nextLightningIn <= 0) {
        this.nextLightningIn = 3.6 + Math.random() * 5.4;
        this.lightningFlash = 0.78 + Math.random() * 0.22;
        let bu = 0.2 + Math.random() * 0.6;
        let bv = 0;
        const segments: [number, number][] = [[bu, 0]];
        const maxV = 0.28 + Math.random() * 0.2;
        while (bv < maxV) {
          bu += (Math.random() - 0.5) * 0.055;
          bv += 0.04 + Math.random() * 0.05;
          segments.push([bu, bv]);
        }
        this.activeBolt = { segments, age: 0, duration: 0.26 };
      }
    } else {
      this.lightningFlash = Math.max(0, this.lightningFlash - clampedDt * 4.5);
      if (this.activeBolt) {
        this.activeBolt.age += clampedDt;
        if (this.activeBolt.age >= this.activeBolt.duration) this.activeBolt = null;
      }
    }

    if ((this.blendedPalette?.starOpacity ?? 0) > 0.65) {
      if (this.shootingStar.active) {
        this.shootingStar.u += this.shootingStar.vu * clampedDt;
        this.shootingStar.v += this.shootingStar.vv * clampedDt;
        this.shootingStar.age += clampedDt;
        if (this.shootingStar.age > 0.62) {
          this.shootingStar.active = false;
          this.shootingStar.cooldown = 7 + Math.random() * 8;
        }
      } else if ((this.shootingStar.cooldown -= clampedDt) <= 0) {
        this.shootingStar = {
          active: true,
          u: 0.28 + Math.random() * 0.5,
          v: 0.06 + Math.random() * 0.18,
          vu: -0.42,
          vv: 0.22,
          age: 0,
          cooldown: 8,
        };
      }
    } else {
      this.shootingStar.active = false;
    }
  }

  /** Renders the volumetric FBM cloud & sky dome into the compact pixel buffer `(pw, ph)`. */
  draw(
    ctx: CanvasRenderingContext2D | null,
    pw: number,
    ph: number,
    scene: WeatherSceneKind,
    timeSec: number,
    _windSpeed: number,
    skipBlit = false,
    targetPixels?: Uint8ClampedArray,
  ): void {
    const w = Math.max(16, Math.round(pw));
    const h = Math.max(16, Math.round(ph));
    let data: Uint8ClampedArray;
    if (targetPixels && targetPixels.length === w * h * 4) {
      data = targetPixels;
    } else {
      if (!this.imageBuffer || this.bufW !== w || this.bufH !== h) {
        if (ctx) this.imageBuffer = ctx.createImageData(w, h);
        else if (typeof ImageData !== 'undefined') this.imageBuffer = new ImageData(w, h);
        else return;
        this.bufW = w;
        this.bufH = h;
      }
      data = this.imageBuffer.data;
    }
    if (!this.blendedPalette) {
      this.blendedPalette = skyPaletteOf(scene);
      this.lastTargetScene = scene;
    }
    const palette = this.blendedPalette;
    const [macro, detail] = cloudFields();
    const [sunU, sunV] = palette.sunPos;
    const aspect = w / Math.max(1, h);
    const hasSun = palette.sunOpacity > 0.01;
    const hasMoon = palette.moonGlow > 0.01;
    const hasClouds = palette.cloudOpacity > 0.01;
    const flash = this.lightningFlash;
    const {
      cloudLit: lit,
      cloudMid: mid,
      cloudShadow: shd,
      cloudSoftness: soft,
      cloudFloor: floor,
    } = palette;
    const prof = this.cloudProfile;
    const thresh = Math.max(0.22, Math.min(0.72, palette.cloudThreshold + prof.thresholdJitter));
    const drift1 = this.driftMacroX;
    const drift2 = this.driftDetailX;
    const driftY = this.driftDetailY;
    const driftW = this.driftWarpX;
    const macroMix = 1 - prof.detailMix;
    const [invW, invH, pxScale] = [
      1 / Math.max(1, w - 1),
      1 / Math.max(1, h - 1),
      118 * (aspect * 0.65) * prof.macroScale,
    ];
    if (this.xScratchW !== w) {
      this.xScratchW = w;
      this.xScratch = new Float32Array(w * 6);
    }
    const xs = this.xScratch;
    for (let x = 0; x < w; x++) {
      const u = x * invW;
      xs[x] = u;
      xs[w + x] = u * pxScale - drift1;
      xs[2 * w + x] = u * 155 - drift2 + prof.detailOffsetX;
      xs[3 * w + x] = u * 120 + 35 - driftW + prof.detailOffsetX;
      xs[4 * w + x] = Math.max(0.45, Math.min(0.92, floor + (u - 0.5) * prof.canopyTilt));
      xs[5 * w + x] = hasSun ? (sunU - u) * 7 : -3.5;
    }

    let ptr = 0;
    for (let y = 0; y < h; y++) {
      const v = y * invH;
      const [baseR, baseG, baseB] = sampleSkyStop(palette.skyRgb, v);
      const perspY = Math.pow(v, 0.78) * 96 * prof.macroScale;
      const detailY = Math.pow(v, 0.85) * 145 + driftY + prof.detailOffsetY;
      const fogBand =
        palette.fogOpacity > 0
          ? palette.fogOpacity *
            (0.24 + 0.22 * Math.sin(v * 9.5 + timeSec * 0.25)) *
            smoothstep(0.08, 0.72, v)
          : 0;
      const dv = v - sunV;
      const oneMinusV = (1 - v) * 0.28 + 0.44 + flash * 0.55;
      const ft = flash > 0.02 ? flash * (0.35 + (1 - v) * 0.45) : 0;

      for (let x = 0; x < w; x++) {
        const u = xs[x]!;
        let r = baseR;
        let g = baseG;
        let b = baseB;

        if (hasSun || hasMoon) {
          const du = (u - sunU) * aspect;
          const dist = Math.sqrt(du * du + dv * dv);
          if (hasSun && dist < 3.6) {
            const s = Math.min(
              1,
              (fastExpNeg(dist * 3.2) * 0.45 + fastExpNeg(dist * 14) * 0.82) * palette.sunOpacity,
            );
            r += (palette.sunRgb[0] - r) * s;
            g += (palette.sunRgb[1] - g) * s;
            b += (palette.sunRgb[2] - b) * s;
          }
          if (hasMoon && dist < 2.7) {
            const halo = fastExpNeg(dist * 4.4) * 0.3 * palette.moonGlow;
            r += (210 - r) * halo;
            g += (228 - g) * halo;
            b += (252 - b) * halo;
          }
        }

        const localFloor = xs[4 * w + x]!;
        const canopyFade = 1 - smoothstep(localFloor * 0.42, localFloor, v);
        if (hasClouds && canopyFade > 0.004) {
          const dxS = sampleTile(detail, xs[2 * w + x]!, detailY);
          const dyS = sampleTile(detail, xs[3 * w + x]!, detailY + 23);
          const wx = xs[w + x]! + (dxS - 0.5) * prof.warpAmpX;
          const wy = perspY + (dyS - 0.5) * prof.warpAmpY;
          const mx = prof.originX + (prof.transpose ? wy : wx) * prof.flipX;
          const my = prof.originY + (prof.transpose ? wx : wy) * prof.flipY;
          const rawDensity =
            sampleTile(macro, mx, my) * macroMix +
            sampleTile(
              detail,
              wx * 1.85 - driftW + prof.detailOffsetX,
              wy * 1.85 + 9 + prof.detailOffsetY,
            ) *
              prof.detailMix;
          const cov = smoothstep(thresh, thresh + soft, rawDensity) * canopyFade;
          if (cov > 0.004) {
            const lOff = xs[5 * w + x]!;
            const lx = prof.originX + (prof.transpose ? wy - 4.5 : wx + lOff) * prof.flipX;
            const ly = prof.originY + (prof.transpose ? wx + lOff : wy - 4.5) * prof.flipY;
            const shade = Math.max(
              0,
              Math.min(
                1,
                oneMinusV +
                  (rawDensity - sampleTile(macro, lx, ly)) * 3.1 -
                  (rawDensity - thresh) * 0.52,
              ),
            );
            let cr: number;
            let cg: number;
            let cb: number;
            if (shade < 0.5) {
              const ct = shade * 2;
              cr = shd[0] + (mid[0] - shd[0]) * ct;
              cg = shd[1] + (mid[1] - shd[1]) * ct;
              cb = shd[2] + (mid[2] - shd[2]) * ct;
            } else {
              const ct = (shade - 0.5) * 2;
              cr = mid[0] + (lit[0] - mid[0]) * ct;
              cg = mid[1] + (lit[1] - mid[1]) * ct;
              cb = mid[2] + (lit[2] - mid[2]) * ct;
            }
            if (ft > 0) {
              cr += (226 - cr) * ft;
              cg += (236 - cg) * ft;
              cb += (255 - cb) * ft;
            }
            const alpha = cov * palette.cloudOpacity;
            r += (cr - r) * alpha;
            g += (cg - g) * alpha;
            b += (cb - b) * alpha;
          }
        }

        if (fogBand > 0.004) {
          r += (210 - r) * fogBand;
          g += (222 - g) * fogBand;
          b += (234 - b) * fogBand;
        }
        data[ptr++] = r < 0 ? 0 : r > 255 ? 255 : r | 0;
        data[ptr++] = g < 0 ? 0 : g > 255 ? 255 : g | 0;
        data[ptr++] = b < 0 ? 0 : b > 255 ? 255 : b | 0;
        data[ptr++] = 255;
      }
    }

    if (!skipBlit && !targetPixels && ctx && this.imageBuffer) {
      ctx.putImageData(this.imageBuffer, 0, 0);
    }
  }

  drawCrispOverlay(
    ctx: CanvasRenderingContext2D,
    width: number,
    height: number,
    timeSec: number,
  ): void {
    drawCrispSkyDetails(
      ctx,
      width,
      height,
      timeSec,
      this.blendedPalette?.starOpacity ?? 0,
      this.stars,
      this.shootingStar,
      this.activeBolt,
    );
  }
}
