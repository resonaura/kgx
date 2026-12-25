/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { SkyLightningBolt, SkyShootingStar, SkyStarPoint } from './types.js';

export interface MoonObserver {
  readonly latitude: number;
  readonly longitude: number;
  readonly utcOffsetSeconds: number;
}

export interface MoonInfo {
  /** True ecliptic synodic phase in [0, 1): 0 = New, 0.25 = First Quarter, 0.5 = Full, 0.75 = Last Quarter. */
  readonly phase: number;
  readonly illumination: number;
  readonly ageDays: number;
  readonly name: string;
  readonly nextEventLabel: string;
  readonly nextEventDays: number;
  readonly nextMoonsetLabel: string;
  /** Clockwise rotation (degrees) matching how the Moon's axis tilts in the observer's local sky. */
  readonly rotationDeg: number;
}

export interface SolarArcInfo {
  readonly sunriseHour: number;
  readonly sunsetHour: number;
  readonly currentHour: number;
  readonly isDaylight: boolean;
  /** Progress in [0, 1] across the 24-hour curve. */
  readonly dayProgress: number;
  /** Approximate solar elevation in degrees (-45..75) for sky color temperature. */
  readonly elevationDeg: number;
  readonly nextLabel: 'SUNRISE' | 'SUNSET';
  readonly nextTime: string;
  readonly secondaryLabel: string;
}

const RAD = Math.PI / 180;
const DEG = 180 / Math.PI;
const SYNODIC_DAYS = 29.53058867;
const J2000_MS = Date.UTC(2000, 0, 1, 12, 0, 0);

const norm360 = (deg: number): number => ((deg % 360) + 360) % 360;

/** Low-precision Meeus / Astronomical Almanac solar & lunar position (accurate to ~0.3°). */
function solarLunarEphemeris(date: Date): {
  readonly sunLon: number;
  readonly moonLon: number;
  readonly moonRa: number;
  readonly moonDec: number;
  readonly gmstDeg: number;
} {
  const d = (date.getTime() - J2000_MS) / 86_400_000;

  // Solar mean longitude & mean anomaly -> true ecliptic longitude.
  const sunL = norm360(280.46 + 0.9856474 * d);
  const sunM = norm360(357.528 + 0.9856003 * d);
  const sunLon = norm360(sunL + 1.915 * Math.sin(sunM * RAD) + 0.02 * Math.sin(2 * sunM * RAD));

  // Lunar mean longitude, anomaly, argument of latitude, and mean elongation.
  const moonL = norm360(218.316 + 13.176396 * d);
  const moonM = norm360(134.963 + 13.064993 * d);
  const moonF = norm360(93.272 + 13.22935 * d);
  const elongD = norm360(moonL - sunL);

  // Leading periodic perturbations (equation of center, evection, variation, annual equation).
  const moonLon = norm360(
    moonL +
      6.289 * Math.sin(moonM * RAD) +
      1.274 * Math.sin((2 * elongD - moonM) * RAD) +
      0.658 * Math.sin(2 * elongD * RAD) +
      0.214 * Math.sin(2 * moonM * RAD) -
      0.186 * Math.sin(sunM * RAD),
  );
  const moonLat =
    5.128 * Math.sin(moonF * RAD) +
    0.281 * Math.sin((moonM + moonF) * RAD) +
    0.278 * Math.sin((moonM - moonF) * RAD);

  // Ecliptic -> Equatorial coordinates (RA & Dec).
  const obliq = (23.4393 - 0.0000004 * d) * RAD;
  const lam = moonLon * RAD;
  const bet = moonLat * RAD;
  const sinDec = Math.sin(bet) * Math.cos(obliq) + Math.cos(bet) * Math.sin(obliq) * Math.sin(lam);
  const moonDec = Math.asin(Math.max(-1, Math.min(1, sinDec)));
  const y = Math.sin(lam) * Math.cos(obliq) - Math.tan(bet) * Math.sin(obliq);
  const x = Math.cos(lam);
  const moonRa = norm360(Math.atan2(y, x) * DEG);

  // Greenwich Mean Sidereal Time (degrees).
  const gmstDeg = norm360(280.46061837 + 360.98564736629 * d);

  return { sunLon, moonLon, moonRa, moonDec, gmstDeg };
}

/**
 * Computes true lunar phase, illumination, local sky axis rotation (parallactic angle + limb tilt),
 * and real local moonset time for the observer's coordinates without external APIs.
 */
