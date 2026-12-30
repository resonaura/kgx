/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { StorePort } from '../../core/ports.js';
import { createValue, type Value } from '../../core/value.js';
import { distanceKm, estimateDriveMins } from './geo.js';
import { createEmptyMe, createMockMe, MockLocatorProvider } from './mock-provider.js';
import { AppleBridgeProvider, GoogleBridgeProvider } from './providers.js';
import { playLocatorChime } from './sound.js';
import type {
  BeaconKeyConfig,
  DeviceForm,
  GeoCoord,
  ItemForm,
  LocationLabelPreset,
  LocatorDevice,
  LocatorEntity,
  LocatorItem,
  LocatorMeState,
  LocatorPerson,
  LocatorProvider,
  LocatorProviderKind,
  LocatorState,
  LocatorTab,
  LostModeConfig,
  MapStyle,
  RoutePreview,
} from './types.js';

export type { LocatorState };

interface PersistedLocator {
  readonly tab?: LocatorTab;
  readonly mapStyle?: MapStyle;
  readonly me?: Partial<LocatorMeState>;
  readonly experimentalEmulation?: boolean;
}

const defaultProviders = (): readonly LocatorProvider[] => [
  new MockLocatorProvider(),
  new AppleBridgeProvider(),
  new GoogleBridgeProvider(),
];

export class LocatorSession {
  private readonly store: Value<LocatorState>;
  private readonly providers: readonly LocatorProvider[];
  private readonly storage?: StorePort;
  private stopChime: (() => void) | null = null;
  private soundTimers = new Map<string, ReturnType<typeof setTimeout>>();

  readonly state: () => LocatorState;
  readonly subscribe: (listener: () => void) => () => void;

  constructor(options?: {
    readonly providers?: readonly LocatorProvider[];
    readonly storage?: StorePort;
  }) {
    const hasCustomProviders = Boolean(options?.providers?.length);
    this.providers = hasCustomProviders ? (options?.providers ?? []) : defaultProviders();
    this.storage = options?.storage;

    const saved = this.loadPersisted();
    const baseMe: LocatorMeState = hasCustomProviders ? createEmptyMe() : createMockMe();
    const initialMe: LocatorMeState = { ...baseMe, ...saved?.me };

    this.store = createValue<LocatorState>({
      tab: saved?.tab ?? 'devices',
      mapStyle: saved?.mapStyle ?? 'explore',
      map3d: false,
      selectedId: null,
      flyToken: 0,
      flyTarget: initialMe.coord,
      flyZoom: 12,
      refreshing: false,
      people: [],
      devices: [],
      items: [],
      me: initialMe,
      providers: this.providers.map((p) => ({
        id: p.id,
        name: p.name,
        installed: p.id === 'yuzu-findd',
        connected: p.id === 'yuzu-findd',
        detail: '',
        experimentalEmulation:
          p.id === 'apple-bridge' ? saved?.experimentalEmulation === true : undefined,
      })),
      route: null,
      activeChimeId: null,
    });

    this.state = this.store.state;
    this.subscribe = this.store.subscribe;
    void this.refresh();
  }

  private loadPersisted(): PersistedLocator | null {
    const raw = this.storage?.load();
    if (!raw) return null;
    try {
      const parsed = JSON.parse(raw) as { readonly locator?: PersistedLocator };
      return parsed.locator ?? (parsed as PersistedLocator);
    } catch {
      return null;
    }
  }

  private persist(): void {
    if (!this.storage) return;
    const s = this.state();
    this.storage.save(
      JSON.stringify({
        tab: s.tab,
        mapStyle: s.mapStyle,
        me: s.me,
        experimentalEmulation:
          s.providers.find((p) => p.id === 'apple-bridge')?.experimentalEmulation === true,
      } satisfies PersistedLocator),
    );
  }

  allEntities(): readonly LocatorEntity[] {
    const s = this.state();
    return [...s.people, ...s.devices, ...s.items];
  }

  selectedEntity(): LocatorEntity | null {
    const id = this.state().selectedId;
    return id ? (this.allEntities().find((e) => e.id === id) ?? null) : null;
  }

