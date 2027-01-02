/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { StorePort } from '../../core/ports.js';
import { createValue, type Value } from '../../core/value.js';
import { createOpenMeteoClient } from './api.js';
import { browserLocation, currentPlace, resolveCityName, type WeatherLocator } from './live/location.js';
import { readKept } from './live/kept.js';
import { buildFallbackSnapshot, DEFAULT_WEATHER_LOCATIONS } from './fallback.js';
import { detectLocalCity } from '../clock/cities.js';
import type {
  AtmosphereOverride,
  MapLayerKind,
  TempUnit,
  WeatherDataPort,
  WeatherLocation,
  WeatherMode,
  WeatherSnapshot,
} from './types.js';

export interface WeatherState {
  readonly locations: readonly WeatherLocation[];
  readonly selectedId: string;
  readonly snapshots: Readonly<Record<string, WeatherSnapshot>>;
  /** Legacy preference for older readers. All views use the system temperature unit. */
  readonly unit?: TempUnit;
  readonly mode: WeatherMode;
  readonly mapLayer: MapLayerKind;
  readonly atmosphere: AtmosphereOverride;
  /** The day whose hours are shown. Null is today. */
  readonly day: string | null;
  readonly sidebarOpen: boolean;
  readonly loadingIds: readonly string[];
  /** Why the forecast is not a new one, and when it was brought. */
  readonly statusMessage: {
    readonly text: 'Offline · Forecast from {time}' | 'Offline · Showing an example';
    readonly at: number;
  } | null;
}

interface PersistedWeather {
  readonly locations?: readonly WeatherLocation[];
  readonly selectedId?: string;
  readonly unit?: TempUnit;
  readonly mode?: WeatherMode;
  readonly mapLayer?: MapLayerKind;
  readonly sidebarOpen?: boolean;
  readonly forecasts?: unknown;
}

const MODES: readonly WeatherMode[] = ['temperature', 'precipitation', 'wind'];
const LAYERS: readonly MapLayerKind[] = ['radar', 'wind', 'temperature'];
/** A forecast is made anew about that often. */
const FRESH = 10 * 60_000;
/** Without a network there is no sense in asking all the time. */
const AGAIN = 3 * 60_000;

function isLocation(value: unknown): value is WeatherLocation {
  if (typeof value !== 'object' || value === null) return false;
  const r = value as Readonly<Record<string, unknown>>;
  return (
    typeof r.id === 'string' &&
    typeof r.name === 'string' &&
    typeof r.latitude === 'number' &&
    typeof r.longitude === 'number'
  );
}

function readPersisted(store: StorePort | undefined): PersistedWeather {
  if (!store) return {};
  try {
    const raw = store.load();
    if (!raw) return {};
    const parsed: unknown = JSON.parse(raw);
    if (typeof parsed !== 'object' || parsed === null) return {};
    const record = parsed as Readonly<Record<string, unknown>>;
    const locations = Array.isArray(record.locations)
      ? record.locations.filter(isLocation)
      : undefined;
    const selectedId = typeof record.selectedId === 'string' ? record.selectedId : undefined;
    // Older files hold `unit` also where nobody chose one, so the choice has a name of its own.
    const unit = record.ownUnit === 'c' || record.ownUnit === 'f' ? record.ownUnit : undefined;
    return {
      ...(locations && locations.length > 0 ? { locations } : {}),
      ...(selectedId ? { selectedId } : {}),
      ...(unit ? { unit } : {}),
      mode: MODES.find((mode) => mode === record.mode),
      mapLayer: LAYERS.find((layer) => layer === record.mapLayer),
      sidebarOpen: record.sidebarOpen === true,
      forecasts: record.forecasts,
    };
  } catch {
    return {};
  }
}

function detectLocalWeatherLocation(): WeatherLocation {
  const local = detectLocalCity();
  return {
    id: `local-${local.id}`,
    name: local.name,
    region: local.country,
    country: local.country,
    countryCode: local.code.slice(0, 2),
    latitude: local.latitude,
    longitude: local.longitude,
    elevation: 0,
    timezone: local.timezone,
    isHome: true,
  };
}

/** Reactive session holding saved cities, live Open-Meteo forecasts, and user view settings. */
export class WeatherSession {
  readonly state: Value<WeatherState>;
  private readonly store: StorePort | undefined;
  private readonly api: WeatherDataPort;
  private readonly inflight = new Map<string, AbortController>();
  private readonly locator: WeatherLocator;
  private generation = 0;
  private readonly failed = new Map<string, number>();