export function computeMoonInfo(date: Date, observer?: MoonObserver): MoonInfo {
  const { sunLon, moonLon, moonRa, moonDec, gmstDeg } = solarLunarEphemeris(date);
  const elongationDeg = norm360(moonLon - sunLon);
  const phase = elongationDeg / 360;
  const ageDays = phase * SYNODIC_DAYS;
  const illumination = Math.round(((1 - Math.cos(elongationDeg * RAD)) / 2) * 100);

  let name = 'New Moon';
  if (phase < 0.03 || phase >= 0.97) name = 'New Moon';
  else if (phase < 0.22) name = 'Waxing Crescent';
  else if (phase < 0.28) name = 'First Quarter';
  else if (phase < 0.47) name = 'Waxing Gibbous';
  else if (phase < 0.53) name = 'Full Moon';
  else if (phase < 0.72) name = 'Waning Gibbous';
  else if (phase < 0.78) name = 'Last Quarter';
  else name = 'Waning Crescent';

  const toFull = phase <= 0.5 ? (0.5 - phase) * SYNODIC_DAYS : (1.5 - phase) * SYNODIC_DAYS;
  const toNew = (1 - phase) * SYNODIC_DAYS;
  const nextIsFull = toFull <= toNew;
  const nextEventDays = Math.max(1, Math.round(nextIsFull ? toFull : toNew));
  const nextEventLabel = nextIsFull ? 'Full Moon' : 'New Moon';

  // Observer-local orientation (parallactic angle) and real moonset hour.
  const lat = observer?.latitude ?? 45;
  const lon = observer?.longitude ?? 0;
  const utcOffsetSec = observer?.utcOffsetSeconds ?? Math.round(lon / 15) * 3600;
  const latRad = lat * RAD;
  const lstDeg = norm360(gmstDeg + lon);
  const hourAngleDeg = ((lstDeg - moonRa + 540) % 360) - 180; // [-180, +180]: negative = East (rising)
  const hRad = hourAngleDeg * RAD;

  // Parallactic angle q: negative when Moon is rising in East (tilts North Pole counter-clockwise),
  // positive when setting in West (tilts clockwise), ~180° in Southern Hemisphere.
  const qRad = Math.atan2(
    Math.sin(hRad),
    Math.tan(latRad) * Math.cos(moonDec) - Math.sin(moonDec) * Math.cos(hRad),
  );
  const rotationDeg = Math.round(qRad * DEG);

  // Real spherical moonset calculation with 1-step ephemeris refinement at the predicted setting time.
  const moonsetFor = (at: Date, currentH: number, dec: number): number | 'above' | 'below' => {
    const cosH0 =
      (Math.sin(0.125 * RAD) - Math.sin(latRad) * Math.sin(dec)) /
      Math.max(1e-5, Math.cos(latRad) * Math.cos(dec));
    if (cosH0 <= -1) return 'above';
    if (cosH0 >= 1) return 'below';
    const halfArcDeg = Math.acos(cosH0) * DEG;
    const deltaDeg = norm360(halfArcDeg - currentH);
    return at.getTime() + (deltaDeg / 14.492) * 3_600_000;
  };
  let nextMoonsetLabel: string;
  const firstGuess = moonsetFor(date, hourAngleDeg, moonDec);
  if (firstGuess === 'above') {
    nextMoonsetLabel = 'Circumpolar';
  } else if (firstGuess === 'below') {
    nextMoonsetLabel = 'Below Horizon';
  } else {
    // Refine once using lunar RA/Dec at the predicted setting instant for ~5-minute accuracy.
    const atSet = solarLunarEphemeris(new Date(firstGuess));
    const setH = ((norm360(atSet.gmstDeg + lon) - atSet.moonRa + 540) % 360) - 180;
    const cosH1 =
      (Math.sin(0.125 * RAD) - Math.sin(latRad) * Math.sin(atSet.moonDec)) /
      Math.max(1e-5, Math.cos(latRad) * Math.cos(atSet.moonDec));
    const refinedMs =
      cosH1 > -1 && cosH1 < 1
        ? firstGuess + ((Math.acos(cosH1) * DEG - setH) / 14.492) * 3_600_000
        : firstGuess;
    nextMoonsetLabel = formatLocalTimeFromOffset(refinedMs, utcOffsetSec);
  }

  return {
    phase,
    illumination,
    ageDays,
    name,
    nextEventLabel,
    nextEventDays,
    nextMoonsetLabel,
    rotationDeg,
  };
}

