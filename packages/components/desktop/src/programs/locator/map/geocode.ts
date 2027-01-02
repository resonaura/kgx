/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { GeoCoord } from '../types.js';

const MAX_CACHE = 400;
const MIN_GAP_MS = 900;

/** Rounds coordinates to ~11 m grid cells so individual house addresses stay distinct. */
export function geoCacheKey(coord: Pick<GeoCoord, 'lat' | 'lon'>): string {
  return `v2:${coord.lat.toFixed(4)},${coord.lon.toFixed(4)}`;
}

interface NominatimAddress {
  readonly house_number?: string;
  readonly road?: string;
  readonly pedestrian?: string;
  readonly neighbourhood?: string;
  readonly suburb?: string;
  readonly city?: string;
  readonly town?: string;
  readonly village?: string;
  readonly municipality?: string;
  readonly state?: string;
  readonly state_code?: string;
  readonly country?: string;
}

interface PhotonProperties {
  readonly type?: string;
  readonly osm_key?: string;
  readonly name?: string;
  readonly street?: string;
  readonly housenumber?: string;
  readonly district?: string;
  readonly city?: string;
  readonly state?: string;
  readonly country?: string;
}

interface PhotonFeature {
  readonly geometry?: { readonly coordinates?: readonly [number, number] };
  readonly properties?: PhotonProperties;
}

const sqDistMeters = (a: GeoCoord, [lon, lat]: readonly [number, number]): number => {
  const cosLat = Math.cos((a.lat * Math.PI) / 180);
  const dx = (lon - a.lon) * 111_320 * cosLat;
  const dy = (lat - a.lat) * 111_320;
  return dx * dx + dy * dy;
};

/**
 * Picks the best Photon feature when resolving a coordinate: always prefers the closest actual
 * house/building carrying its own `housenumber` + `street` (using that building's street rather
 * than a nearby road centerline returned by another lookup).
 */
export function pickClosestHouseFeature(
  features: readonly PhotonFeature[],
  coord: Pick<GeoCoord, 'lat' | 'lon'>,
): PhotonFeature | undefined {
  const withHouse = features.filter(
    (f) => Boolean(f.properties?.housenumber) && Boolean(f.properties?.street),
  );
  if (withHouse.length === 0) return features[0];
  const score = (f: PhotonFeature): readonly [number, number] => {
    const isHouse = f.properties?.type === 'house' || f.properties?.osm_key === 'building';
    const coords = f.geometry?.coordinates;
    const dist =
      coords && Number.isFinite(coords[0]) && Number.isFinite(coords[1])
        ? sqDistMeters(coord, coords)
        : Number.POSITIVE_INFINITY;
    return [isHouse ? 0 : 1, dist];
  };
  return [...withHouse].sort((a, b) => {
    const [ar, ad] = score(a);
    const [br, bd] = score(b);
    return ar !== br ? ar - br : ad - bd;
  })[0];
}

/** Formats an Apple-style concise place string from OSM/Nominatim address parts. */
export function formatReverseAddress(
  addr: NominatimAddress | undefined,
  fallbackDisplay?: string,
): string | null {
  if (addr) {
    const street = [addr.house_number, addr.road ?? addr.pedestrian].filter(Boolean).join(' ').trim();
    const area = addr.neighbourhood ?? addr.suburb ?? '';
    const city = addr.city ?? addr.town ?? addr.village ?? addr.municipality ?? '';
    const region = addr.state_code ?? addr.state ?? '';
    if (street && city) return `${street}, ${city}`;
    if (area && city && area !== city) return `${area}, ${city}`;
    if (city && region && city !== region) return `${city}, ${region}`;
    if (city) return city;
    if (street) return street;
    if (region) return region;
    if (addr.country) return addr.country;
  }
  if (fallbackDisplay) {
    const parts = fallbackDisplay
      .split(',')
      .map((p) => p.trim())
      .filter(Boolean);
    if (parts.length >= 2) return `${parts[0]}, ${parts[1]}`;
    return parts[0] ?? null;
  }
  return null;
}

function formatPhotonAddress(props: PhotonProperties | undefined): string | null {
  if (!props) return null;
  const street = [props.housenumber, props.street].filter(Boolean).join(' ').trim();
  const city = props.city ?? props.district ?? '';
  if (street && city) return `${street}, ${city}`;
  if (props.name && city && props.name !== city) return `${props.name}, ${city}`;
  if (city && props.state) return `${city}, ${props.state}`;
  return city || street || props.name || props.country || null;
}

/**
 * Polite, serialized, cached reverse-geocoder (Nominatim primary with Photon fallback)
 * turning raw Find My / Locator `(lat, lon)` coordinates into crisp street/city addresses.
 */
export class ReverseGeocoder {
  private readonly cache = new Map<string, string>();
  private readonly inflight = new Map<string, Promise<string | null>>();
  private chain: Promise<void> = Promise.resolve();
  private lastCallAt = 0;

  constructor(
    initial?: Readonly<Record<string, string>>,
    private readonly fetchFn: typeof fetch = fetch,
  ) {
    if (initial) {
      for (const [key, value] of Object.entries(initial)) {
        if (typeof value === 'string' && value.trim()) this.cache.set(key, value);
      }
    }
  }

  peek(coord: Pick<GeoCoord, 'lat' | 'lon'>): string | undefined {
    return this.cache.get(geoCacheKey(coord));
  }

