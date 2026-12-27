/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { ClockFaceId, DialVisualSpec } from './clock-types.js';

const TAU = Math.PI * 2;

function seeded(n: number): number {
  const s = Math.sin(n * 127.1 + 311.7) * 43758.5453123;
  return s - Math.floor(s);
}

/** Exact closed-form distance from center `(0,0)` to a rounded-square perimeter at angle `ang`. */
export function squircleRay(ang: number, halfSize: number, cornerR: number): number {
  const ax = Math.abs(Math.cos(ang));
  const ay = Math.abs(Math.sin(ang));
  const rc = Math.min(cornerR, halfSize);
  const inner = halfSize - rc;
  const tBox = Math.min(ax > 1e-6 ? halfSize / ax : Infinity, ay > 1e-6 ? halfSize / ay : Infinity);
  if (tBox * ax <= inner + 1e-4 || tBox * ay <= inner + 1e-4) return tBox;
  const b = ax * inner + ay * inner;
  const c = 2 * inner * inner - rc * rc;
  return b + Math.sqrt(Math.max(0, b * b - c));
}

function traceRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
): void {
  const rr = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.arcTo(x + w, y, x + w, y + h, rr);
  ctx.arcTo(x + w, y + h, x, y + h, rr);
  ctx.arcTo(x, y + h, x, y, rr);
  ctx.arcTo(x, y, x + w, y, rr);
  ctx.closePath();
}

/** True continuous anisotropic metallic sunray sheen (360 silky cosine sectors, zero spokes). */
function drawSmoothSunray(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  maxR: number,
  rgb: readonly [number, number, number],
  strength: number,
): void {
  const steps = 360;
  const stepAng = TAU / steps;
  const lightAngle = -0.78;
  ctx.save();
  for (let i = 0; i < steps; i += 1) {
    const a0 = i * stepAng;
    const mid = a0 + stepAng * 0.5;
    const lobe = Math.pow(Math.cos(2 * (mid - lightAngle)), 2);
    const alpha = strength * lobe;
    if (alpha < 0.003) continue;
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.arc(cx, cy, maxR, a0 - 0.005, a0 + stepAng + 0.005);
    ctx.closePath();
    ctx.fillStyle = `rgba(${rgb[0]},${rgb[1]},${rgb[2]},${alpha.toFixed(3)})`;
    ctx.fill();
  }
  ctx.restore();
}

/** Ultra-fine concentric satin brushing (anodized/lathe metal without harsh stripes). */
function drawSatinConcentric(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  maxR: number,
  rgb: readonly [number, number, number],
  strength: number,
): void {
  drawSmoothSunray(ctx, cx, cy, maxR, rgb, strength * 0.72);
  ctx.save();
  const rings = 58;
  ctx.lineWidth = 0.45;
  for (let i = 4; i <= rings; i += 1) {
    const r = (i / rings) * maxR;
    const alpha = i % 2 === 0 ? 0.045 : 0.025;
    ctx.strokeStyle =
      i % 2 === 0 ? `rgba(${rgb[0]},${rgb[1]},${rgb[2]},${alpha})` : `rgba(0,0,0,${alpha})`;
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, TAU);
    ctx.stroke();
  }
  ctx.restore();
}

/** Delicate tactile matte paper / bead-blasted ceramic micro-grain (subtle 2-4% amplitude). */
function drawFineGrain(
  ctx: CanvasRenderingContext2D,
  size: number,
  darkCard: boolean,
  monochrome: boolean,
): void {
  ctx.save();
  const count = Math.min(260, Math.round(size * 1.4));
  for (let i = 0; i < count; i += 1) {
    const x = seeded(i * 5 + 1) * size;
    const y = seeded(i * 5 + 2) * size;
    const a = 0.018 + seeded(i * 5 + 3) * 0.028;
    ctx.fillStyle = monochrome
      ? `rgba(${darkCard ? '255,255,255' : '34,34,34'},${a.toFixed(3)})`
      : darkCard
        ? `rgba(255,252,244,${a.toFixed(3)})`
        : `rgba(38,34,26,${a.toFixed(3)})`;
    ctx.fillRect(x, y, 1, 1);
  }
  ctx.restore();
}