  constructor(
    options: {
      readonly store?: StorePort;
      readonly api?: WeatherDataPort;
      /** Seed the 6-city demo list when empty (true for browser demo; false on real OS). */
      readonly readOnly?: boolean;
      readonly locate?: WeatherLocator;
      readonly seedDemoLocations?: boolean;
    } = {},
  ) {
    this.locator = options.locate ?? browserLocation;
    this.store = options.readOnly ? undefined : options.store;
    this.api = options.api ?? createOpenMeteoClient();
    const persisted = readPersisted(options.store);
    const seedDemo = options.seedDemoLocations !== false;
    const locations =
      persisted.locations ??
      (seedDemo ? DEFAULT_WEATHER_LOCATIONS : [detectLocalWeatherLocation()]);
    const selectedId = locations.some((loc) => loc.id === 'current')
      ? 'current'
      : locations.some((loc) => loc.id === persisted.selectedId)
        ? (persisted.selectedId ?? locations[0]?.id ?? 'local')
        : (locations[0]?.id ?? 'local');
    const kept = readKept(persisted.forecasts, Date.now());
    const snapshots: Record<string, WeatherSnapshot> = {};
    for (const loc of locations) snapshots[loc.id] = kept[loc.id] ?? buildFallbackSnapshot(loc);

    this.state = createValue<WeatherState>({
      locations,
      selectedId,
      snapshots,
      unit: persisted.unit,
      mode: persisted.mode ?? 'temperature',
      mapLayer: persisted.mapLayer ?? 'radar',
      atmosphere: 'live',
      day: null,
      sidebarOpen: persisted.sidebarOpen ?? false,
      loadingIds: [],
      statusMessage: null,
    });
  }

  private save(): void {
    if (!this.store) return;
    const { locations, selectedId, unit, mode, mapLayer, sidebarOpen, snapshots } =
      this.state.state();
    const forecasts = locations
      .map(({ id }) => snapshots[id])
      .filter((snapshot) => snapshot?.source === 'live');
    this.store.save(
      JSON.stringify({
        locations,
        selectedId,
        ownUnit: unit,
        mode,
        mapLayer,
        sidebarOpen,
        forecasts,
      }),
    );
  }

  activeLocation(): WeatherLocation {
    const { locations, selectedId } = this.state.state();
    return locations.find((loc) => loc.id === selectedId) ?? locations[0]!;
  }

  activeSnapshot(): WeatherSnapshot {
    const loc = this.activeLocation();
    return this.state.state().snapshots[loc.id] ?? buildFallbackSnapshot(loc);
  }

  selectLocation(id: string): void {
    const { locations } = this.state.state();
    if (!locations.some((loc) => loc.id === id)) return;
    this.state.set((prev) => ({ ...prev, selectedId: id, day: null, statusMessage: null }));
    this.save();
    void this.refresh(id);
  }

  addLocation(location: WeatherLocation, select = true): void {
    const current = this.state.state();
    const exists = current.locations.some((loc) => loc.id === location.id);
    const here = current.locations.find((loc) => loc.id === 'current');
    const nextLocations = exists
      ? current.locations
      : here
        ? [here, location, ...current.locations.filter((loc) => loc !== here)]
        : [location, ...current.locations];
    const nextSnapshots = current.snapshots[location.id]
      ? current.snapshots
      : { ...current.snapshots, [location.id]: buildFallbackSnapshot(location) };
    this.state.set((prev) => ({
      ...prev,
      locations: nextLocations,
      snapshots: nextSnapshots,
      selectedId: select ? location.id : prev.selectedId,
      day: select ? null : prev.day,
      statusMessage: null,
    }));
    this.save();
    void this.refresh(location.id, true);
  }

  async locate(interactive: boolean): Promise<boolean> {
    const generation = ++this.generation;
    const before = this.state.state().selectedId;
    let coords;
    try {
      coords = await this.locator(interactive);
    } catch {
      return false;
    }
    if (!coords) return false;
    const existingCurrent = this.state.state().locations.find((loc) => loc.id === 'current');
    const sameSpot =
      existingCurrent &&
      existingCurrent.name !== 'Current Location' &&
      Math.abs(existingCurrent.latitude - Number(coords.lat.toFixed(2))) < 0.02 &&
      Math.abs(existingCurrent.longitude - Number(coords.lon.toFixed(2))) < 0.02;
    const resolved = sameSpot
      ? {
          name: existingCurrent.name,
          region: existingCurrent.region,
          country: existingCurrent.country,
          countryCode: existingCurrent.countryCode,
        }
      : await resolveCityName(coords.lat, coords.lon);
    const place = currentPlace(coords.lat, coords.lon, resolved);
    if (generation !== this.generation || !place) return false;
    const state = this.state.state();
    const select = interactive || state.selectedId === before;
    const old = state.snapshots[place.id];
    const moved =
      old?.location.latitude !== place.latitude || old.location.longitude !== place.longitude;
    const renamed = old !== undefined && old.location.name !== place.name;
    this.state.set((prev) => ({
      ...prev,
      locations: [
        place,
        ...prev.locations.filter(
          (loc) =>
            loc.id !== place.id && !loc.id.startsWith('geo-') && !loc.id.startsWith('local-'),
        ),
      ],
      selectedId: select ? place.id : prev.selectedId,
      snapshots: moved
        ? { ...prev.snapshots, [place.id]: buildFallbackSnapshot(place) }
        : renamed && prev.snapshots[place.id]
          ? { ...prev.snapshots, [place.id]: { ...prev.snapshots[place.id]!, location: place } }
          : prev.snapshots,
      day: select ? null : prev.day,
    }));
    this.save();
    await this.refresh(place.id, moved);
    return true;
  }

