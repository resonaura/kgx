/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { LngLat, RouteStep } from '@kgx/maps';
import type { TimeLocale } from '../../locale/state.js';
import { formatSystemNumber, formatSystemTime } from '../../locale/system.js';

/** The language of names on the map, as the tiles tell it. */
export function mapLanguage(tag: string | undefined): string {
  const { language, script } = new Intl.Locale(tag ?? 'en').maximize();
  return language === 'zh' && script ? `zh-${script}` : language;
}

const unit = (locale: TimeLocale, value: number, name: string, digits: number): string =>
  formatSystemNumber(locale, value, {
    style: 'unit',
    unit: name,
    unitDisplay: 'short',
    maximumFractionDigits: digits,
  });

/** A length in the units of the region, as exact as one needs on the way. */
export function formatLength(locale: TimeLocale, metres: number): string {
  if (locale.measurementSystem === 'metric') {
    if (metres < 1000) return unit(locale, metreStep(metres), 'meter', 0);
    return unit(locale, metres / 1000, 'kilometer', metres < 10_000 ? 1 : 0);
  }
  const feet = metres * 3.28084;
  if (feet < 1000) return unit(locale, metreStep(feet), 'foot', 0);
  const miles = metres / 1609.344;
  return unit(locale, miles, 'mile', miles < 10 ? 1 : 0);
}
const metreStep = (length: number): number =>
  length < 50 ? Math.max(1, Math.round(length / 5) * 5) : Math.round(length / 10) * 10;

export function formatDuration(locale: TimeLocale, seconds: number): string {
  const minutes = Math.max(1, Math.round(seconds / 60));
  if (minutes < 60) return unit(locale, minutes, 'minute', 0);
  const [hours, rest] = [Math.floor(minutes / 60), minutes % 60];
  const whole = unit(locale, hours, 'hour', 0);
  return rest === 0 || hours >= 10 ? whole : `${whole} ${unit(locale, rest, 'minute', 0)}`;
}

export const formatArrival = (locale: TimeLocale, now: Date, seconds: number): string =>
  formatSystemTime(locale, new Date(now.getTime() + seconds * 1000));

export const formatPoint = ([x, y]: LngLat): string =>
  `${Math.abs(y).toFixed(5)}° ${y < 0 ? 'S' : 'N'}, ${Math.abs(x).toFixed(5)}° ${x < 0 ? 'W' : 'E'}`;

/** Metres between two places as a bird flies. */
export function lengthBetween(a: LngLat, b: LngLat): number {
  const rad = Math.PI / 180;
  const [dy, dx] = [(b[1] - a[1]) * rad, (b[0] - a[0]) * rad];
  const part =
    Math.sin(dy / 2) ** 2 + Math.cos(a[1] * rad) * Math.cos(b[1] * rad) * Math.sin(dx / 2) ** 2;
  return 2 * 6_371_008.8 * Math.asin(Math.min(1, Math.sqrt(part)));
}

/** A round length for the scale of the map, and how many points it takes. */
export function scaleOf(
  locale: TimeLocale,
  metresInPoint: number,
  roomPx: number,
): { readonly label: string; readonly width: number } {
  const metric = locale.measurementSystem === 'metric';
  const most = metresInPoint * roomPx;
  const [name, size] = metric
    ? most >= 1000
      ? (['kilometer', 1000] as const)
      : (['meter', 1] as const)
    : most >= 1609.344
      ? (['mile', 1609.344] as const)
      : (['foot', 0.3048] as const);
  const value = most / size;
  const power = 10 ** Math.floor(Math.log10(value));
  const round = [5, 2, 1].find((step) => step * power <= value) ?? 1;
  const label = unit(locale, round * power, name, 0);
  return { label, width: (round * power * size) / metresInPoint };
}

/** The word for a turn in the list of steps. */
export const TURN_WORDS = {
  depart: 'mapStart',
  arrive: 'mapArrive',
  straight: 'mapStraight',
  'slight-left': 'mapSlightLeft',
  left: 'mapLeft',
  'sharp-left': 'mapSharpLeft',
  'slight-right': 'mapSlightRight',
  right: 'mapRight',
  'sharp-right': 'mapSharpRight',
  uturn: 'mapUturn',
  merge: 'mapMerge',
  'ramp-left': 'mapKeepLeft',
  'ramp-right': 'mapKeepRight',
  roundabout: 'mapRoundabout',
} as const satisfies Readonly<Record<RouteStep['turn'], string>>;

export const KIND_LABELS = {
  food: 'mapKindFood',
  cafe: 'mapKindCafe',
  bar: 'mapKindBar',
  shop: 'mapKindShop',
  grocery: 'mapKindGrocery',
  park: 'mapKindPark',
  transit: 'mapKindTransit',
  train: 'mapKindTrain',
  airport: 'mapKindAirport',
  ferry: 'mapKindFerry',
  culture: 'mapKindCulture',
  stage: 'mapKindStage',
  sight: 'mapKindSight',
  health: 'mapKindHealth',
  school: 'mapKindSchool',
  library: 'mapKindLibrary',
  hotel: 'mapKindHotel',
  money: 'mapKindMoney',
  faith: 'mapKindFaith',
  office: 'mapKindOffice',
  sport: 'mapKindSport',
  parking: 'mapKindParking',
  fuel: 'mapKindFuel',
  post: 'mapKindPost',
  place: 'mapKindPlace',
} as const;
