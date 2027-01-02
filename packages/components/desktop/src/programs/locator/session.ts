/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { findRoutes, MapServiceError } from '@kgx/maps';
import type { StorePort } from '../../core/ports.js';
import { createValue, type Value } from '../../core/value.js';
import { compactCached, deduplicateDevices, newDevice, newItem, newPerson, readAdded } from './additions.js';
import { distanceKm, estimateDriveMins, zoomFor } from './geo.js';
import { fillMissingPlaces, geoCacheKey, resolveKnownPlace, ReverseGeocoder } from './map/geocode.js';
import { createEmptyMe, createMockMe } from './mock-provider.js';
import { NativeAppleLocatorProvider } from './native-apple.js';
import { createAdaptivePoller, type AdaptivePollController } from './polling.js';
import type { AppleAccount } from '../sync/index.js';
import { defaultProviders } from './providers.js';
import { playLocatorChime } from './sound.js';
import type {
  BeaconKeyConfig, DeviceForm, GeoCoord, ItemForm, LocationLabelPreset,
  LocatorDevice, LocatorEntity, LocatorItem, LocatorMeState, LocatorPerson,
  LocatorProvider, LocatorProviderKind, LocatorState, LocatorTab,
  LostModeConfig, MapStyle, RoutePreview,
} from './types.js';

export type { LocatorState };

interface PersistedLocator {
  readonly tab?: LocatorTab;
  readonly mapStyle?: MapStyle;
  readonly me?: Partial<LocatorMeState>;
  readonly added?: readonly LocatorEntity[];
  readonly cached?: readonly LocatorEntity[];
  readonly removed?: readonly string[];
  readonly names?: Readonly<Record<string, string>>;
  readonly geoCache?: Readonly<Record<string, string>>;
}

export class LocatorSession {
  private readonly store: Value<LocatorState>;
  private readonly providers: readonly LocatorProvider[];
  private readonly storage?: StorePort;
  private readonly routes: typeof findRoutes;
  private readonly geocoder: ReverseGeocoder;
  private disposed = false;
  private stopChime: (() => void) | null = null;
  private readonly added = new Set<string>();
  private readonly removed: Set<string>;
  private readonly names: Map<string, string>;
  private readonly cacheRemote: boolean;
  private apple = true;
  private readonly poller: AdaptivePollController;
  private soundTimers = new Map<string, ReturnType<typeof setTimeout>>();

  readonly state: () => LocatorState;
  readonly subscribe: (listener: () => void) => () => void;

