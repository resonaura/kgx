/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { WorldCityCatalogEntry, WorldCityEntry } from './types.js';

const c = (
  id: string,
  name: string,
  country: string,
  code: string,
  timezone: string,
  latitude: number,
  longitude: number,
): WorldCityCatalogEntry => ({ id, name, country, code, timezone, latitude, longitude });

/** Curated IANA world cities database with accurate coordinates for the solar day/night map. */
export const WORLD_CITIES: readonly WorldCityCatalogEntry[] = [
  // North America
  c('honolulu', 'Honolulu', 'United States', 'HNL', 'Pacific/Honolulu', 21.3069, -157.8583),
  c('anchorage', 'Anchorage', 'United States', 'ANC', 'America/Anchorage', 61.2181, -149.9003),
  c('vancouver', 'Vancouver', 'Canada', 'YVR', 'America/Vancouver', 49.2827, -123.1207),
  c('seattle', 'Seattle', 'United States', 'SEA', 'America/Los_Angeles', 47.6062, -122.3321),
  c(
    'san-francisco',
    'San Francisco',
    'United States',
    'SFO',
    'America/Los_Angeles',
    37.7749,
    -122.4194,
  ),
  c(
    'los-angeles',
    'Los Angeles',
    'United States',
    'LAX',
    'America/Los_Angeles',
    34.0522,
    -118.2437,
  ),
  c('phoenix', 'Phoenix', 'United States', 'PHX', 'America/Phoenix', 33.4484, -112.074),
  c('denver', 'Denver', 'United States', 'DEN', 'America/Denver', 39.7392, -104.9903),
  c('calgary', 'Calgary', 'Canada', 'YYC', 'America/Edmonton', 51.0447, -114.0719),
  c('mexico-city', 'Mexico City', 'Mexico', 'MEX', 'America/Mexico_City', 19.4326, -99.1332),
  c('chicago', 'Chicago', 'United States', 'CHI', 'America/Chicago', 41.8781, -87.6298),
  c('dallas', 'Dallas', 'United States', 'DFW', 'America/Chicago', 32.7767, -96.797),
  c('toronto', 'Toronto', 'Canada', 'YYZ', 'America/Toronto', 43.6532, -79.3832),
  c('montreal', 'Montréal', 'Canada', 'YUL', 'America/Toronto', 45.5017, -73.5673),
  c('new-york', 'New York', 'United States', 'NYC', 'America/New_York', 40.7128, -74.006),
  c('boston', 'Boston', 'United States', 'BOS', 'America/New_York', 42.3601, -71.0589),
  c('miami', 'Miami', 'United States', 'MIA', 'America/New_York', 25.7617, -80.1918),
  c('halifax', 'Halifax', 'Canada', 'YHZ', 'America/Halifax', 44.6488, -63.5752),
  // South America
  c('bogota', 'Bogotá', 'Colombia', 'BOG', 'America/Bogota', 4.711, -74.0721),
  c('lima', 'Lima', 'Peru', 'LIM', 'America/Lima', -12.0464, -77.0428),
  c('santiago', 'Santiago', 'Chile', 'SCL', 'America/Santiago', -33.4489, -70.6693),
  c(
    'buenos-aires',
    'Buenos Aires',
    'Argentina',
    'BUE',
    'America/Argentina/Buenos_Aires',
    -34.6037,
    -58.3816,
  ),
  c('sao-paulo', 'São Paulo', 'Brazil', 'GRU', 'America/Sao_Paulo', -23.5505, -46.6333),
  c('rio-de-janeiro', 'Rio de Janeiro', 'Brazil', 'RIO', 'America/Sao_Paulo', -22.9068, -43.1729),
  // Europe & Atlantic
  c('reykjavik', 'Reykjavik', 'Iceland', 'REK', 'Atlantic/Reykjavik', 64.1466, -21.9426),
  c('lisbon', 'Lisbon', 'Portugal', 'LIS', 'Europe/Lisbon', 38.7223, -9.1393),
  c('dublin', 'Dublin', 'Ireland', 'DUB', 'Europe/Dublin', 53.3498, -6.2603),
  c('london', 'London', 'United Kingdom', 'LON', 'Europe/London', 51.5074, -0.1278),
  c('madrid', 'Madrid', 'Spain', 'MAD', 'Europe/Madrid', 40.4168, -3.7038),
  c('paris', 'Paris', 'France', 'PAR', 'Europe/Paris', 48.8566, 2.3522),
  c('amsterdam', 'Amsterdam', 'Netherlands', 'AMS', 'Europe/Amsterdam', 52.3676, 4.9041),
  c('brussels', 'Brussels', 'Belgium', 'BRU', 'Europe/Brussels', 50.8503, 4.3517),
  c('zurich', 'Zürich', 'Switzerland', 'ZRH', 'Europe/Zurich', 47.3769, 8.5417),
  c('berlin', 'Berlin', 'Germany', 'BER', 'Europe/Berlin', 52.52, 13.405),
  c('munich', 'Munich', 'Germany', 'MUC', 'Europe/Berlin', 48.1351, 11.582),
  c('rome', 'Rome', 'Italy', 'ROM', 'Europe/Rome', 41.9028, 12.4964),
  c('vienna', 'Vienna', 'Austria', 'VIE', 'Europe/Vienna', 48.2082, 16.3738),
  c('prague', 'Prague', 'Czechia', 'PRG', 'Europe/Prague', 50.0755, 14.4378),
  c('warsaw', 'Warsaw', 'Poland', 'WAW', 'Europe/Warsaw', 52.2297, 21.0122),
  c('stockholm', 'Stockholm', 'Sweden', 'STO', 'Europe/Stockholm', 59.3293, 18.0686),
  c('oslo', 'Oslo', 'Norway', 'OSL', 'Europe/Oslo', 59.9139, 10.7522),
  c('copenhagen', 'Copenhagen', 'Denmark', 'CPH', 'Europe/Copenhagen', 55.6761, 12.5683),
  c('helsinki', 'Helsinki', 'Finland', 'HEL', 'Europe/Helsinki', 60.1699, 24.9384),
  c('athens', 'Athens', 'Greece', 'ATH', 'Europe/Athens', 37.9838, 23.7275),
  c('kyiv', 'Kyiv', 'Ukraine', 'KYV', 'Europe/Kyiv', 50.4501, 30.5234),
  c('bucharest', 'Bucharest', 'Romania', 'BUH', 'Europe/Bucharest', 44.4268, 26.1025),
  c('istanbul', 'Istanbul', 'Turkey', 'IST', 'Europe/Istanbul', 41.0082, 28.9784),
  // Africa & Middle East
  c('casablanca', 'Casablanca', 'Morocco', 'CAS', 'Africa/Casablanca', 33.5731, -7.5898),
  c('lagos', 'Lagos', 'Nigeria', 'LOS', 'Africa/Lagos', 6.5244, 3.3792),
  c('cairo', 'Cairo', 'Egypt', 'CAI', 'Africa/Cairo', 30.0444, 31.2357),
  c(
    'johannesburg',
    'Johannesburg',
    'South Africa',
    'JNB',
    'Africa/Johannesburg',
    -26.2041,
    28.0473,
  ),
  c('nairobi', 'Nairobi', 'Kenya', 'NBO', 'Africa/Nairobi', -1.2921, 36.8219),
  c('riyadh', 'Riyadh', 'Saudi Arabia', 'RUH', 'Asia/Riyadh', 24.7136, 46.6753),
  c('dubai', 'Dubai', 'UAE', 'DXB', 'Asia/Dubai', 25.2048, 55.2708),
  c('tehran', 'Tehran', 'Iran', 'THR', 'Asia/Tehran', 35.6892, 51.389),
  // Asia
  c('karachi', 'Karachi', 'Pakistan', 'KHI', 'Asia/Karachi', 24.8607, 67.0011),
  c('mumbai', 'Mumbai', 'India', 'BOM', 'Asia/Kolkata', 19.076, 72.8777),
  c('bengaluru', 'Bengaluru', 'India', 'BLR', 'Asia/Kolkata', 12.9716, 77.5946),
  c('new-delhi', 'New Delhi', 'India', 'DEL', 'Asia/Kolkata', 28.6139, 77.209),
  c('kathmandu', 'Kathmandu', 'Nepal', 'KTM', 'Asia/Kathmandu', 27.7172, 85.324),
  c('dhaka', 'Dhaka', 'Bangladesh', 'DAC', 'Asia/Dhaka', 23.8103, 90.4125),
  c('bangkok', 'Bangkok', 'Thailand', 'BKK', 'Asia/Bangkok', 13.7563, 100.5018),
  c('jakarta', 'Jakarta', 'Indonesia', 'JKT', 'Asia/Jakarta', -6.2088, 106.8456),
  c('singapore', 'Singapore', 'Singapore', 'SIN', 'Asia/Singapore', 1.3521, 103.8198),
  c('kuala-lumpur', 'Kuala Lumpur', 'Malaysia', 'KUL', 'Asia/Kuala_Lumpur', 3.139, 101.6869),
  c('hong-kong', 'Hong Kong', 'China', 'HKG', 'Asia/Hong_Kong', 22.3193, 114.1694),
  c('taipei', 'Taipei', 'Taiwan', 'TPE', 'Asia/Taipei', 25.033, 121.5654),
  c('shanghai', 'Shanghai', 'China', 'SHA', 'Asia/Shanghai', 31.2304, 121.4737),
  c('beijing', 'Beijing', 'China', 'BJS', 'Asia/Shanghai', 39.9042, 116.4074),
  c('manila', 'Manila', 'Philippines', 'MNL', 'Asia/Manila', 14.5995, 120.9842),
  c('seoul', 'Seoul', 'South Korea', 'SEL', 'Asia/Seoul', 37.5665, 126.978),
  c('tokyo', 'Tokyo', 'Japan', 'TYO', 'Asia/Tokyo', 35.6762, 139.6503),
  // Oceania
  c('perth', 'Perth', 'Australia', 'PER', 'Australia/Perth', -31.9505, 115.8605),
  c('adelaide', 'Adelaide', 'Australia', 'ADL', 'Australia/Adelaide', -34.9285, 138.6007),
  c('brisbane', 'Brisbane', 'Australia', 'BNE', 'Australia/Brisbane', -27.4698, 153.0251),
  c('sydney', 'Sydney', 'Australia', 'SYD', 'Australia/Sydney', -33.8688, 151.2093),
  c('melbourne', 'Melbourne', 'Australia', 'MEL', 'Australia/Melbourne', -37.8136, 144.9631),
  c('auckland', 'Auckland', 'New Zealand', 'AKL', 'Pacific/Auckland', -36.8485, 174.7633),
];