/** Parses `YYYY-MM-DDTHH:MM` into decimal hours (0..24). */
export function parseIsoLocalHour(iso: string): number {
  const timePart = iso.split('T')[1] ?? '12:00';
  const [h = 12, m = 0] = timePart.split(':').map((part) => Number.parseInt(part, 10));
  if (!Number.isFinite(h)) return 12;
  return Math.max(0, Math.min(24, h + (Number.isFinite(m) ? m : 0) / 60));
}

export function formatClockHour(decimalHour: number): string {
  const wrapped = ((decimalHour % 24) + 24) % 24;
  const h24 = Math.floor(wrapped);
  const mins = Math.round((wrapped - h24) * 60) % 60;
  const period = h24 >= 12 ? 'PM' : 'AM';
  const h12 = h24 % 12 === 0 ? 12 : h24 % 12;
  return `${h12}:${String(mins).padStart(2, '0')} ${period}`;
}

export function formatHourShort(hour24: number): string {
  const wrapped = ((Math.round(hour24) % 24) + 24) % 24;
  const period = wrapped >= 12 ? 'PM' : 'AM';
  const h12 = wrapped % 12 === 0 ? 12 : wrapped % 12;
  return `${h12}${period}`;
}

export function computeSolarArc(
  localIsoTime: string,
  sunriseIso: string,
  sunsetIso: string,
  latitude: number,
): SolarArcInfo {
  const currentHour = parseIsoLocalHour(localIsoTime);
  const sunriseHour = parseIsoLocalHour(sunriseIso);
  const sunsetHour = Math.max(sunriseHour + 1, parseIsoLocalHour(sunsetIso));
  const isDaylight = currentHour >= sunriseHour && currentHour <= sunsetHour;
  const solarNoon = (sunriseHour + sunsetHour) / 2;
  const halfDay = Math.max(1, (sunsetHour - sunriseHour) / 2);

  const maxElev = Math.max(18, Math.min(78, 90 - Math.abs(latitude) * 0.72));
  let elevationDeg: number;
  if (isDaylight) {
    const t = ((currentHour - solarNoon) / halfDay) * (Math.PI / 2);
    elevationDeg = Math.cos(t) * maxElev;
  } else {
    const distFromSunset =
      currentHour > sunsetHour ? currentHour - sunsetHour : 24 - sunsetHour + currentHour;
    const nightLen = Math.max(1, 24 - (sunsetHour - sunriseHour));
    const t = (distFromSunset / nightLen) * Math.PI;
    elevationDeg = -Math.sin(t) * 32;
  }

  const nextLabel: 'SUNRISE' | 'SUNSET' = isDaylight ? 'SUNSET' : 'SUNRISE';
  const nextTime = isDaylight ? formatClockHour(sunsetHour) : formatClockHour(sunriseHour);
  const secondaryLabel = isDaylight
    ? `Sunrise: ${formatClockHour(sunriseHour)}`
    : `Sunset: ${formatClockHour(sunsetHour)}`;

  return {
    sunriseHour,
    sunsetHour,
    currentHour,
    isDaylight,
    dayProgress: currentHour / 24,
    elevationDeg,
    nextLabel,
    nextTime,
    secondaryLabel,
  };
}

export function dayOfYearFromIso(isoDate: string): number {
  const [y = 2026, m = 1, d = 1] = isoDate
    .slice(0, 10)
    .split('-')
    .map((part) => Number.parseInt(part, 10));
  const start = Date.UTC(y, 0, 0);
  const current = Date.UTC(y, Math.max(0, m - 1), d);
  return Math.max(1, Math.min(366, Math.round((current - start) / 86_400_000)));
}

export function formatWeekdayShort(isoDate: string, index: number): string {
  if (index === 0) return 'Today';
  const [y = 2026, m = 1, d = 1] = isoDate
    .slice(0, 10)
    .split('-')
    .map((part) => Number.parseInt(part, 10));
  const dt = new Date(Date.UTC(y, Math.max(0, m - 1), d, 12));
  return dt.toLocaleDateString('en-US', { weekday: 'short', timeZone: 'UTC' });
}