  async refresh(): Promise<void> {
    this.store.set((s) => ({ ...s, refreshing: true }));
    const results = await Promise.all(this.providers.map((p) => p.snapshot()));
    const merge = <T extends { readonly id: string }>(
      prev: readonly T[],
      incoming: readonly T[],
    ): readonly T[] => {
      const seen = new Map(incoming.map((x) => [x.id, x]));
      return [...seen.values(), ...prev.filter((x) => !seen.has(x.id))];
    };
    const mePatch = results.find((r) => r.me)?.me;
    const healths = results.map((r) => r.health);
    this.store.set((s) => ({
      ...s,
      refreshing: false,
      people: merge(
        s.people,
        results.flatMap((r) => r.people),
      ),
      devices: merge(
        s.devices,
        results.flatMap((r) => r.devices),
      ),
      items: merge(
        s.items,
        results.flatMap((r) => r.items),
      ),
      me: mePatch ? { ...mePatch, ...s.me } : s.me,
      providers: healths.map((h) => {
        const prev = s.providers.find((p) => p.id === h.id);
        return prev?.experimentalEmulation !== undefined && h.experimentalEmulation === undefined
          ? { ...h, experimentalEmulation: prev.experimentalEmulation }
          : h;
      }),
    }));
  }

  setTab(tab: LocatorTab): void {
    this.store.set((s) => ({
      ...s,
      tab,
      selectedId: s.tab === tab ? s.selectedId : null,
      route: s.tab === tab ? s.route : null,
    }));
    this.persist();
  }

  setMapStyle(mapStyle: MapStyle): void {
    this.store.set((s) => ({ ...s, mapStyle }));
    this.persist();
  }

  toggleMap3d(): void {
    this.store.set((s) => ({ ...s, map3d: !s.map3d }));
  }

  select(id: string | null, zoom = 13): void {
    const entity = id ? (this.allEntities().find((e) => e.id === id) ?? null) : null;
    this.store.set((s) => ({
      ...s,
      selectedId: id,
      route: s.route && s.route.targetId !== id ? null : s.route,
      ...(entity?.coord
        ? { flyTarget: entity.coord, flyZoom: zoom, flyToken: s.flyToken + 1 }
        : {}),
    }));
  }

  centerOnMe(): void {
    this.store.set((s) => ({ ...s, flyTarget: s.me.coord, flyZoom: 13, flyToken: s.flyToken + 1 }));
  }

  async playSound(entityId: string): Promise<void> {
    const entity = this.allEntities().find((e) => e.id === entityId);
    if (!entity || entity.kind === 'person') return;
    if (this.state().activeChimeId === entityId) {
      this.stopActiveSound(entityId);
      return;
    }
    this.stopActiveSound();
    this.patchTrackable(entityId, { sound: 'connecting' });
    const provider = this.providers.find((p) => p.id === entity.provider) ?? this.providers[0];
    if (!provider) return;
    const result = await provider.playSound(entityId);

    const prev = this.soundTimers.get(entityId);
    if (prev) clearTimeout(prev);
    const timer = setTimeout(() => {
      this.soundTimers.delete(entityId);
      if (result === 'pending') {
        this.patchTrackable(entityId, { sound: 'pending' });
        return;
      }
      this.patchTrackable(entityId, { sound: 'playing' });
      this.store.set((s) => ({ ...s, activeChimeId: entityId }));
      this.stopChime = playLocatorChime(() => {
        this.stopChime = null;
        this.patchTrackable(entityId, { sound: 'idle' });
        this.store.set((s) => ({
          ...s,
          activeChimeId: s.activeChimeId === entityId ? null : s.activeChimeId,
        }));
      });
    }, 360);
    this.soundTimers.set(entityId, timer);
  }

  stopActiveSound(entityId?: string): void {
    const id = entityId ?? this.state().activeChimeId;
    if (this.stopChime) {
      const fn = this.stopChime;
      this.stopChime = null;
      fn();
    }
    if (id) {
      const t = this.soundTimers.get(id);
      if (t) {
        clearTimeout(t);
        this.soundTimers.delete(id);
      }
      this.patchTrackable(id, { sound: 'idle' });
      const entity = this.allEntities().find((e) => e.id === id);
      void this.providers.find((p) => p.id === entity?.provider)?.stopSound?.(id);
    }
    this.store.set((s) => ({ ...s, activeChimeId: null }));
  }