/** Deep astronomical starfield with sub-pixel magnitude distribution (no bulky polka dots). */
function drawStarfield(ctx: CanvasRenderingContext2D, size: number): void {
  ctx.save();
  for (let i = 0; i < 84; i += 1) {
    const x = seeded(i * 7 + 1) * size;
    const y = seeded(i * 7 + 2) * size;
    const mag = seeded(i * 7 + 3);
    const rad = mag > 0.92 ? 0.95 : mag > 0.7 ? 0.65 : 0.42;
    const alpha = 0.14 + Math.pow(mag, 2) * 0.62;
    ctx.fillStyle =
      i % 5 === 0
        ? `rgba(252,232,188,${alpha.toFixed(2)})`
        : `rgba(216,232,255,${alpha.toFixed(2)})`;
    ctx.beginPath();
    ctx.arc(x, y, rad, 0, TAU);
    ctx.fill();
  }
  ctx.restore();
}

/** Draws subtle recessed hairline chronograph sub-registers at 9 and 3 o'clock. */
function drawTwinChronoSubdials(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  half: number,
  accent: string,
  ink: string,
  hairline: string,
): void {
  const sr = half * 0.255;
  const subs = [
    { x: cx - half * 0.44, y: cy, deg: -50, needle: ink },
    { x: cx + half * 0.44, y: cy, deg: 42, needle: accent },
  ] as const;

  for (const sub of subs) {
    ctx.save();
    ctx.beginPath();
    ctx.arc(sub.x, sub.y, sr, 0, TAU);
    ctx.fillStyle = 'rgba(0,0,0,0.28)';
    ctx.fill();
    ctx.strokeStyle = hairline;
    ctx.lineWidth = 0.75;
    ctx.stroke();

    ctx.strokeStyle = 'rgba(255,255,255,0.42)';
    ctx.lineWidth = 0.6;
    for (let t = 0; t < 12; t += 1) {
      const a = (t / 12) * TAU - Math.PI / 2;
      const inner = t % 3 === 0 ? sr * 0.68 : sr * 0.8;
      ctx.beginPath();
      ctx.moveTo(sub.x + Math.cos(a) * inner, sub.y + Math.sin(a) * inner);
      ctx.lineTo(sub.x + Math.cos(a) * (sr * 0.94), sub.y + Math.sin(a) * (sr * 0.94));
      ctx.stroke();
    }

    const rad = ((sub.deg - 90) * Math.PI) / 180;
    ctx.strokeStyle = sub.needle;
    ctx.lineWidth = 1.1;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(sub.x, sub.y);
    ctx.lineTo(sub.x + Math.cos(rad) * (sr * 0.68), sub.y + Math.sin(rad) * (sr * 0.68));
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(sub.x, sub.y, 1.35, 0, TAU);
    ctx.fillStyle = sub.needle;
    ctx.fill();
    ctx.restore();
  }
}

