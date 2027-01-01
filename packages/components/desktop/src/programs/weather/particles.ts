/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { isRainyScene, isSnowyScene } from './codes.js';
import type { CardCollisionRect, WeatherSceneKind } from './types.js';

interface FallingDrop {
  x: number;
  y: number;
  vx: number;
  vy: number;
  len: number;
  width: number;
  alpha: number;
  depth: number;
  isSnow: boolean;
  phase: number;
}

export interface BounceDroplet {
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  life: number;
  maxLife: number;
  isSnow: boolean;
}

export interface RimSplash {
  x: number;
  y: number;
  age: number;
  maxAge: number;
  maxRadius: number;
  isSnow: boolean;
}

interface GlassBead {
  readonly cardU: number;
  cardV: number;
  readonly r: number;
  readonly alpha: number;
  readonly slideSpeed: number;
}

function hash01(seed: number): number {
  const s = Math.sin(seed * 91.3458 + 17.13) * 47453.5453;
  return s - Math.floor(s);
}

/**
 * Foreground rain-bounce, splash-crown, glass-beading, and snowfall physics engine.
 * Falling drops physically intersect registered glass card top edges and launch
 * parabolic rebounding droplets + specular rim ripples.
 */
export class PrecipitationPhysics {
  readonly drops: FallingDrop[] = [];
  readonly bounces: BounceDroplet[] = [];
  readonly splashes: RimSplash[] = [];
  private readonly beads: GlassBead[];
  private width = 960;
  private height = 640;
  private intensity = 0;
  private initialized = false;
  private lastWetScene: WeatherSceneKind = 'rain';

  constructor() {
    this.beads = Array.from({ length: 42 }, (_, i) => ({
      cardU: 0.04 + hash01(i * 3.7 + 1) * 0.92,
      cardV: 0.06 + hash01(i * 5.3 + 2) * 0.88,
      r: 1.0 + hash01(i * 7.1 + 3) * 1.9,
      alpha: 0.1 + hash01(i * 9.3 + 4) * 0.14,
      slideSpeed: hash01(i * 11.7 + 5) > 0.78 ? 0.01 + hash01(i * 13.1 + 6) * 0.02 : 0,
    }));
  }

  get currentIntensity(): number {
    return this.intensity;
  }

  get hasVisibleParticles(): boolean {
    return this.intensity > 0.015 || this.bounces.length > 0 || this.splashes.length > 0;
  }

  private targetCount(scene: WeatherSceneKind): number {
    switch (scene) {
      case 'drizzle':
        return 42;
      case 'rain':
        return 76;
      case 'heavy-rain':
      case 'thunderstorm':
        return 118;
      case 'snow':
        return 72;
      case 'sleet':
        return 88;
      default:
        return 0;
    }
  }

  private spawnDrop(
    scene: WeatherSceneKind,
    windSpeed: number,
    width: number,
    height: number,
    randomY: boolean,
  ): FallingDrop {
    const snowOnly = scene === 'snow';
    const isSnow = snowOnly || (scene === 'sleet' && Math.random() < 0.45);
    const windDrift = Math.max(-90, Math.min(130, 10 + windSpeed * 2.1));
    const depth = Math.random();
    if (isSnow) {
      return {
        x: Math.random() * (width + 80) - 40,
        y: randomY ? Math.random() * height : -12 - Math.random() * 40,
        vx: windDrift * 0.35 + (Math.random() - 0.5) * 22,
        vy: 38 + depth * 52,
        len: 1.6 + depth * 2.2,
        width: 1.3,
        alpha: 0.38 + depth * 0.36,
        depth,
        isSnow: true,
        phase: Math.random() * Math.PI * 2,
      };
    }
    const heavy = scene === 'heavy-rain' || scene === 'thunderstorm';
    const depthScale = 0.62 + depth * 0.55;
    return {
      x: Math.random() * (width + 120) - 60,
      y: randomY ? Math.random() * height : -20 - Math.random() * 90,
      vx: windDrift * (0.75 + depth * 0.35) + (Math.random() - 0.5) * 14,
      vy: ((heavy ? 620 : 490) + Math.random() * 220) * depthScale,
      len: ((heavy ? 18 : 13) + Math.random() * 12) * depthScale,
      width: (heavy ? 1.05 : 0.85) * depthScale,
      alpha: (heavy ? 0.22 : 0.16) + depth * 0.14,
      depth,
      isSnow: false,
      phase: Math.random() * Math.PI * 2,
    };
  }

