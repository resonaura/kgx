/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { LngLat } from '@kgx/maps';

export type LocatorTab = 'people' | 'devices' | 'items' | 'me';
export type MapStyle = 'explore' | 'satellite' | 'hybrid';
export type LocatorProviderKind = 'yuzu-findd' | 'apple-bridge' | 'google-bridge';

export type DeviceForm =
  | 'laptop'
  | 'phone'
  | 'earbud-left'
  | 'earbud-right'
  | 'watch'
  | 'tablet'
  | 'desktop'
  | 'headphones'
  | 'accessory';

export type ItemForm = 'luggage' | 'backpack' | 'wallet' | 'keys' | 'tag';

export interface GeoCoord {
  readonly lat: number;
  readonly lon: number;
  readonly accuracyM?: number;
}

export interface BatteryState {
  readonly level: number; // 0..100
  readonly charging: boolean;
  readonly source: 'system' | 'ble';
}

export type SoundAlertPhase = 'idle' | 'connecting' | 'playing' | 'pending';

export interface LostModeConfig {
  readonly active: boolean;
  readonly phone?: string;
  readonly message?: string;
  readonly lockedAt?: number;
}

export interface BeaconKeyConfig {
  readonly enabled: boolean;
  readonly publicKeyHex?: string;
  readonly offlineFallback: boolean;
  readonly format: 'openhaystack' | 'plist' | 'rustpush';
}

export interface LocatorPerson {
  readonly kind: 'person';
  readonly id: string;
  readonly provider: LocatorProviderKind;
  readonly name: string;
  readonly initials: string;
  readonly avatarTone: 'accent' | 'info' | 'success' | 'warning' | 'critical';
  readonly avatarUrl?: string;
  readonly avatarEmoji?: string;
  readonly handle: string;
  readonly favorite: boolean;
  readonly coord?: GeoCoord;
  readonly place?: string;
  readonly updatedAt: number;
  readonly sharingWithMe: boolean;
  readonly sharingMyLocation: boolean;
  readonly notifyArrive: boolean;
  readonly notifyLeave: boolean;
}

export interface LocatorDevice {
  readonly kind: 'device';
  readonly id: string;
  readonly provider: LocatorProviderKind;
  readonly group: 'mine' | 'shared';
  readonly ownerId?: string;
  readonly ownerName?: string;
  readonly name: string;
  readonly model: string;
  readonly form: DeviceForm;
  readonly imageUrl?: string;
  readonly online: boolean;
  readonly battery?: BatteryState;
  readonly coord?: GeoCoord;
  readonly place?: string;
  readonly updatedAt: number;
  readonly sound: SoundAlertPhase;
  readonly lost: LostModeConfig;
  readonly notifyFound: boolean;
  readonly notifyLeftBehind: boolean;
  readonly erased?: boolean;
  readonly canErase: boolean;
  readonly canLock: boolean;
  readonly beacon?: BeaconKeyConfig;
}

export interface LocatorItem {
  readonly kind: 'item';
  readonly id: string;
  readonly provider: LocatorProviderKind;
  readonly group: 'mine' | 'shared';
  readonly sharedWith?: string;
  readonly name: string;
  readonly form: ItemForm;
  readonly badgeEmoji?: string;
  readonly online: boolean;
  readonly battery?: BatteryState;
  readonly coord?: GeoCoord;
  readonly place?: string;
  readonly updatedAt: number;
  readonly sound: SoundAlertPhase;
  readonly lost: LostModeConfig;
  readonly notifyFound: boolean;
  readonly notifyLeftBehind: boolean;
  readonly beacon?: BeaconKeyConfig;
}

export type LocatorEntity = LocatorPerson | LocatorDevice | LocatorItem;

export type LocationLabelPreset = 'None' | 'Home' | 'Work' | 'School' | 'Gym' | 'Custom';

export interface LocatorMeState {
  readonly coord: GeoCoord;
  readonly streetAddress: string;
  readonly deviceName: string;
  readonly shareMyLocation: boolean;
  readonly labelPreset: LocationLabelPreset;
  readonly customLabel: string;
  readonly allowFriendRequests: boolean;
  readonly notifyFriendArrival: boolean;
  readonly notifySeparationAlerts: boolean;
  readonly notifyOfflineRelay: boolean;
}

export interface RoutePreview {
  readonly targetId: string;
  readonly targetName: string;
  readonly from: GeoCoord;
  readonly to: GeoCoord;
  readonly distanceKm: number;
  readonly etaMins: number;
  /** The way over the streets, once it is known. */
  readonly points?: readonly LngLat[];
}

export interface LocatorState {
  readonly tab: LocatorTab;
  readonly mapStyle: MapStyle;
  readonly map3d: boolean;
  readonly selectedId: string | null;
  readonly flyToken: number;
  readonly flyTarget: GeoCoord | null;
  readonly flyZoom?: number;
  readonly refreshing: boolean;
  readonly people: readonly LocatorPerson[];
  readonly devices: readonly LocatorDevice[];
  readonly items: readonly LocatorItem[];
  readonly me: LocatorMeState;
  /** Set once this computer has found out where it is. */
  readonly meKnown: boolean;
  /** What a person can add; empty when nothing here could do anything with it. */
  readonly adds: readonly LocatorEntity['kind'][];
  readonly providers: readonly ProviderHealth[];
  readonly route: RoutePreview | null;
  readonly activeChimeId: string | null;
}

export interface ProviderDiagnostics {
  readonly adiProvisioned: boolean;
  readonly libsInstalled: boolean;
  readonly deviceIdPrefix: string;
  readonly appleId: string;
  readonly idmsTokenStatus: 'valid' | 'reauth_required' | 'none';
  readonly silentRefreshCount: number;
  readonly lastRenewedAt?: string;
  readonly fmipHost?: string;
  readonly fmfHost?: string;
  readonly offlineKeyCount: number;
  readonly backoffUntil?: string;
  readonly lastError?: string;
  readonly clockOk: boolean;
}

export interface ProviderHealth {
  readonly id: LocatorProviderKind;
  readonly name: string;
  readonly installed: boolean;
  readonly connected: boolean;
  readonly detail: string;
  /** Turned off by the person in the settings of the system. */
  readonly off?: boolean;
  /** It was asked and did not answer. */
  readonly failed?: boolean;
  readonly installHint?: string;
  readonly cachedSession?: boolean;
  readonly offlineBeaconReady?: boolean;
  readonly diagnostics?: ProviderDiagnostics;
}

export interface ProviderSnapshot {
  readonly people: readonly LocatorPerson[];
  readonly devices: readonly LocatorDevice[];
  readonly items: readonly LocatorItem[];
  readonly me?: Partial<LocatorMeState>;
  readonly health: ProviderHealth;
}

export interface LocatorProvider {
  readonly id: LocatorProviderKind;
  readonly name: string;
  /** Kinds a person may add by hand, because this source then does look for them. */
  readonly adds?: readonly LocatorEntity['kind'][];
  snapshot(): Promise<ProviderSnapshot>;
  playSound(entityId: string): Promise<'playing' | 'pending'>;
  stopSound?(entityId: string): Promise<void>;
  setLostMode?(entityId: string, config: LostModeConfig): Promise<void>;
  eraseDevice?(entityId: string, confirmToken: string): Promise<void>;
  configure?(patch: Readonly<Record<string, unknown>>): Promise<ProviderHealth>;
  dispose?(): void;
}
