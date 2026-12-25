/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { StorePort } from '../../core/ports.js';
import { createValue, type Value } from '../../core/value.js';
import { createOpenMeteoClient } from './api.js';
import { buildFallbackSnapshot, DEFAULT_WEATHER_LOCATIONS } from './fallback.js';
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
  readonly unit: TempUnit;
  readonly mode: WeatherMode;
  readonly mapLayer: MapLayerKind;
  readonly atmosphere: AtmosphereOverride;
  readonly sidebarOpen: boolean;
  readonly loadingIds: readonly string[];
  readonly statusMessage: string | null;
}

interface PersistedWeather {
  readonly locations?: readonly WeatherLocation[];
  readonly selectedId?: string;
  readonly unit?: TempUnit;
}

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
    const unit = record.unit === 'c' || record.unit === 'f' ? record.unit : undefined;
    return {
      ...(locations && locations.length > 0 ? { locations } : {}),
      ...(selectedId ? { selectedId } : {}),
      ...(unit ? { unit } : {}),
    };
  } catch {
    return {};
  }
}

/** Reactive session holding saved cities, live Open-Meteo forecasts, and user view settings. */
export class WeatherSession {
  readonly state: Value<WeatherState>;
  private readonly store: StorePort | undefined;
  private readonly api: WeatherDataPort;
  private readonly inflight = new Map<string, AbortController>();

  constructor(options: { readonly store?: StorePort; readonly api?: WeatherDataPort } = {}) {
    this.store = options.store;
    this.api = options.api ?? createOpenMeteoClient();
    const persisted = readPersisted(this.store);
    const locations = persisted.locations ?? DEFAULT_WEATHER_LOCATIONS;
    const selectedId = locations.some((loc) => loc.id === persisted.selectedId)
      ? persisted.selectedId!
      : locations[0]!.id;
    const snapshots: Record<string, WeatherSnapshot> = {};
    for (const loc of locations) snapshots[loc.id] = buildFallbackSnapshot(loc);

    this.state = createValue<WeatherState>({
      locations,
      selectedId,
      snapshots,
      unit: persisted.unit ?? 'c',
      mode: 'temperature',
      mapLayer: 'radar',
      atmosphere: 'live',
      sidebarOpen: false,
      loadingIds: [],
      statusMessage: null,
    });
  }

  private save(): void {
    if (!this.store) return;
    const { locations, selectedId, unit } = this.state.state();
    this.store.save(JSON.stringify({ locations, selectedId, unit }));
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
    this.state.set((prev) => ({ ...prev, selectedId: id, statusMessage: null }));
    this.save();
    void this.refresh(id);
  }

  addLocation(location: WeatherLocation, select = true): void {
    const current = this.state.state();
    const exists = current.locations.some((loc) => loc.id === location.id);
    const nextLocations = exists ? current.locations : [location, ...current.locations];
    const nextSnapshots = current.snapshots[location.id]
      ? current.snapshots
      : { ...current.snapshots, [location.id]: buildFallbackSnapshot(location) };
    this.state.set((prev) => ({
      ...prev,
      locations: nextLocations,
      snapshots: nextSnapshots,
      selectedId: select ? location.id : prev.selectedId,
      statusMessage: null,
    }));
    this.save();
    void this.refresh(location.id, true);
  }

  removeLocation(id: string): void {
    const current = this.state.state();
    if (current.locations.length <= 1) return;
    const nextLocations = current.locations.filter((loc) => loc.id !== id);
    const nextSelected =
      current.selectedId === id ? (nextLocations[0]?.id ?? current.selectedId) : current.selectedId;
    this.state.set((prev) => ({
      ...prev,
      locations: nextLocations,
      selectedId: nextSelected,
    }));
    this.save();
  }

  setHome(id: string): void {
    this.state.set((prev) => ({
      ...prev,
      locations: prev.locations.map((loc) => ({ ...loc, isHome: loc.id === id })),
    }));
    this.save();
  }

  setUnit(unit: TempUnit): void {
    this.state.set((prev) => ({ ...prev, unit }));
    this.save();
  }

  setMode(mode: WeatherMode): void {
    this.state.set((prev) => ({
      ...prev,
      mode,
      mapLayer: mode === 'wind' ? 'wind' : 'radar',
    }));
  }

  setMapLayer(mapLayer: MapLayerKind): void {
    this.state.set((prev) => ({ ...prev, mapLayer }));
  }

  setAtmosphere(atmosphere: AtmosphereOverride): void {
    this.state.set((prev) => ({ ...prev, atmosphere }));
  }

  setSidebarOpen(open: boolean): void {
    this.state.set((prev) => ({ ...prev, sidebarOpen: open }));
  }

  search(query: string, signal?: AbortSignal): Promise<readonly WeatherLocation[]> {
    return this.api.searchLocations(query, signal);
  }

  async refresh(id?: string, force = false): Promise<void> {
    const targetId = id ?? this.state.state().selectedId;
    const location = this.state.state().locations.find((loc) => loc.id === targetId);
    if (!location) return;
    const existing = this.state.state().snapshots[targetId];
    if (!force && existing?.source === 'live' && Date.now() - existing.fetchedAt < 5 * 60_000) {
      return;
    }

    this.inflight.get(targetId)?.abort();
    const controller = new AbortController();
    this.inflight.set(targetId, controller);

    this.state.set((prev) => ({
      ...prev,
      loadingIds: prev.loadingIds.includes(targetId)
        ? prev.loadingIds
        : [...prev.loadingIds, targetId],
      statusMessage: null,
    }));

    try {
      const snapshot = await this.api.fetchForecast(location, controller.signal);
      if (controller.signal.aborted) return;
      this.state.set((prev) => ({
        ...prev,
        snapshots: { ...prev.snapshots, [targetId]: snapshot },
        loadingIds: prev.loadingIds.filter((item) => item !== targetId),
        statusMessage: null,
      }));
    } catch {
      if (controller.signal.aborted) return;
      this.state.set((prev) => ({
        ...prev,
        loadingIds: prev.loadingIds.filter((item) => item !== targetId),
        statusMessage: 'Offline telemetry · Showing modeled forecast',
      }));
    } finally {
      if (this.inflight.get(targetId) === controller) this.inflight.delete(targetId);
    }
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
    for (const controller of this.inflight.values()) controller.abort();
    this.inflight.clear();
  }
}

export function openWeather(store?: StorePort, api?: WeatherDataPort): WeatherSession {
  return new WeatherSession({ store, api });
}