  private emitImpact(x: number, y: number, isSnow: boolean, heavy: boolean): void {
    this.splashes.push({
      x,
      y,
      age: 0,
      maxAge: isSnow ? 0.9 : 0.26,
      maxRadius: isSnow ? 4.8 : heavy ? 7.8 : 6.2,
      isSnow,
    });

    const count = isSnow
      ? 1
      : heavy
        ? 2 + (Math.random() > 0.35 ? 1 : 0)
        : 1 + (Math.random() > 0.4 ? 1 : 0);
    for (let i = 0; i < count; i++) {
      const spread = (Math.random() - 0.5) * (isSnow ? 42 : 125);
      const lift = isSnow ? -(20 + Math.random() * 26) : -(64 + Math.random() * (heavy ? 95 : 72));
      this.bounces.push({
        x: x + (Math.random() - 0.5) * 3,
        y: y - 1,
        vx: spread,
        vy: lift,
        radius: isSnow ? 1.3 + Math.random() * 0.9 : 0.58 + Math.random() * 0.62,
        life: 0,
        maxLife: isSnow ? 0.5 + Math.random() * 0.3 : 0.24 + Math.random() * 0.18,
        isSnow,
      });
    }
    if (this.bounces.length > 220) this.bounces.splice(0, this.bounces.length - 220);
    if (this.splashes.length > 96) this.splashes.splice(0, this.splashes.length - 96);
  }