export interface ZoneTimeInfo {
  readonly hour: number;
  readonly minute: number;
  readonly second: number;
  readonly ms: number;
  readonly wallMs: number;
  readonly dayOfMonth: number;
  readonly digital: string;
  readonly period: 'AM' | 'PM' | '';
  readonly isDay: boolean;
  /** e.g. `Today, +0HRS`, `Today, +9HRS`, `Tomorrow, +14HRS`, `Yesterday, -3HRS`. */
  readonly relativeLabel: string;
  /** Compact offset, e.g. `+9HRS`, `-3HRS`, `+5:30HRS`, `Today`. */
  readonly shortOffset: string;
  /** UTC offset in whole minutes, e.g. `-420`, `+540`, `+330`. */
  readonly utcOffsetMinutes: number;
  /** e.g. `UTC+9`, `UTC-7`, `UTC+5:30`. */
  readonly utcLabel: string;
}

const HOUR_MS = 3_600_000;
const MIN_MS = 60_000;

export function detectLocalTimeZone(): string {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
  } catch {
    return 'UTC';
  }
}

export function detectLocalCity(): WorldCityEntry {
  const tz = detectLocalTimeZone();
  const matched = WORLD_CITIES.find((entry) => entry.timezone === tz);
  if (matched) return { ...matched, isLocal: true };
  const rawName = tz.split('/').at(-1)?.replaceAll('_', ' ') ?? 'Local';
  const offsetHours = -new Date().getTimezoneOffset() / 60;
  return {
    id: `local-${tz.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`,
    name: rawName,
    country: 'Local Time',
    code: rawName.slice(0, 3).toUpperCase(),
    timezone: tz,
    latitude: 42,
    longitude: Math.max(-175, Math.min(175, offsetHours * 15)),
    isLocal: true,
  };
}