  private patchTrackable(
    id: string,
    patch: Partial<Pick<LocatorDevice, 'sound' | 'lost' | 'beacon'>>,
  ): void {
    this.store.set((s) => ({
      ...s,
      devices: s.devices.map((d) => (d.id === id ? { ...d, ...patch } : d)),
      items: s.items.map((i) => (i.id === id ? { ...i, ...patch } : i)),
    }));
  }

  showDirections(entityId: string): RoutePreview | null {
    const entity = this.allEntities().find((e) => e.id === entityId);
    if (!entity?.coord) return null;
    const from = this.state().me.coord;
    const km = distanceKm(from, entity.coord);
    const route: RoutePreview = {
      targetId: entity.id,
      targetName: entity.name,
      from,
      to: entity.coord,
      distanceKm: km,
      etaMins: estimateDriveMins(km),
    };
    const mid: GeoCoord = {
      lat: (from.lat + entity.coord.lat) / 2,
      lon: (from.lon + entity.coord.lon) / 2,
    };
    const zoom = km > 60 ? 9 : km > 12 ? 11 : km > 3 ? 12 : 14;
    this.store.set((s) => ({
      ...s,
      route,
      flyTarget: mid,
      flyZoom: zoom,
      flyToken: s.flyToken + 1,
    }));
    return route;
  }

  clearRoute(): void {
    this.store.set((s) => ({ ...s, route: null }));
  }

  async setLostMode(entityId: string, config: LostModeConfig): Promise<void> {
    const entity = this.allEntities().find((e) => e.id === entityId);
    if (!entity || entity.kind === 'person') return;
    await this.providers.find((p) => p.id === entity.provider)?.setLostMode?.(entityId, config);
    this.patchTrackable(entityId, { lost: config });
  }

  async eraseDevice(entityId: string, confirmToken: string): Promise<void> {
    if (confirmToken !== 'ERASE') throw new Error('ERASE confirmation required');
    const dev = this.state().devices.find((d) => d.id === entityId);
    if (!dev || !dev.canErase) return;
    await this.providers.find((p) => p.id === dev.provider)?.eraseDevice?.(entityId, confirmToken);
    this.patchDevice(entityId, { erased: true, online: false, sound: 'idle' });
  }

  patchPerson(id: string, patch: Partial<LocatorPerson>): void {
    this.store.set((s) => ({
      ...s,
      people: s.people.map((p) => (p.id === id ? { ...p, ...patch } : p)),
    }));
  }

  patchDevice(id: string, patch: Partial<LocatorDevice>): void {
    this.store.set((s) => ({
      ...s,
      devices: s.devices.map((d) => (d.id === id ? { ...d, ...patch } : d)),
    }));
  }

  patchItem(id: string, patch: Partial<LocatorItem>): void {
    this.store.set((s) => ({
      ...s,
      items: s.items.map((i) => (i.id === id ? { ...i, ...patch } : i)),
    }));
  }

  updateBeacon(id: string, beacon: BeaconKeyConfig): void {
    this.patchTrackable(id, { beacon });
  }

  removeEntity(id: string): void {
    if (this.state().activeChimeId === id) this.stopActiveSound(id);
    this.store.set((s) => ({
      ...s,
      selectedId: s.selectedId === id ? null : s.selectedId,
      route: s.route?.targetId === id ? null : s.route,
      people: s.people.filter((p) => p.id !== id),
      devices: s.devices.filter((d) => d.id !== id),
      items: s.items.filter((i) => i.id !== id),
    }));
  }

  updateMe(patch: Partial<LocatorMeState>): void {
    this.store.set((s) => ({ ...s, me: { ...s.me, ...patch } }));
    this.persist();
  }

  setLocationLabel(preset: LocationLabelPreset, customLabel = ''): void {
    this.updateMe({ labelPreset: preset, customLabel });
  }

  private insertAndFocus(
    entity: LocatorEntity,
    patch: (s: LocatorState) => Partial<LocatorState>,
  ): void {
    this.store.set((s) => ({
      ...s,
      ...patch(s),
      selectedId: entity.id,
      flyTarget: entity.coord ?? s.flyTarget,
      flyToken: s.flyToken + 1,
    }));
  }

  private nearPlace(): string {
    return this.state().me.labelPreset === 'None' ? 'Nearby' : this.state().me.labelPreset;
  }