  step(
    dt: number,
    width: number,
    height: number,
    scene: WeatherSceneKind,
    windSpeed: number,
    cards: readonly CardCollisionRect[],
    scrollTop: number,
    timeSec: number,
  ): void {
    this.width = Math.max(1, width);
    this.height = Math.max(1, height);
    const clampedDt = Math.min(0.05, Math.max(0, dt));
    const wetNow = isRainyScene(scene) || isSnowyScene(scene);
    if (wetNow) this.lastWetScene = scene;
    const effectiveScene = wetNow ? scene : this.lastWetScene;
    const targetIntensity = wetNow ? 1 : 0;
    if (!this.initialized) {
      this.intensity = targetIntensity;
      this.initialized = true;
    } else {
      const ramp = 1 - Math.exp(-clampedDt * (wetNow ? 2.6 : 3.2));
      this.intensity += (targetIntensity - this.intensity) * ramp;
      if (Math.abs(this.intensity - targetIntensity) < 0.01) this.intensity = targetIntensity;
    }

    const desired = wetNow
      ? this.targetCount(scene)
      : Math.round(this.targetCount(effectiveScene) * this.intensity);
    const heavy = effectiveScene === 'heavy-rain' || effectiveScene === 'thunderstorm';

    while (this.drops.length < desired) {
      this.drops.push(this.spawnDrop(effectiveScene, windSpeed, this.width, this.height, true));
    }
    if (this.drops.length > desired) {
      this.drops.length = desired;
    }

    // Advance falling streaks and test physical collision against visible glass card top edges.
    for (let i = 0; i < this.drops.length; i++) {
      const d = this.drops[i]!;
      const prevX = d.x;
      const prevY = d.y;
      const wobble = d.isSnow ? Math.sin(timeSec * 2.1 + d.phase) * 24 : 0;
      d.x += (d.vx + wobble) * clampedDt;
      d.y += d.vy * clampedDt;

      let hit = false;
      if (this.intensity > 0.15) {
        for (let c = 0; c < cards.length; c++) {
          const card = cards[c]!;
          const topY = card.contentY - scrollTop;
          if (topY < 38 || topY > this.height - 6) continue;
          if (prevY <= topY + 2 && d.y >= topY) {
            const t = d.y === prevY ? 0 : (topY - prevY) / (d.y - prevY);
            const hitX = prevX + (d.x - prevX) * t;
            const margin = Math.min(14, card.radius * 0.55);
            if (hitX >= card.x + margin && hitX <= card.x + card.width - margin) {
              this.emitImpact(hitX, topY, d.isSnow, heavy);
              this.drops[i] = this.spawnDrop(
                effectiveScene,
                windSpeed,
                this.width,
                this.height,
                false,
              );
              hit = true;
              break;
            }
          }
        }
      }
      if (hit) continue;

      if (d.y > this.height + 24 || d.x > this.width + 100 || d.x < -100) {
        this.drops[i] = this.spawnDrop(effectiveScene, windSpeed, this.width, this.height, false);
      }
    }

    // Advance parabolic rebounding droplets with gravity.
    for (let i = this.bounces.length - 1; i >= 0; i--) {
      const b = this.bounces[i]!;
      b.life += clampedDt;
      if (b.life >= b.maxLife) {
        this.bounces.splice(i, 1);
        continue;
      }
      b.vy += (b.isSnow ? 90 : 580) * clampedDt;
      b.x += b.vx * clampedDt;
      b.y += b.vy * clampedDt;
    }

    // Advance rim impact crowns / frost puffs.
    for (let i = this.splashes.length - 1; i >= 0; i--) {
      const sp = this.splashes[i]!;
      sp.age += clampedDt;
      if (sp.age >= sp.maxAge) this.splashes.splice(i, 1);
    }

    if (isRainyScene(effectiveScene) && this.intensity > 0.05) {
      for (const bead of this.beads) {
        if (bead.slideSpeed > 0) {
          bead.cardV += bead.slideSpeed * clampedDt;
          if (bead.cardV > 0.94) bead.cardV = 0.08;
        }
      }
    }
  }