export function defaultWorldCities(): readonly WorldCityEntry[] {
  const local = detectLocalCity();
  const starterIds = ['new-york', 'london', 'kyiv', 'tokyo', 'sydney'];
  const list: WorldCityEntry[] = [local];
  for (const id of starterIds) {
    if (list.length >= 4) break;
    const entry = WORLD_CITIES.find((item) => item.id === id);
    if (entry && entry.timezone !== local.timezone) list.push(entry);
  }
  return list;
}

export function formatUtcOffset(offsetMinutes: number): string {
  if (offsetMinutes === 0) return 'UTC';
  const sign = offsetMinutes > 0 ? '+' : '-';
  const abs = Math.abs(offsetMinutes);
  const h = Math.floor(abs / 60);
  const m = abs % 60;
  return m === 0 ? `UTC${sign}${h}` : `UTC${sign}${h}:${String(m).padStart(2, '0')}`;
}

export function formatRelativeHours(diffMinutes: number): string {
  if (diffMinutes === 0) return '+0HRS';
  const sign = diffMinutes > 0 ? '+' : '-';
  const abs = Math.abs(diffMinutes);
  const h = Math.floor(abs / 60);
  const m = abs % 60;
  if (m === 0) return `${sign}${h}${h === 1 ? 'HR' : 'HRS'}`;
  return `${sign}${h}:${String(m).padStart(2, '0')}HRS`;
}

export function formatClockDigits(
  hour24: number,
  minute: number,
  use24Hour: boolean,
): { readonly digital: string; readonly period: 'AM' | 'PM' | '' } {
  const h = ((hour24 % 24) + 24) % 24;
  const mm = String(minute).padStart(2, '0');
  if (use24Hour) {
    return { digital: `${String(h).padStart(2, '0')}:${mm}`, period: '' };
  }
  const period: 'AM' | 'PM' = h >= 12 ? 'PM' : 'AM';
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return { digital: `${h12}:${mm}`, period };
}