  addBeaconItem(name: string, form: ItemForm, publicKeyHex: string): LocatorItem {
    const me = this.state().me.coord;
    const item: LocatorItem = {
      kind: 'item',
      id: `item-${crypto.randomUUID().slice(0, 8)}`,
      provider: 'yuzu-findd',
      group: 'mine',
      name: name.trim() || 'BLE Beacon',
      form,
      online: true,
      battery: { level: 100, charging: false, source: 'ble' },
      coord: { lat: me.lat + 0.0005, lon: me.lon - 0.0004, accuracyM: 12 },
      place: this.nearPlace(),
      updatedAt: Date.now(),
      sound: 'idle',
      lost: { active: false },
      notifyFound: false,
      notifyLeftBehind: true,
      beacon: {
        enabled: true,
        publicKeyHex: publicKeyHex.trim() || '04f8a1c3...openhaystack',
        offlineFallback: true,
        format: 'openhaystack',
      },
    };
    this.insertAndFocus(item, (s) => ({ tab: 'items', items: [item, ...s.items] }));
    return item;
  }

  registerHausDevice(name: string, form: DeviceForm): LocatorDevice {
    const me = this.state().me.coord;
    const device: LocatorDevice = {
      kind: 'device',
      id: `dev-${crypto.randomUUID().slice(0, 8)}`,
      provider: 'yuzu-findd',
      group: 'mine',
      name: name.trim() || 'Linux Workstation',
      model: 'YuzuOS / Haus · yuzu-findd',
      form,
      online: true,
      battery: { level: 96, charging: true, source: 'system' },
      coord: { lat: me.lat - 0.0004, lon: me.lon + 0.0005, accuracyM: 18 },
      place: this.nearPlace(),
      updatedAt: Date.now(),
      sound: 'idle',
      lost: { active: false },
      notifyFound: false,
      notifyLeftBehind: false,
      canErase: true,
      canLock: true,
      beacon: { enabled: true, offlineFallback: true, format: 'openhaystack' },
    };
    this.insertAndFocus(device, (s) => ({ tab: 'devices', devices: [device, ...s.devices] }));
    return device;
  }

  shareWithFriend(name: string, handle: string): LocatorPerson {
    const clean = name.trim() || handle.trim() || 'Friend';
    const initials = clean
      .split(/\s+/)
      .slice(0, 2)
      .map((w) => w[0]?.toUpperCase() ?? '')
      .join('');
    const me = this.state().me.coord;
    const person: LocatorPerson = {
      kind: 'person',
      id: `person-${crypto.randomUUID().slice(0, 8)}`,
      provider: 'yuzu-findd',
      name: clean,
      initials: initials || 'FR',
      avatarTone: 'accent',
      handle: handle.trim() || 'friend@yuzu.local',
      favorite: false,
      coord: { lat: me.lat + 0.006, lon: me.lon - 0.008, accuracyM: 40 },
      place: 'Nearby',
      updatedAt: Date.now(),
      sharingWithMe: true,
      sharingMyLocation: true,
      notifyArrive: false,
      notifyLeave: false,
    };
    this.insertAndFocus(person, (s) => ({ tab: 'people', people: [person, ...s.people] }));
    return person;
  }

  async configureProvider(
    id: LocatorProviderKind,
    patch: Readonly<Record<string, unknown>>,
  ): Promise<void> {
    const updated = await this.providers.find((p) => p.id === id)?.configure?.(patch);
    const flag = (key: string) => (typeof patch[key] === 'boolean' ? patch[key] : undefined);
    const exp = flag('experimentalEmulation');
    const beacon = flag('offlineBeacon');
    const conn = flag('connected');
    this.store.set((s) => ({
      ...s,
      providers: s.providers.map((h) =>
        h.id !== id
          ? h
          : {
              ...(updated ?? h),
              ...(exp !== undefined ? { experimentalEmulation: exp } : {}),
              ...(beacon !== undefined ? { offlineBeaconReady: beacon } : {}),
              ...(conn !== undefined ? { connected: conn } : {}),
            },
      ),
    }));
    this.persist();
  }

  dispose(): void {
    this.stopActiveSound();
    for (const t of this.soundTimers.values()) clearTimeout(t);
    this.soundTimers.clear();
    for (const p of this.providers) p.dispose?.();
  }
}