  removeLocation(id: string): void {
    if (id === 'current') return;
    const current = this.state.state();
    if (current.locations.length <= 1) return;
    const nextLocations = current.locations.filter((loc) => loc.id !== id);
    const nextSelected =
      current.selectedId === id ? (nextLocations[0]?.id ?? current.selectedId) : current.selectedId;
    this.inflight.get(id)?.abort();
    this.state.set((prev) => {
      const { [id]: _, ...snapshots } = prev.snapshots;
      return { ...prev, snapshots, locations: nextLocations, selectedId: nextSelected, day: null };
    });
    this.save();
  }

  setHome(id: string): void {
    this.state.set((prev) => ({
      ...prev,
      locations: prev.locations.map((loc) => ({ ...loc, isHome: loc.id === id })),
    }));
    this.save();
  }

  setUnit(unit: TempUnit | undefined): void {
    this.state.set((prev) => ({ ...prev, unit }));
    this.save();
  }

  setMode(mode: WeatherMode): void {
    this.state.set((prev) => ({
      ...prev,
      mode,
      mapLayer: mode === 'wind' ? 'wind' : 'radar',
    }));
    this.save();
  }

  setMapLayer(mapLayer: MapLayerKind): void {
    this.state.set((prev) => ({ ...prev, mapLayer }));
    this.save();
  }

  setAtmosphere(atmosphere: AtmosphereOverride): void {
    this.state.set((prev) => ({ ...prev, atmosphere }));
  }

  setSidebarOpen(open: boolean): void {
    this.state.set((prev) => ({ ...prev, sidebarOpen: open }));
    this.save();
  }

  setDay(day: string | null): void {
    this.state.set((prev) => ({ ...prev, day }));
  }

  search(query: string, signal?: AbortSignal): Promise<readonly WeatherLocation[]> {
    return this.api.searchLocations(query, signal);
  }

  async refresh(id?: string, force = false): Promise<void> {
    const targetId = id ?? this.state.state().selectedId;
    const location = this.state.state().locations.find((loc) => loc.id === targetId);
    if (!location) return;
    const existing = this.state.state().snapshots[targetId];
    const now = Date.now();
    const around = targetId === this.state.state().selectedId;
    // A place that is only in the list has no map yet. Without one it is asked for once more.
    const isFresh =
      existing?.source === 'live' &&
      now - existing.fetchedAt < FRESH &&
      !(around && existing.mapped === false);
    if (
      !force &&
      (this.inflight.has(targetId) || isFresh || now - (this.failed.get(targetId) ?? 0) < AGAIN)
    )
      return;

    this.inflight.get(targetId)?.abort();
    const controller = new AbortController();
    this.inflight.set(targetId, controller);

    this.state.set((prev) => ({
      ...prev,
      loadingIds: prev.loadingIds.includes(targetId)
        ? prev.loadingIds
        : [...prev.loadingIds, targetId],
    }));

    try {
      const snapshot = await this.api.fetchForecast(location, controller.signal, around);
      if (controller.signal.aborted) return;
      this.state.set((prev) => ({
        ...prev,
        snapshots: { ...prev.snapshots, [targetId]: snapshot },
        loadingIds: prev.loadingIds.filter((item) => item !== targetId),
        statusMessage: null,
      }));
      this.failed.delete(targetId);
      this.save();
    } catch {
      if (controller.signal.aborted) return;
      this.failed.set(targetId, Date.now());
      this.state.set((prev) => ({
        ...prev,
        loadingIds: prev.loadingIds.filter((item) => item !== targetId),
        statusMessage:
          prev.selectedId !== targetId
            ? prev.statusMessage
            : existing?.source === 'live'
              ? { text: 'Offline · Forecast from {time}', at: existing.fetchedAt }
              : { text: 'Offline · Showing an example', at: Date.now() },
      }));
    } finally {
      if (this.inflight.get(targetId) === controller) this.inflight.delete(targetId);
    }
  }

  /** Called every minute while the program is looked at. Asks for what has grown old. */
  keepFresh(): void {
    if (this.state.state().sidebarOpen) this.hydrateAll();
    else void this.refresh();
  }

  /** Refreshes the active city and gently hydrates sidebar previews without spamming the network. */
  hydrateAll(): void {
    const { locations, selectedId } = this.state.state();
    void this.refresh(selectedId);
    for (const loc of locations.slice(0, 6)) {
      if (loc.id !== selectedId) void this.refresh(loc.id);
    }
  }

  dispose(): void {
    this.generation++;
    for (const controller of this.inflight.values()) controller.abort();
    this.inflight.clear();
  }
}

export function openWeather(
  store?: StorePort,
  api?: WeatherDataPort,
  options?: {
    readonly readOnly?: boolean;
    readonly locate?: WeatherLocator;
    readonly seedDemoLocations?: boolean;
  },
): WeatherSession {
  return new WeatherSession({ store, api, ...options });
}