export function formatLocalTimeFromOffset(nowMs: number, utcOffsetSeconds: number): string {
  const shifted = new Date(nowMs + utcOffsetSeconds * 1000);
  const h = shifted.getUTCHours();
  const m = shifted.getUTCMinutes();
  const period = h >= 12 ? 'PM' : 'AM';
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return `${h12}:${String(m).padStart(2, '0')} ${period}`;
}

/**
 * Draws the Apple-Weather-style solar sine horizon arc: dual-tone daylight/night curve crossing
 * the horizon at exact sunrise/sunset, horizon twilight glow near dawn/dusk, and luminous sun orb.
 */
export function drawSolarArc(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  sunriseHour: number,
  sunsetHour: number,
  currentHour: number,
  isDaylight: boolean,
): void {
  const w = Math.max(40, width);
  const h = Math.max(36, height);
  ctx.clearRect(0, 0, w, h);

  const horizonY = h * 0.52;
  const noon = (sunriseHour + sunsetHour) / 2;
  const dayLen = Math.max(2, Math.min(22, sunsetHour - sunriseHour));
  const rawOffset = Math.cos((dayLen / 24) * Math.PI);
  const visOffset = Math.max(-0.26, Math.min(0.26, rawOffset * 0.55));
  const amp = Math.min(24, h * 0.36);
  const curveCenterY = horizonY + visOffset * amp;
  const halfDayAngle = Math.acos(visOffset);
  const nightLen = 24 - dayLen;

  const phaseAt = (hr: number): number => {
    let delta = hr - noon;
    if (delta > 12) delta -= 24;
    if (delta < -12) delta += 24;
    const halfDay = dayLen / 2;
    if (Math.abs(delta) <= halfDay) {
      return (delta / halfDay) * halfDayAngle;
    }
    const sign = delta < 0 ? -1 : 1;
    const nightProgress = (Math.abs(delta) - halfDay) / Math.max(0.5, nightLen / 2);
    return sign * (halfDayAngle + nightProgress * (Math.PI - halfDayAngle));
  };

  const yAt = (hr: number): number => curveCenterY - Math.cos(phaseAt(hr)) * amp;
  const xAt = (hr: number): number => (hr / 24) * w;

  const traceCurve = (): void => {
    ctx.beginPath();
    for (let i = 0; i <= 72; i++) {
      const hr = (i / 72) * 24;
      const x = xAt(hr);
      const y = yAt(hr);
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
  };

  const clampedHr = Math.max(0, Math.min(24, currentHour));
  const sunX = xAt(clampedHr);
  const sunY = yAt(clampedHr);

  // Soft dawn/dusk twilight radiance peeking over the horizon only near sunrise/sunset (zero top clip).
  const proximity = !isDaylight ? Math.max(0, 1 - Math.abs(sunY - horizonY) / 11) : 0;
  if (proximity > 0.05) {
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, 0, w, horizonY);
    ctx.clip();
    const glowR = Math.min(horizonY - 2, Math.max(22, w * 0.16));
    const glow = ctx.createRadialGradient(sunX, horizonY, 1, sunX, horizonY, glowR);
    glow.addColorStop(0, `rgba(255, 255, 255, ${(proximity * 0.46).toFixed(3)})`);
    glow.addColorStop(0.55, `rgba(232, 242, 255, ${(proximity * 0.14).toFixed(3)})`);
    glow.addColorStop(1, 'rgba(255, 255, 255, 0)');
    ctx.fillStyle = glow;
    ctx.fillRect(sunX - glowR, horizonY - glowR, glowR * 2, glowR);
    ctx.restore();
  }

  // Dual-tone solar sine curve: frosted translucent white above horizon, shadowed slate below.
  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.rect(0, 0, w, horizonY);
  ctx.clip();
  traceCurve();
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.34)';
  ctx.stroke();
  ctx.restore();

  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.rect(0, horizonY, w, h - horizonY);
  ctx.clip();
  traceCurve();
  ctx.strokeStyle = 'rgba(8, 14, 24, 0.42)';
  ctx.stroke();
  ctx.restore();

  // Edge-to-edge thin crisp horizon rule.
  ctx.save();
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.58)';
  ctx.lineWidth = 1.1;
  ctx.beginPath();
  ctx.moveTo(0, horizonY);
  ctx.lineTo(w, horizonY);
  ctx.stroke();
  ctx.restore();

  // Live solar marker: luminous glowing sun in daylight, dark ringed orb at night.
  ctx.save();
  if (isDaylight) {
    const halo = ctx.createRadialGradient(sunX, sunY, 2, sunX, sunY, 15);
    halo.addColorStop(0, 'rgba(255, 255, 255, 0.78)');
    halo.addColorStop(0.5, 'rgba(255, 255, 255, 0.22)');
    halo.addColorStop(1, 'rgba(255, 255, 255, 0)');
    ctx.fillStyle = halo;
    ctx.beginPath();
    ctx.arc(sunX, sunY, 15, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(sunX, sunY, 5.4, 0, Math.PI * 2);
    ctx.fill();
  } else {
    ctx.fillStyle = '#262d36';
    ctx.beginPath();
    ctx.arc(sunX, sunY, 5.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.92)';
    ctx.lineWidth = 1.65;
    ctx.stroke();
  }
  ctx.restore();
}