  draw(
    ctx: CanvasRenderingContext2D,
    width: number,
    height: number,
    scene: WeatherSceneKind,
    cards: readonly CardCollisionRect[],
    scrollTop: number,
    flashBoost = 0,
  ): void {
    ctx.clearRect(0, 0, width, height);
    const wetNow = isRainyScene(scene) || isSnowyScene(scene);
    const effectiveScene = wetNow ? scene : this.lastWetScene;
    const rainy = isRainyScene(effectiveScene);
    const snowy = isSnowyScene(effectiveScene);
    const vis = this.intensity;
    if ((!rainy && !snowy) || (!this.hasVisibleParticles && !wetNow)) return;

    // 1. Subtle glass surface water beads clinging inside each visible card (batched into 3 paths).
    if (rainy && cards.length > 0 && vis > 0.04) {
      const beadCountPerCard =
        effectiveScene === 'drizzle' ? 6 : effectiveScene === 'heavy-rain' ? 13 : 9;
      const visibleBeads: { x: number; y: number; r: number }[] = [];
      for (let c = 0; c < cards.length; c++) {
        const card = cards[c]!;
        const topY = card.contentY - scrollTop;
        if (topY + card.height < 44 || topY > height) continue;
        const seedOffset = (c * 7) % this.beads.length;
        for (let k = 0; k < beadCountPerCard; k++) {
          const bead = this.beads[(seedOffset + k) % this.beads.length]!;
          const by = topY + bead.cardV * card.height;
          if (by < 48 || by > height - 4) continue;
          visibleBeads.push({ x: card.x + bead.cardU * card.width, y: by, r: bead.r });
        }
      }
      if (visibleBeads.length > 0) {
        const avgAlpha = 0.165 * vis;
        ctx.save();
        ctx.fillStyle = `rgba(10, 20, 34, ${(avgAlpha * 0.48).toFixed(3)})`;
        ctx.beginPath();
        for (const b of visibleBeads) {
          ctx.moveTo(b.x + b.r * 0.92, b.y);
          ctx.ellipse(b.x, b.y, b.r * 0.92, b.r * 1.16, 0, 0, Math.PI * 2);
        }
        ctx.fill();

        ctx.fillStyle = `rgba(218, 238, 255, ${(avgAlpha * (0.72 + flashBoost * 0.45)).toFixed(3)})`;
        ctx.beginPath();
        for (const b of visibleBeads) {
          const sr = Math.max(0.4, b.r * 0.28);
          const sx = b.x - b.r * 0.25;
          const sy = b.y - b.r * 0.32;
          ctx.moveTo(sx + sr, sy);
          ctx.arc(sx, sy, sr, 0, Math.PI * 2);
        }
        ctx.fill();

        ctx.strokeStyle = `rgba(182, 224, 255, ${(avgAlpha * 0.42).toFixed(3)})`;
        ctx.lineWidth = 0.55;
        ctx.beginPath();
        for (const b of visibleBeads) {
          const ar = b.r * 0.7;
          const ay = b.y + b.r * 0.14;
          ctx.moveTo(b.x + ar * Math.cos(0.25 * Math.PI), ay + ar * Math.sin(0.25 * Math.PI));
          ctx.arc(b.x, ay, ar, 0.25 * Math.PI, 0.75 * Math.PI);
        }
        ctx.stroke();
        ctx.restore();
      }
    }

    // 2. Soft 3-depth atmospheric rain sheets & snowflakes (delicate tapered mist + streaks).
    ctx.save();
    ctx.lineCap = 'round';
    if (rainy && vis > 0.02) {
      const heavy = effectiveScene === 'heavy-rain' || effectiveScene === 'thunderstorm';
      const boost = (1 + flashBoost * 0.55) * vis;
      const drawSheet = (
        minDepth: number,
        maxDepth: number,
        tailScale: number,
        color: string,
        lw: number,
      ): void => {
        ctx.strokeStyle = color;
        ctx.lineWidth = lw;
        ctx.beginPath();
        for (const d of this.drops) {
          if (d.isSnow || d.depth < minDepth || d.depth >= maxDepth) continue;
          const norm = Math.hypot(d.vx, d.vy) || 1;
          const seg = d.len * tailScale;
          ctx.moveTo(d.x - (d.vx / norm) * seg, d.y - (d.vy / norm) * seg);
          ctx.lineTo(d.x, d.y);
        }
        ctx.stroke();
      };
      // Far soft rain curtain
      drawSheet(0, 0.4, 1.0, `rgba(190, 218, 244, ${(0.1 * boost).toFixed(3)})`, 0.72);
      // Mid rain curtain (soft upper tail + gentle core)
      drawSheet(
        0.4,
        0.82,
        1.0,
        `rgba(198, 224, 248, ${(0.11 * boost).toFixed(3)})`,
        heavy ? 0.95 : 0.82,
      );
      drawSheet(
        0.4,
        0.82,
        0.46,
        `rgba(222, 240, 255, ${(0.18 * boost).toFixed(3)})`,
        heavy ? 0.85 : 0.75,
      );
      // Near translucent foreground streaks
      drawSheet(
        0.82,
        1.01,
        1.0,
        `rgba(208, 232, 252, ${(0.14 * boost).toFixed(3)})`,
        heavy ? 1.1 : 0.92,
      );
      drawSheet(
        0.82,
        1.01,
        0.42,
        `rgba(234, 246, 255, ${(0.24 * boost).toFixed(3)})`,
        heavy ? 0.95 : 0.82,
      );
    }
    if (snowy && vis > 0.02) {
      ctx.fillStyle = `rgba(236, 246, 255, ${(0.68 * vis).toFixed(3)})`;
      ctx.beginPath();
      for (const d of this.drops) {
        if (!d.isSnow) continue;
        ctx.moveTo(d.x + d.len, d.y);
        ctx.arc(d.x, d.y, d.len, 0, Math.PI * 2);
      }
      ctx.fill();
    }
    ctx.restore();

    // 3. Soft translucent card-top rim impact crowns and melting snow puffs (alpha-bucketed).
    if (this.splashes.length > 0) {
      ctx.save();
      const baseVis = Math.max(0.25, vis);
      for (let bucket = 0; bucket < 3; bucket += 1) {
        const [minP, maxP] = [bucket / 3, (bucket + 1) / 3];
        const midFade = (1 - (minP + maxP) * 0.5) * baseVis;
        ctx.fillStyle = `rgba(236, 246, 255, ${(midFade * 0.52).toFixed(3)})`;
        ctx.beginPath();
        let hasSnow = false;
        for (const sp of this.splashes) {
          const p = sp.age / sp.maxAge;
          if (!sp.isSnow || p < minP || p >= maxP) continue;
          const rx = sp.maxRadius * (0.7 + p * 0.35);
          ctx.moveTo(sp.x - rx, sp.y - 0.5);
          ctx.ellipse(sp.x, sp.y - 0.5, rx, 1.8 * (1 - p * 0.3), 0, Math.PI, Math.PI * 2);
          hasSnow = true;
        }
        if (hasSnow) ctx.fill();
        ctx.strokeStyle = `rgba(212, 236, 255, ${(midFade * (0.4 + flashBoost * 0.22)).toFixed(3)})`;
        ctx.lineWidth = 0.9;
        ctx.beginPath();
        let hasRain = false;
        for (const sp of this.splashes) {
          const p = sp.age / sp.maxAge;
          if (sp.isSnow || p < minP || p >= maxP) continue;
          const rx = 1.8 + p * sp.maxRadius;
          ctx.moveTo(sp.x - rx, sp.y);
          ctx.ellipse(sp.x, sp.y, rx, Math.max(0.8, 2.2 * (1 - p) * baseVis), 0, Math.PI, Math.PI * 2);
          hasRain = true;
        }
        if (hasRain) ctx.stroke();
      }
      ctx.fillStyle = `rgba(232, 246, 255, ${(0.22 * vis).toFixed(3)})`;
      ctx.beginPath();
      let hasCore = false;
      for (const sp of this.splashes) {
        if (sp.isSnow || sp.age / sp.maxAge >= 0.3) continue;
        ctx.moveTo(sp.x + 1.15, sp.y);
        ctx.arc(sp.x, sp.y, 1.15, 0, Math.PI * 2);
        hasCore = true;
      }
      if (hasCore) ctx.fill();
      ctx.restore();
    }

    // 4. Delicate rebounding micro-droplets arcing smoothly off glass card top edges (alpha-bucketed).
    if (this.bounces.length > 0) {
      ctx.save();
      const baseVis = Math.max(0.25, vis);
      for (let bucket = 0; bucket < 3; bucket += 1) {
        const [minP, maxP] = [bucket / 3, (bucket + 1) / 3];
        const midFade = (1 - (minP + maxP) * 0.5) * baseVis;
        for (const snowPass of [false, true]) {
          ctx.fillStyle = snowPass
            ? `rgba(236, 246, 255, ${(midFade * 0.65).toFixed(3)})`
            : `rgba(214, 238, 255, ${(midFade * (0.48 + flashBoost * 0.2)).toFixed(3)})`;
          ctx.beginPath();
          let any = false;
          for (const b of this.bounces) {
            const p = b.life / b.maxLife;
            if (b.isSnow !== snowPass || p < minP || p >= maxP) continue;
            const r = b.radius * (0.65 + (1 - p) * baseVis * 0.35);
            ctx.moveTo(b.x + r, b.y);
            ctx.arc(b.x, b.y, r, 0, Math.PI * 2);
            any = true;
          }
          if (any) ctx.fill();
        }
      }
      ctx.restore();
    }
  }
}
