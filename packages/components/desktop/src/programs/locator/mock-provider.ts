/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type {
  LocatorDevice,
  LocatorItem,
  LocatorMeState,
  LocatorPerson,
  LocatorProvider,
  LostModeConfig,
  ProviderHealth,
  ProviderSnapshot,
} from './types.js';

const MIN = 60_000;
const DAY = 86_400_000;

/** Reference home coordinates (Greater Vancouver / Coquitlam area). */
export const MOCK_HOME_COORD = { lat: 49.2606, lon: -122.8919, accuracyM: 28 } as const;

export function createEmptyMe(): LocatorMeState {
  return {
    coord: { lat: 0, lon: 0, accuracyM: 0 },
    streetAddress: '',
    deviceName: 'This Computer',
    shareMyLocation: false,
    labelPreset: 'None',
    customLabel: '',
    allowFriendRequests: false,
    notifyFriendArrival: false,
    notifySeparationAlerts: false,
    notifyOfflineRelay: false,
  };
}

export function createMockMe(): LocatorMeState {
  return {
    coord: { ...MOCK_HOME_COORD },
    streetAddress: '410 Clarke Rd, Coquitlam, BC',
    deviceName: 'YuzuOS Workstation',
    shareMyLocation: true,
    labelPreset: 'Home',
    customLabel: '',
    allowFriendRequests: true,
    notifyFriendArrival: true,
    notifySeparationAlerts: true,
    notifyOfflineRelay: true,
  };
}

export function createMockPeople(now = Date.now()): LocatorPerson[] {
  return [
    {
      kind: 'person',
      id: 'person-maya',
      provider: 'yuzu-findd',
      name: 'Maya Chen',
      initials: 'MC',
      avatarTone: 'info',
      handle: 'maya@yuzu.local',
      favorite: true,
      coord: { lat: 49.2488, lon: -122.9505, accuracyM: 35 },
      place: 'Burnaby, BC',
      updatedAt: now - 20_000,
      sharingWithMe: true,
      sharingMyLocation: true,
      notifyArrive: true,
      notifyLeave: false,
    },
    {
      kind: 'person',
      id: 'person-liam',
      provider: 'apple-bridge',
      name: 'Liam Patel',
      initials: 'LP',
      avatarTone: 'success',
      handle: 'liam@example.org',
      favorite: false,
      coord: { lat: 49.2827, lon: -122.7932, accuracyM: 42 },
      place: 'Port Coquitlam, BC',
      updatedAt: now - 45_000,
      sharingWithMe: true,
      sharingMyLocation: true,
      notifyArrive: false,
      notifyLeave: false,
    },
    {
      kind: 'person',
      id: 'person-sofia',
      provider: 'google-bridge',
      name: 'Sofia Novak',
      initials: 'SN',
      avatarTone: 'warning',
      handle: 'sofia@example.org',
      favorite: true,
      coord: { lat: 50.1163, lon: -122.9574, accuracyM: 65 },
      place: 'Whistler, BC',
      updatedAt: now - 30_000,
      sharingWithMe: true,
      sharingMyLocation: false,
      notifyArrive: false,
      notifyLeave: false,
    },
    {
      kind: 'person',
      id: 'person-noah',
      provider: 'yuzu-findd',
      name: 'Noah Kim',
      initials: 'NK',
      avatarTone: 'accent',
      handle: 'noah@yuzu.local',
      favorite: false,
      coord: { lat: 49.2611, lon: -122.8912, accuracyM: 22 },
      place: undefined,
      updatedAt: now - 15_000,
      sharingWithMe: true,
      sharingMyLocation: true,
      notifyArrive: false,
      notifyLeave: false,
    },
  ];
}