/** Paints pinpoint twinkling stars, meteors, and fork lightning at full native resolution. */
export function drawCrispSkyDetails(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  timeSec: number,
  starOpacity: number,
  stars: readonly SkyStarPoint[],
  shootingStar: SkyShootingStar,
  activeBolt: SkyLightningBolt | null,
): void {
  ctx.clearRect(0, 0, width, height);

  if (starOpacity > 0.01) {
    ctx.save();
    for (const s of stars) {
      const alpha =
        starOpacity * s.brightness * (0.58 + 0.42 * Math.sin(timeSec * s.freq + s.phase));
      if (alpha < 0.02) continue;
      const x = s.u * width;
      const y = s.v * height;
      const rgb =
        s.tint === 'warm' ? '255, 234, 202' : s.tint === 'cool' ? '206, 228, 255' : '242, 248, 255';
      if (s.halo) {
        const glow = ctx.createRadialGradient(x, y, 0.2, x, y, s.r * 3.4);
        glow.addColorStop(0, `rgba(${rgb}, ${(alpha * 0.42).toFixed(3)})`);
        glow.addColorStop(1, `rgba(${rgb}, 0)`);
        ctx.fillStyle = glow;
        ctx.beginPath();
        ctx.arc(x, y, s.r * 3.4, 0, Math.PI * 2);
        ctx.fill();
        const sp = s.r * 2.8;
        ctx.strokeStyle = `rgba(${rgb}, ${(alpha * 0.28).toFixed(3)})`;
        ctx.lineWidth = 0.65;
        ctx.beginPath();
        ctx.moveTo(x - sp, y);
        ctx.lineTo(x + sp, y);
        ctx.moveTo(x, y - sp);
        ctx.lineTo(x, y + sp);
        ctx.stroke();
      }
      ctx.fillStyle = `rgba(${rgb}, ${Math.min(1, alpha).toFixed(3)})`;
      ctx.beginPath();
      ctx.arc(x, y, s.r, 0, Math.PI * 2);
      ctx.fill();
    }
    if (shootingStar.active) {
      const fade = Math.sin((shootingStar.age / 0.62) * Math.PI);
      const hx = shootingStar.u * width;
      const hy = shootingStar.v * height;
      const tx = (shootingStar.u - shootingStar.vu * 0.14) * width;
      const ty = (shootingStar.v - shootingStar.vv * 0.14) * height;
      const grad = ctx.createLinearGradient(hx, hy, tx, ty);
      grad.addColorStop(0, `rgba(255, 252, 244, ${(fade * 0.92 * starOpacity).toFixed(3)})`);
      grad.addColorStop(1, 'rgba(180, 220, 255, 0)');
      ctx.strokeStyle = grad;
      ctx.lineWidth = 1.25;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(hx, hy);
      ctx.lineTo(tx, ty);
      ctx.stroke();
    }
    ctx.restore();
  }

  if (activeBolt) {
    const alpha = Math.max(0, 1 - activeBolt.age / activeBolt.duration);
    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    activeBolt.segments.forEach(([u, v], idx) =>
      idx === 0 ? ctx.moveTo(u * width, v * height) : ctx.lineTo(u * width, v * height),
    );
    ctx.strokeStyle = `rgba(176, 212, 255, ${(alpha * 0.34).toFixed(3)})`;
    ctx.lineWidth = 4.5;
    ctx.stroke();
    ctx.strokeStyle = `rgba(242, 248, 255, ${(alpha * 0.94).toFixed(3)})`;
    ctx.lineWidth = 1.4;
    ctx.stroke();
    ctx.restore();
  }
}