/** Draws a refined framed date window seated cleanly in the 3 or 6 o'clock index slot. */
function drawDateWindow(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  half: number,
  position: 3 | 6,
  dayOfMonth: number,
  spec: DialVisualSpec,
): void {
  const w = Math.max(19, half * 0.25);
  const h = Math.max(15, half * 0.195);
  const x = position === 3 ? cx + half * 0.68 - w / 2 : cx - w / 2;
  const y = position === 3 ? cy - h / 2 : cy + half * 0.66 - h / 2;

  ctx.save();
  traceRoundedRect(ctx, x, y, w, h, 3.5);
  ctx.fillStyle = spec.canvas.dateBg ?? 'rgba(0,0,0,0.34)';
  ctx.fill();
  ctx.strokeStyle = spec.canvas.hairline;
  ctx.lineWidth = 0.85;
  ctx.stroke();

  ctx.fillStyle = spec.canvas.dateInk ?? spec.canvas.numeralColor;
  ctx.font = `600 ${Math.round(h * 0.64)}px Inter, system-ui, sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(String(dayOfMonth), x + w / 2, y + h / 2 + 0.5);
  ctx.restore();
}

function fontForLabel(kind: DialVisualSpec['labelFont'], pxSize: number): string {
  switch (kind) {
    case 'serif':
      return `500 ${pxSize}px Georgia, "Times New Roman", serif`;
    case 'mono':
      return `600 ${pxSize}px "JetBrains Mono", ui-monospace, monospace`;
    case 'bold-editorial':
      return `700 ${pxSize}px Inter, system-ui, sans-serif`;
    case 'sans':
    default:
      return `600 ${pxSize}px Inter, system-ui, sans-serif`;
  }
}

/**
 * Renders any of the 12 modern squircle or circular horological clock dials onto a retina
 * Canvas2D surface — zero skeuomorphic chrome bezels or fake glass-bubble stickers.
 */
export function drawClockDialCanvas(
  ctx: CanvasRenderingContext2D,
  size: number,
  params: {
    readonly face: ClockFaceId;
    readonly spec: DialVisualSpec;
    readonly dayOfMonth: number;
    readonly code?: string;
    readonly digital?: string;
    readonly compact: boolean;
    readonly mono: boolean;
  },
): void {
  const { face, spec, dayOfMonth, code, digital, compact, mono } = params;
  const cx = size / 2;
  const cy = size / 2;
  const half = size / 2;
  const isSquircle = spec.shape === 'squircle';
  const cardCornerR = isSquircle ? (compact ? size * 0.24 : 24) : half;
  const pal = spec.canvas;

  ctx.save();
  if (isSquircle) {
    traceRoundedRect(ctx, 0, 0, size, size, cardCornerR);
  } else {
    ctx.beginPath();
    ctx.arc(cx, cy, half - 0.25, 0, TAU);
  }
  ctx.clip();

  // 1. Base surface fill (skipped in monochrome glass mode so desktop glass shines through).
  if (!mono) {
    if (spec.texture === 'solaris-sky') {
      const sky = ctx.createLinearGradient(0, 0, 0, size);
      sky.addColorStop(0, pal.bgTop);
      sky.addColorStop(0.56, pal.bgBottom);
      sky.addColorStop(1, pal.bgEdge);
      ctx.fillStyle = sky;
      ctx.fillRect(0, 0, size, size);
      // Subtle horizon glow band.
      const horizon = ctx.createRadialGradient(cx, size * 0.78, 2, cx, size * 0.78, size * 0.65);
      horizon.addColorStop(0, 'rgba(255,232,188,0.22)');
      horizon.addColorStop(1, 'rgba(255,232,188,0)');
      ctx.fillStyle = horizon;
      ctx.fillRect(0, 0, size, size);
    } else if (pal.bgTop === pal.bgBottom && pal.bgBottom === pal.bgEdge) {
      ctx.fillStyle = pal.bgTop;
      ctx.fillRect(0, 0, size, size);
    } else {
      const grad = ctx.createRadialGradient(cx, cy * 0.88, size * 0.04, cx, cy, size * 0.78);
      grad.addColorStop(0, pal.bgTop);
      grad.addColorStop(0.68, pal.bgBottom);
      grad.addColorStop(1, pal.bgEdge);
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, size, size);
    }

    // 2. Refined tactile surface material pass.
    const diagR = Math.hypot(half, half);
    if (spec.texture === 'sunray' && pal.sheenRgb) {
      drawSmoothSunray(ctx, cx, cy, diagR, pal.sheenRgb, pal.sheenStrength ?? 0.18);
    } else if (spec.texture === 'satin-concentric' && pal.sheenRgb) {
      drawSatinConcentric(ctx, cx, cy, diagR, pal.sheenRgb, pal.sheenStrength ?? 0.14);
    } else if (spec.texture === 'enamel-depth' && pal.sheenRgb) {
      drawSmoothSunray(ctx, cx, cy, diagR, pal.sheenRgb, pal.sheenStrength ?? 0.08);
    } else if (spec.texture === 'paper-grain') {
      drawFineGrain(ctx, size, spec.darkCard, face === 'california');
    } else if (spec.texture === 'starfield') {
      drawStarfield(ctx, size);
    }
  }

  // Compute exact perimeter geometry helper (squircle tracks hug widget corners seamlessly!).
  const outerMargin = isSquircle ? Math.max(5.5, size * 0.055) : Math.max(3, size * 0.04);
  const trackHalf = half - outerMargin;
  const trackCornerR = Math.max(4, cardCornerR - outerMargin);
  const perimeterR = (ang: number, insetPx = 0): number =>
    isSquircle
      ? squircleRay(ang, Math.max(4, trackHalf - insetPx), Math.max(2, trackCornerR - insetPx))
      : Math.max(4, trackHalf - insetPx);

  // 3. Optional chemin-de-fer (railway) double hairline track hugging the squircle perimeter.
  if (spec.railwayTrack && !compact) {
    const innerInset = Math.max(5, size * 0.042);
    ctx.strokeStyle = pal.hairline;
    ctx.lineWidth = 0.7;
    traceRoundedRect(
      ctx,
      outerMargin,
      outerMargin,
      size - outerMargin * 2,
      size - outerMargin * 2,
      trackCornerR,
    );
    ctx.stroke();
    traceRoundedRect(
      ctx,
      outerMargin + innerInset,
      outerMargin + innerInset,
      size - (outerMargin + innerInset) * 2,
      size - (outerMargin + innerInset) * 2,
      Math.max(3, trackCornerR - innerInset),
    );
    ctx.stroke();
  }

  // Subtle celestial orbit ring on Observatory Moon.
  if (spec.complication === 'observatory-moon' && !compact) {
    ctx.strokeStyle = pal.hairline;
    ctx.lineWidth = 0.7;
    ctx.beginPath();
    ctx.arc(cx, cy, size * 0.34, 0, TAU);
    ctx.stroke();
  }

  // 4. Precision minute & hour indices following the exact dial shape (squircle or circle).
  const totalTicks = compact ? 12 : 60;
  for (let i = 0; i < totalTicks; i += 1) {
    const isHour = compact || i % 5 === 0;
    const hourIdx = compact ? i : i / 5;
    const ang = (i / totalTicks) * TAU - Math.PI / 2;

    if (spec.cardinalOnlyTicks && !isHour) continue;
    // Leave clean breathing room for the 3/6 date window, lunar aperture, or cardinal numerals.
    if (!compact && spec.dateAt === 3 && isHour && hourIdx === 3) continue;
    if (!compact && spec.dateAt === 6 && isHour && hourIdx === 6 && face === 'monolith') continue;
    if (!compact && spec.complication === 'lunar-aperture' && isHour && hourIdx === 6) continue;
    if (
      !compact &&
      spec.complication === 'lunar-aperture' &&
      isHour &&
      (hourIdx === 0 || hourIdx === 3 || hourIdx === 9)
    )
      continue;
    if (!compact && face === 'typograph' && isHour && hourIdx % 3 === 0) continue;

    const rOuter = perimeterR(ang, 0);
    const ux = Math.cos(ang);
    const uy = Math.sin(ang);

    if (isHour && spec.sculptedBatons) {
      const len =
        hourIdx === 0
          ? size * (compact ? 0.13 : 0.095)
          : hourIdx % 3 === 0
            ? size * (compact ? 0.115 : 0.085)
            : size * (compact ? 0.09 : 0.068);
      const thick = Math.max(1.5, size * (hourIdx === 0 ? 0.022 : 0.015));
      const drawBaton = (offsetPerp: number): void => {
        const px0 = -uy * offsetPerp;
        const py0 = ux * offsetPerp;
        ctx.strokeStyle = pal.tickMajor;
        ctx.lineWidth = thick;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(cx + ux * rOuter + px0, cy + uy * rOuter + py0);
        ctx.lineTo(cx + ux * (rOuter - len) + px0, cy + uy * (rOuter - len) + py0);
        ctx.stroke();
      };
      if (hourIdx === 0 && !compact && face !== 'chrono') {
        drawBaton(-thick * 0.95);
        drawBaton(thick * 0.95);
      } else {
        drawBaton(0);
      }
    } else {
      const len =
        face === 'railway'
          ? size * (isHour ? 0.12 : 0.044)
          : spec.railwayTrack && !compact
            ? Math.max(5, size * 0.042)
            : size * (isHour ? (compact ? 0.1 : 0.052) : 0.027);
      const lw =
        face === 'railway'
          ? Math.max(1.2, size * (isHour ? 0.032 : 0.011))
          : Math.max(0.7, size * (isHour ? 0.014 : 0.007));
      ctx.strokeStyle = isHour ? pal.tickMajor : pal.tickMinor;
      ctx.lineWidth = lw;
      ctx.lineCap = face === 'railway' || spec.railwayTrack ? 'butt' : 'round';
      ctx.beginPath();
      ctx.moveTo(cx + ux * rOuter, cy + uy * rOuter);
      ctx.lineTo(cx + ux * (rOuter - len), cy + uy * (rOuter - len));
      ctx.stroke();
    }
  }

  // 5. Crisp canvas-rendered horological numerals aligned strictly to squircle or circular tracks.
  if (!compact && spec.labels.length > 0) {
    const pxSize = Math.round(size * 0.08 * spec.labelScale);
    ctx.fillStyle = pal.numeralColor;
    ctx.font = fontForLabel(spec.labelFont, pxSize);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    const labelInsetPx = size * spec.labelInset - outerMargin;
    for (let idx = 0; idx < spec.labels.length; idx += 1) {
      const label = spec.labels[idx];
      if (!label) continue;
      const ang = (idx / 12) * TAU - Math.PI / 2;
      const dist = perimeterR(ang, Math.max(6, labelInsetPx));
      const lx = cx + Math.cos(ang) * dist;
      const ly = cy + Math.sin(ang) * dist;

      if (spec.radialLabels) {
        ctx.save();
        ctx.translate(lx, ly);
        // Bottom numerals flip upright for effortless legibility.
        const rot = idx >= 4 && idx <= 8 ? ang - Math.PI / 2 : ang + Math.PI / 2;
        ctx.rotate(rot);
        ctx.fillText(label, 0, 0);
        ctx.restore();
      } else {
        ctx.fillText(label, lx, ly + 0.5);
      }
    }
  }

  // 6. Recessed twin sub-registers, date aperture, and clean city/digital micro-captions.
  if (!compact && spec.complication === 'chrono-twin') {
    drawTwinChronoSubdials(ctx, cx, cy, half, pal.accentColor, pal.tickMajor, pal.hairline);
  }
  if (!compact && spec.dateAt !== undefined) {
    drawDateWindow(ctx, cx, cy, half, spec.dateAt, dayOfMonth, spec);
  }
  if (!compact && code && spec.complication !== 'observatory-moon') {
    ctx.save();
    ctx.fillStyle = pal.tickMinor;
    ctx.font = `600 ${Math.round(size * 0.056)}px Inter, system-ui, sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(code, cx, cy - size * 0.145);
    ctx.restore();
  }
  if (!compact && digital && !spec.complication && spec.dateAt !== 6) {
    ctx.save();
    ctx.fillStyle = pal.tickMinor;
    ctx.font = `600 ${Math.round(size * 0.062)}px Inter, system-ui, sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(digital, cx, cy + size * 0.165);
    ctx.restore();
  }

  ctx.restore();
}