export function createMockDevices(now = Date.now()): LocatorDevice[] {
  return [
    {
      kind: 'device',
      id: 'dev-yuzu-desktop',
      provider: 'yuzu-findd',
      group: 'mine',
      name: 'YuzuOS Workstation',
      model: 'Linux x86_64 · yuzu-findd',
      form: 'desktop',
      online: true,
      battery: { level: 100, charging: true, source: 'system' },
      coord: { lat: 49.2606, lon: -122.8919, accuracyM: 24 },
      place: 'Home',
      updatedAt: now - 10_000,
      sound: 'idle',
      lost: { active: false },
      notifyFound: false,
      notifyLeftBehind: false,
      canErase: true,
      canLock: true,
      beacon: {
        enabled: true,
        publicKeyHex: '04a9f27c8d11e04b...91ef',
        offlineFallback: true,
        format: 'openhaystack',
      },
    },
    {
      kind: 'device',
      id: 'dev-laptop',
      provider: 'apple-bridge',
      group: 'mine',
      name: 'StudioBook Pro 16',
      model: 'Laptop · Portable',
      form: 'laptop',
      online: true,
      battery: { level: 84, charging: false, source: 'system' },
      coord: { lat: 49.2614, lon: -122.8926, accuracyM: 20 },
      place: 'Home',
      updatedAt: now - 18_000,
      sound: 'idle',
      lost: { active: false },
      notifyFound: false,
      notifyLeftBehind: true,
      canErase: true,
      canLock: true,
      beacon: {
        enabled: true,
        publicKeyHex: '048b3c10aa42921e...33c4',
        offlineFallback: true,
        format: 'rustpush',
      },
    },
    {
      kind: 'device',
      id: 'dev-phone',
      provider: 'google-bridge',
      group: 'mine',
      name: 'Pixel 9 Pro',
      model: 'Android · Mobile',
      form: 'phone',
      online: true,
      battery: { level: 62, charging: false, source: 'system' },
      coord: { lat: 49.2485, lon: -122.9502, accuracyM: 32 },
      place: 'Burnaby, BC',
      updatedAt: now - 2 * MIN,
      sound: 'idle',
      lost: { active: false },
      notifyFound: false,
      notifyLeftBehind: true,
      canErase: true,
      canLock: true,
    },
    {
      kind: 'device',
      id: 'dev-earbud-l',
      provider: 'apple-bridge',
      group: 'mine',
      name: 'Studio Buds — Left',
      model: 'Wireless Earbud (L)',
      form: 'earbud-left',
      online: true,
      battery: { level: 91, charging: false, source: 'ble' },
      coord: { lat: 49.2608, lon: -122.8921, accuracyM: 12 },
      place: 'Home',
      updatedAt: now - 30_000,
      sound: 'idle',
      lost: { active: false },
      notifyFound: false,
      notifyLeftBehind: true,
      canErase: false,
      canLock: false,
    },
    {
      kind: 'device',
      id: 'dev-earbud-r',
      provider: 'apple-bridge',
      group: 'mine',
      name: 'Studio Buds — Right',
      model: 'Wireless Earbud (R)',
      form: 'earbud-right',
      online: false,
      battery: { level: 38, charging: false, source: 'ble' },
      coord: { lat: 49.2626, lon: -122.7811, accuracyM: 48 },
      place: 'Port Coquitlam, BC',
      updatedAt: now - 12 * MIN,
      sound: 'pending',
      lost: { active: false },
      notifyFound: true,
      notifyLeftBehind: true,
      canErase: false,
      canLock: false,
    },
    {
      kind: 'device',
      id: 'dev-watch',
      provider: 'apple-bridge',
      group: 'mine',
      name: 'Trail Watch Ultra',
      model: 'Wearable',
      form: 'watch',
      online: false,
      battery: { level: 47, charging: false, source: 'system' },
      coord: { lat: 49.2604, lon: -122.8915, accuracyM: 36 },
      place: 'Home',
      updatedAt: now - 21 * DAY,
      sound: 'idle',
      lost: { active: false },
      notifyFound: false,
      notifyLeftBehind: false,
      canErase: true,
      canLock: true,
    },
    {
      kind: 'device',
      id: 'dev-tablet',
      provider: 'google-bridge',
      group: 'mine',
      name: 'Drafting Slate',
      model: 'Tablet',
      form: 'tablet',
      online: false,
      coord: undefined,
      place: undefined,
      updatedAt: now - 30 * DAY,
      sound: 'idle',
      lost: { active: false },
      notifyFound: true,
      notifyLeftBehind: false,
      canErase: true,
      canLock: true,
    },
    {
      kind: 'device',
      id: 'dev-family-laptop',
      provider: 'yuzu-findd',
      group: 'shared',
      ownerName: 'Maya Chen',
      name: "Maya's StudioBook Air",
      model: 'YuzuOS Portable · Haus',
      form: 'laptop',
      online: true,
      battery: { level: 76, charging: true, source: 'system' },
      coord: { lat: 49.2491, lon: -122.9508, accuracyM: 28 },
      place: 'Burnaby, BC',
      updatedAt: now - 40_000,
      sound: 'idle',
      lost: { active: false },
      notifyFound: false,
      notifyLeftBehind: false,
      canErase: false,
      canLock: true,
    },
  ];
}