function readZoneParts(date: Date, timezone: string) {
  const opts: Intl.DateTimeFormatOptions = {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
    ...(timezone !== 'local' ? { timeZone: timezone } : {}),
  };
  const parts = new Intl.DateTimeFormat('en-GB', opts).formatToParts(date);
  const read = (type: string): number =>
    Number.parseInt(parts.find((p) => p.type === type)?.value ?? '0', 10) || 0;
  return {
    year: read('year'),
    month: read('month'),
    day: read('day'),
    hour: read('hour') % 24,
    minute: read('minute'),
    second: read('second'),
  };
}

/** Computes complete time, day/night flag, and relative Today/Tomorrow/Yesterday offset for a zone. */
export function zoneTimeInfo(date: Date, timezone: string, use24Hour: boolean): ZoneTimeInfo {
  const ms = date.getMilliseconds();
  try {
    const target = readZoneParts(date, timezone);
    const targetUtcWall = Date.UTC(
      target.year,
      target.month - 1,
      target.day,
      target.hour,
      target.minute,
    );
    const actualUtcMinute = Date.UTC(
      date.getUTCFullYear(),
      date.getUTCMonth(),
      date.getUTCDate(),
      date.getUTCHours(),
      date.getUTCMinutes(),
    );
    const utcOffsetMinutes = Math.round((targetUtcWall - actualUtcMinute) / MIN_MS);

    const localUtcWall = Date.UTC(
      date.getFullYear(),
      date.getMonth(),
      date.getDate(),
      date.getHours(),
      date.getMinutes(),
    );
    const diffMinutes = Math.round((targetUtcWall - localUtcWall) / MIN_MS);

    const targetDayUtc = Date.UTC(target.year, target.month - 1, target.day);
    const localDayUtc = Date.UTC(date.getFullYear(), date.getMonth(), date.getDate());
    const dayDiff = Math.round((targetDayUtc - localDayUtc) / 86_400_000);
    const dayWord = dayDiff > 0 ? 'Tomorrow' : dayDiff < 0 ? 'Yesterday' : 'Today';

    const { digital, period } = formatClockDigits(target.hour, target.minute, use24Hour);
    const relHours = formatRelativeHours(diffMinutes);
    return {
      hour: target.hour,
      minute: target.minute,
      second: target.second,
      ms,
      wallMs: target.hour * HOUR_MS + target.minute * MIN_MS + target.second * 1_000 + ms,
      dayOfMonth: target.day || date.getDate(),
      digital,
      period,
      isDay: target.hour >= 6 && target.hour < 18,
      relativeLabel: `${dayWord}, ${relHours}`,
      shortOffset: diffMinutes === 0 ? 'Today' : relHours,
      utcOffsetMinutes,
      utcLabel: formatUtcOffset(utcOffsetMinutes),
    };
  } catch {
    const hour = date.getHours();
    const minute = date.getMinutes();
    const second = date.getSeconds();
    const { digital, period } = formatClockDigits(hour, minute, use24Hour);
    const utcOffsetMinutes = -date.getTimezoneOffset();
    return {
      hour,
      minute,
      second,
      ms,
      wallMs: hour * HOUR_MS + minute * MIN_MS + second * 1_000 + ms,
      dayOfMonth: date.getDate(),
      digital,
      period,
      isDay: hour >= 6 && hour < 18,
      relativeLabel: 'Today, +0HRS',
      shortOffset: 'Today',
      utcOffsetMinutes,
      utcLabel: formatUtcOffset(utcOffsetMinutes),
    };
  }
}

/** Searches world cities by city name, country, airport code, IANA zone, or UTC offset. */
export function searchWorldCities(
  query: string,
  date: Date = new Date(),
  excludeIds?: ReadonlySet<string>,
): readonly (WorldCityCatalogEntry & { readonly utcLabel: string })[] {
  const needle = query.trim().toLowerCase();
  const out: (WorldCityCatalogEntry & { readonly utcLabel: string })[] = [];
  for (const city of WORLD_CITIES) {
    if (excludeIds?.has(city.id)) continue;
    const info = zoneTimeInfo(date, city.timezone, true);
    if (!needle) {
      out.push({ ...city, utcLabel: info.utcLabel });
      continue;
    }
    const haystack =
      `${city.name} ${city.country} ${city.code} ${city.timezone} ${info.utcLabel} ${info.shortOffset}`.toLowerCase();
    if (haystack.includes(needle)) {
      out.push({ ...city, utcLabel: info.utcLabel });
    }
  }
  return out;
}