  exportCache(): Readonly<Record<string, string>> {
    return Object.fromEntries(this.cache);
  }

  async resolve(coord: GeoCoord, language = 'en'): Promise<string | null> {
    if (!Number.isFinite(coord.lat) || !Number.isFinite(coord.lon)) return null;
    const key = geoCacheKey(coord);
    const cached = this.cache.get(key);
    if (cached) return cached;
    const existing = this.inflight.get(key);
    if (existing) return existing;

    const job = new Promise<string | null>((resolve) => {
      this.chain = this.chain
        .then(async () => {
          const wait = Math.max(0, this.lastCallAt + MIN_GAP_MS - Date.now());
          if (wait > 0) await new Promise((r) => setTimeout(r, wait));
          this.lastCallAt = Date.now();
          const place = await this.query(coord, language);
          if (place) {
            this.cache.set(key, place);
            if (this.cache.size > MAX_CACHE) {
              const oldest = this.cache.keys().next().value;
              if (oldest !== undefined) this.cache.delete(oldest);
            }
          }
          resolve(place);
        })
        .catch(() => resolve(null));
    }).finally(() => {
      this.inflight.delete(key);
    });
    this.inflight.set(key, job);
    return job;
  }

  private async query(coord: GeoCoord, language: string): Promise<string | null> {
    const lat = coord.lat.toFixed(5);
    const lon = coord.lon.toFixed(5);
    const lang = language.split(',')[0]?.trim() || 'en';
    const precise = (coord.accuracyM ?? 0) <= 500;
    const zoom = (coord.accuracyM ?? 0) > 1500 ? 10 : precise ? 18 : 16;
    let nominatimResult: string | null = null;
    let hasHouse = false;
    try {
      const res = await this.fetchFn(
        `https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${lat}&lon=${lon}&zoom=${zoom}&addressdetails=1`,
        {
          headers: {
            Accept: 'application/json',
            'Accept-Language': lang,
            'User-Agent': 'YuzuOS-Locator/1.0 (https://kazumigx.dev)',
          },
          signal: AbortSignal.timeout(7000),
        },
      );
      if (res.ok) {
        const json = (await res.json()) as {
          readonly address?: NominatimAddress;
          readonly display_name?: string;
        };
        hasHouse = Boolean(json.address?.house_number);
        nominatimResult = formatReverseAddress(json.address, json.display_name);
        if (nominatimResult && (hasHouse || !precise)) return nominatimResult;
      }
    } catch {
      // Fall through to Photon.
    }
    try {
      const res = await this.fetchFn(
        `https://photon.komoot.io/reverse?lat=${lat}&lon=${lon}&limit=8&radius=0.15&lang=${encodeURIComponent(lang.slice(0, 2))}`,
        {
          headers: { Accept: 'application/json', 'User-Agent': 'YuzuOS-Locator/1.0' },
          signal: AbortSignal.timeout(7000),
        },
      );
      if (res.ok) {
        const json = (await res.json()) as { readonly features?: readonly PhotonFeature[] };
        const features = json.features ?? [];
        const picked = pickClosestHouseFeature(features, coord);
        const pickedHasHouse = Boolean(
          picked?.properties?.housenumber && picked.properties.street,
        );
        const formatted = formatPhotonAddress(picked?.properties);
        if (formatted && (pickedHasHouse || !nominatimResult)) return formatted;
      }
    } catch {
      // Network unavailable; caller retries next refresh.
    }
    return nominatimResult;
  }
}

export function resolveKnownPlace(
  coord: GeoCoord,
  geocoder: ReverseGeocoder,
  me: { readonly coord: GeoCoord; readonly labelPreset: string; readonly customLabel: string },
  meKnown: boolean,
  distanceKm: (a: GeoCoord, b: GeoCoord) => number,
): string | undefined {
  if (meKnown && me.labelPreset !== 'None' && distanceKm(me.coord, coord) <= 0.12) {
    const label = me.labelPreset === 'Custom' ? me.customLabel.trim() : me.labelPreset;
    if (label) return label;
  }
  return geocoder.peek(coord);
}

export async function fillMissingPlaces(
  geocoder: ReverseGeocoder,
  read: () => {
    readonly people: readonly { readonly coord?: GeoCoord; readonly place?: string }[];
    readonly devices: readonly { readonly coord?: GeoCoord; readonly place?: string }[];
    readonly items: readonly { readonly coord?: GeoCoord; readonly place?: string }[];
    readonly me: { readonly coord: GeoCoord; readonly streetAddress: string };
    readonly meKnown: boolean;
  },
  isStopped: () => boolean,
  apply: (key: string, place: string) => void,
): Promise<boolean> {
  const s = read();
  const todo = new Map<string, GeoCoord>();
  for (const one of [...s.people, ...s.devices, ...s.items]) {
    if (one.coord && !one.place) todo.set(geoCacheKey(one.coord), one.coord);
  }
  if (s.meKnown && !s.me.streetAddress) todo.set(geoCacheKey(s.me.coord), s.me.coord);
  let updated = false;
  for (const [key, coord] of todo) {
    if (isStopped()) return false;
    const place = await geocoder.resolve(coord);
    if (!place || isStopped()) continue;
    updated = true;
    apply(key, place);
  }
  return updated;
}