export function createMockItems(now = Date.now()): LocatorItem[] {
  return [
    {
      kind: 'item',
      id: 'item-luggage',
      provider: 'apple-bridge',
      group: 'mine',
      name: 'Carry-On Luggage',
      form: 'luggage',
      online: true,
      battery: { level: 95, charging: false, source: 'ble' },
      coord: { lat: 49.2628, lon: -122.7815, accuracyM: 40 },
      place: 'Port Coquitlam, BC',
      updatedAt: now - 24 * MIN,
      sound: 'idle',
      lost: { active: false },
      notifyFound: false,
      notifyLeftBehind: true,
      beacon: {
        enabled: true,
        publicKeyHex: '04d1e2b3c4a59687...77a1',
        offlineFallback: true,
        format: 'plist',
      },
    },
    {
      kind: 'item',
      id: 'item-backpack',
      provider: 'yuzu-findd',
      group: 'mine',
      name: 'Everyday Backpack',
      form: 'backpack',
      online: true,
      battery: { level: 82, charging: false, source: 'ble' },
      coord: { lat: 49.2609, lon: -122.8917, accuracyM: 15 },
      place: 'Home',
      updatedAt: now - 25_000,
      sound: 'idle',
      lost: { active: false },
      notifyFound: false,
      notifyLeftBehind: true,
      beacon: {
        enabled: true,
        publicKeyHex: '0461a02c9f7e12d4...10b8',
        offlineFallback: true,
        format: 'openhaystack',
      },
    },
    {
      kind: 'item',
      id: 'item-wallet',
      provider: 'google-bridge',
      group: 'mine',
      name: 'Leather Wallet',
      form: 'wallet',
      online: true,
      battery: { level: 68, charging: false, source: 'ble' },
      coord: { lat: 49.2605, lon: -122.8922, accuracyM: 10 },
      place: 'Home',
      updatedAt: now - 15_000,
      sound: 'idle',
      lost: { active: false },
      notifyFound: false,
      notifyLeftBehind: true,
    },
    {
      kind: 'item',
      id: 'item-keys',
      provider: 'yuzu-findd',
      group: 'mine',
      name: 'House Keys',
      form: 'keys',
      online: true,
      battery: { level: 90, charging: false, source: 'ble' },
      coord: { lat: 49.2607, lon: -122.8918, accuracyM: 8 },
      place: 'Home',
      updatedAt: now - 10_000,
      sound: 'idle',
      lost: { active: false },
      notifyFound: false,
      notifyLeftBehind: false,
    },
    {
      kind: 'item',
      id: 'item-shared-duffel',
      provider: 'apple-bridge',
      group: 'shared',
      sharedWith: 'Maya Chen',
      name: 'Cabin Duffel',
      form: 'luggage',
      online: true,
      battery: { level: 88, charging: false, source: 'ble' },
      coord: { lat: 49.2484, lon: -122.9499, accuracyM: 34 },
      place: 'Burnaby, BC',
      updatedAt: now - 14 * MIN,
      sound: 'idle',
      lost: { active: false },
      notifyFound: false,
      notifyLeftBehind: false,
    },
  ];
}

/** Browser testbench provider delivering full interactive multi-provider mock telemetry. */
export class MockLocatorProvider implements LocatorProvider {
  readonly adds = ['person', 'item', 'device'] as const;
  readonly id = 'yuzu-findd' as const;
  readonly name = 'YuzuOS Demo Telemetry';
  private people: LocatorPerson[];
  private devices: LocatorDevice[];
  private items: LocatorItem[];
  private me: LocatorMeState;
  private health: ProviderHealth;

  constructor(now = Date.now()) {
    this.people = createMockPeople(now);
    this.devices = createMockDevices(now);
    this.items = createMockItems(now);
    this.me = createMockMe();
    this.health = {
      id: 'yuzu-findd',
      name: 'YuzuOS / Haus (yuzu-findd)',
      installed: true,
      connected: true,
      detail: 'Interactive browser preview · Wi-Fi BeaconDB + OpenHaystack BLE simulation',
      offlineBeaconReady: true,
    };
  }

  async snapshot(): Promise<ProviderSnapshot> {
    return {
      people: this.people,
      devices: this.devices,
      items: this.items,
      me: this.me,
      health: this.health,
    };
  }

  async playSound(entityId: string): Promise<'playing' | 'pending'> {
    const dev = this.devices.find((d) => d.id === entityId);
    if (dev) return dev.online ? 'playing' : 'pending';
    const item = this.items.find((i) => i.id === entityId);
    if (item) return item.online ? 'playing' : 'pending';
    return 'playing';
  }

  async setLostMode(entityId: string, config: LostModeConfig): Promise<void> {
    this.devices = this.devices.map((d) => (d.id === entityId ? { ...d, lost: config } : d));
    this.items = this.items.map((i) => (i.id === entityId ? { ...i, lost: config } : i));
  }

  async eraseDevice(entityId: string, confirmToken: string): Promise<void> {
    if (confirmToken !== 'ERASE') throw new Error('Missing erase confirmation token');
    this.devices = this.devices.map((d) =>
      d.id === entityId ? { ...d, erased: true, online: false } : d,
    );
  }
}