  constructor(options?: {
    readonly providers?: readonly LocatorProvider[];
    readonly storage?: StorePort;
    readonly routes?: typeof findRoutes;
    /** The Apple Account of the system, whose devices are shown here too. */
    readonly apple?: AppleAccount;
  }) {
    this.routes = options?.routes ?? findRoutes;
    const hasCustomProviders = Boolean(options?.providers?.length);
    this.cacheRemote = hasCustomProviders;
    this.providers = hasCustomProviders ? (options?.providers ?? []) : defaultProviders(options?.apple);
    this.storage = options?.storage;

    const saved = this.loadPersisted();
    this.geocoder = new ReverseGeocoder(saved?.geoCache);
    const baseMe: LocatorMeState = hasCustomProviders ? createEmptyMe() : createMockMe();
    // Where this computer was the last time is not where it is now.
    const { coord } = baseMe;
    const initialMe: LocatorMeState = { ...baseMe, ...saved?.me, coord };
    const added = readAdded(saved?.added);
    const cached = readAdded(saved?.cached).filter((one) => !added.some((a) => a.id === one.id));
    const initial = [...added, ...cached];
    for (const one of added) this.added.add(one.id);
    this.removed = new Set(saved?.removed);
    this.names = new Map(Object.entries(saved?.names ?? {}));

    this.store = createValue<LocatorState>({
      tab: saved?.tab ?? 'devices',
      mapStyle: saved?.mapStyle ?? 'explore',
      map3d: false,
      selectedId: null,
      flyToken: 0,
      flyTarget: hasCustomProviders ? null : initialMe.coord,
      flyZoom: 14,
      refreshing: false,
      people: initial.filter((one) => one.kind === 'person'),
      devices: initial.filter((one) => one.kind === 'device'),
      items: initial.filter((one) => one.kind === 'item'),
      me: initialMe,
      meKnown: !hasCustomProviders,
      adds: [...new Set(this.providers.flatMap((one) => one.adds ?? []))],
      providers: this.providers.map((p) => ({
        id: p.id, name: p.name, installed: p.id === 'yuzu-findd', connected: p.id === 'yuzu-findd', detail: '',
      })),
      route: null,
      activeChimeId: null,
    });

    this.state = this.store.state;
    this.subscribe = this.store.subscribe;
    this.poller = createAdaptivePoller(() => void this.refresh());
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
    const all = this.allEntities();
    this.storage.save(
      JSON.stringify({
        tab: s.tab,
        mapStyle: s.mapStyle,
        me: s.me,
        added: all.filter((one) => this.added.has(one.id)),
        cached: this.cacheRemote ? compactCached(all, this.added) : [],
        removed: [...this.removed],
        names: Object.fromEntries(this.names),
        geoCache: this.geocoder.exportCache(),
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
    this.poller.recordRefresh();
    this.store.set((s) => ({ ...s, refreshing: true }));
    const results = await Promise.all(this.providers.map((p) => p.snapshot()));
    // A name given here stays, and what was taken off the list does not come back by itself.
    const away = new Set(
      results.filter(({ health }) => health.failed).map(({ health }) => health.id),
    );
    const allowed = (one: LocatorEntity): boolean => this.apple || one.provider !== 'apple-bridge';
    const merge = <T extends LocatorEntity>(
      prev: readonly T[],
      incoming: readonly T[],
    ): readonly T[] => {
      const seen = new Map(
        incoming
          .filter((one) => allowed(one) && !this.removed.has(one.id))
          .map((one) => [one.id, { ...one, name: this.names.get(one.id) ?? one.name }]),
      );
      // A source that did not answer this time has not lost what it told before.
      const kept = prev.filter(
        (one) =>
          !seen.has(one.id) && (this.added.has(one.id) || (away.has(one.provider) && allowed(one))),
      );
      return [...seen.values(), ...kept];
    };
    const mePatch = results.find((r) => r.me)?.me;
    this.store.set((s) => {
      const me: LocatorMeState = {
        ...mePatch,
        ...s.me,
        ...(mePatch?.coord ? { coord: mePatch.coord } : {}),
        ...(mePatch?.deviceName ? { deviceName: mePatch.deviceName } : {}),
      };
      const meKnown = s.meKnown || mePatch?.coord !== undefined;
      const withPlace = <T extends LocatorEntity>(list: readonly T[]): readonly T[] =>
        list.map((one) => {
          if (!one.coord || one.place) return one;
          const place = resolveKnownPlace(one.coord, this.geocoder, me, meKnown, distanceKm);
          return place ? { ...one, place } : one;
        });
      return {
        ...s,
        refreshing: false,
        people: withPlace(merge(s.people, results.flatMap((r) => r.people))),
        devices: withPlace(deduplicateDevices(merge(s.devices, results.flatMap((r) => r.devices)))),
        items: withPlace(merge(s.items, results.flatMap((r) => r.items))),
        me: !me.streetAddress && meKnown ? { ...me, streetAddress: this.geocoder.peek(me.coord) ?? me.streetAddress } : me,
        meKnown,
        ...(mePatch?.coord && !s.meKnown
          ? { flyTarget: mePatch.coord, flyZoom: zoomFor(mePatch.coord), flyToken: s.flyToken + 1 }
          : {}),
        providers: results.map(({ health }) =>
          health.id === 'apple-bridge' && !this.apple ? { ...health, off: true } : health,
        ),
      };
    });
    if (results.some((r) => r.devices.length > 0 || r.people.length > 0 || r.items.length > 0)) this.persist();
    void fillMissingPlaces(
      this.geocoder,
      () => this.state(),
      () => this.disposed,
      (key, place) => {
        const fill = <T extends LocatorEntity>(list: readonly T[]): readonly T[] =>
          list.map((one) => (one.coord && !one.place && geoCacheKey(one.coord) === key ? { ...one, place } : one));
        this.store.set((cur) => ({
          ...cur,
          people: fill(cur.people),
          devices: fill(cur.devices),
          items: fill(cur.items),
          me: cur.meKnown && !cur.me.streetAddress && geoCacheKey(cur.me.coord) === key
            ? { ...cur.me, streetAddress: place } : cur.me,
        }));
      },
    ).then((updated) => { if (updated && !this.disposed) this.persist(); });
  }

  /** Manual refresh debounced by the adaptive poller cooldown (15s). */
  async manualRefresh(): Promise<void> { if (this.poller.canManualRefresh()) await this.refresh(); }
  setWindowVisible(visible: boolean): void { this.poller.setVisible(visible); }
  nativeApple(): NativeAppleLocatorProvider | undefined {
    return this.providers.find((p): p is NativeAppleLocatorProvider => p instanceof NativeAppleLocatorProvider);
  }
  useApple(on: boolean): void { if (on !== this.apple) { this.apple = on; void this.refresh(); } }
  setTab(tab: LocatorTab): void {
    this.store.set((s) => ({
      ...s, tab,
      selectedId: s.tab === tab ? s.selectedId : null,
      route: s.tab === tab ? s.route : null,
    }));
    this.persist();
  }
  setMapStyle(mapStyle: MapStyle): void { this.store.set((s) => ({ ...s, mapStyle })); this.persist(); }
  toggleMap3d(): void { this.store.set((s) => ({ ...s, map3d: !s.map3d })); }

  select(id: string | null): void {
    const entity = id ? (this.allEntities().find((e) => e.id === id) ?? null) : null;
    this.store.set((s) => ({
      ...s,
      selectedId: id,
      route: s.route && s.route.targetId !== id ? null : s.route,
      ...(entity?.coord
        ? { flyTarget: entity.coord, flyZoom: zoomFor(entity.coord), flyToken: s.flyToken + 1 }
        : {}),
    }));
  }

  centerOnMe(): void {
    this.store.set((s) => ({
      ...s,
      flyTarget: s.me.coord,
      flyZoom: zoomFor(s.me.coord),
      flyToken: s.flyToken + 1,
    }));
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
    if (!entity?.coord || !this.state().meKnown) return null;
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
    void this.findWay(route);
    return route;
  }

  /** As the crow flies is known at once; the way over the streets has to be asked for. */
  private async findWay(route: RoutePreview): Promise<void> {
    const { from, to } = route;
    try {
      const [way] = await this.routes(
        [
          [from.lon, from.lat],
          [to.lon, to.lat],
        ],
        'drive',
      );
      if (!way) return;
      const found = {
        ...route,
        distanceKm: way.metres / 1000,
        etaMins: Math.max(1, Math.round(way.seconds / 60)),
        points: way.points,
      };
      this.store.set((s) => (s.route === route ? { ...s, route: found } : s));
    } catch (error) {
      // There is no road, or no network: the estimate stays.
      if (!(error instanceof MapServiceError || error instanceof TypeError)) throw error;
    }
  }

  clearRoute(): void { this.store.set((s) => ({ ...s, route: null })); }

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
    this.store.set((s) => ({ ...s, people: s.people.map((p) => (p.id === id ? { ...p, ...patch } : p)) }));
  }
  patchDevice(id: string, patch: Partial<LocatorDevice>): void {
    this.store.set((s) => ({ ...s, devices: s.devices.map((d) => (d.id === id ? { ...d, ...patch } : d)) }));
  }
  patchItem(id: string, patch: Partial<LocatorItem>): void {
    this.store.set((s) => ({ ...s, items: s.items.map((i) => (i.id === id ? { ...i, ...patch } : i)) }));
  }
  updateBeacon(id: string, beacon: BeaconKeyConfig): void { this.patchTrackable(id, { beacon }); }

  rename(id: string, name: string): void {
    const clean = name.trim();
    if (!clean) return;
    this.names.set(id, clean);
    this.patchDevice(id, { name: clean });
    this.patchItem(id, { name: clean });
    this.persist();
  }

  removeEntity(id: string): void {
    if (!this.added.delete(id)) this.removed.add(id);
    if (this.state().activeChimeId === id) this.stopActiveSound(id);
    this.store.set((s) => ({
      ...s,
      selectedId: s.selectedId === id ? null : s.selectedId,
      route: s.route?.targetId === id ? null : s.route,
      people: s.people.filter((p) => p.id !== id),
      devices: s.devices.filter((d) => d.id !== id),
      items: s.items.filter((i) => i.id !== id),
    }));
    this.persist();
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
    this.added.add(entity.id);
    this.store.set((s) => ({
      ...s,
      ...patch(s),
      selectedId: entity.id,
    }));
    this.persist();
  }

  addBeaconItem(name: string, form: ItemForm, publicKeyHex: string): LocatorItem {
    const item = newItem(name.trim(), form, publicKeyHex);
    this.insertAndFocus(item, (s) => ({ tab: 'items', items: [item, ...s.items] }));
    return item;
  }

  registerHausDevice(name: string, form: DeviceForm): LocatorDevice {
    const device = newDevice(name.trim(), form);
    this.insertAndFocus(device, (s) => ({ tab: 'devices', devices: [device, ...s.devices] }));
    return device;
  }

  shareWithFriend(name: string, handle: string): LocatorPerson {
    const person = newPerson(name.trim() || handle.trim(), handle);
    this.insertAndFocus(person, (s) => ({ tab: 'people', people: [person, ...s.people] }));
    return person;
  }

  async configureProvider(
    id: LocatorProviderKind,
    patch: Readonly<Record<string, unknown>>,
  ): Promise<void> {
    const health = await this.providers.find((p) => p.id === id)?.configure?.(patch);
    if (!health) return;
    this.store.set((s) => ({
      ...s,
      providers: s.providers.map((one) => (one.id === id ? health : one)),
    }));
  }

  dispose(): void {
    this.disposed = true;
    this.poller.dispose();
    this.stopActiveSound();
    for (const t of this.soundTimers.values()) clearTimeout(t);
    this.soundTimers.clear();
    for (const p of this.providers) p.dispose?.();
  }
}
