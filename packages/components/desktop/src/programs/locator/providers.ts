/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { AppleDevices, type AppleAccount } from '../sync/index.js';
import { MockLocatorProvider } from './mock-provider.js';
import type { LocatorProvider, LostModeConfig, ProviderHealth, ProviderSnapshot } from './types.js';

export interface FinddRpcClient {
  call<T>(method: string, params?: Readonly<Record<string, unknown>>): Promise<T>;
  close?(): void;
}

/**
 * Provider A: Native YuzuOS / `~/haus` daemon (`yuzu-findd`).
 * Treats YuzuOS and Haus-connected Linux machines as first-class tracked devices with live
 * power_supply telemetry, Wi-Fi BSSID geolocation (BeaconDB / Apple Wi-Fi API), PipeWire
 * chime playback, loginctl lock-session Lost Mode, LUKS erase, and BlueZ OpenHaystack fallback.
 */
export class YuzuFinddProvider implements LocatorProvider {
  readonly id = 'yuzu-findd' as const;
  readonly name = 'YuzuOS / Haus (yuzu-findd)';
  private offlineFallback = true;

  constructor(private readonly rpc?: FinddRpcClient) {}

  async snapshot(): Promise<ProviderSnapshot> {
    if (!this.rpc) {
      return {
        people: [],
        devices: [],
        items: [],
        health: {
          id: this.id,
          name: this.name,
          installed: false,
          connected: false,
          detail: 'Local yuzu-findd daemon is not connected.',
          installHint: 'systemctl --user enable --now yuzu-findd',
          offlineBeaconReady: false,
        },
      };
    }
    try {
      const res = await this.rpc.call<ProviderSnapshot>('locator.snapshot');
      return {
        ...res,
        health: {
          ...res.health,
          id: this.id,
          name: this.name,
          offlineBeaconReady: res.health.offlineBeaconReady ?? this.offlineFallback,
        },
      };
    } catch (error) {
      return {
        people: [],
        devices: [],
        items: [],
        health: {
          id: this.id,
          name: this.name,
          installed: true,
          connected: false,
          failed: true,
          detail: error instanceof Error ? error.message : 'Unable to reach yuzu-findd.',
          installHint: 'Check yuzu-findd IPC socket or ~/haus WebSocket bridge.',
        },
      };
    }
  }

  async playSound(entityId: string): Promise<'playing' | 'pending'> {
    if (!this.rpc) return 'pending';
    const res = await this.rpc.call<{ readonly state: 'playing' | 'pending' }>(
      'locator.playSound',
      {
        entityId,
      },
    );
    return res.state;
  }

  async stopSound(entityId: string): Promise<void> {
    await this.rpc?.call('locator.stopSound', { entityId });
  }

  async setLostMode(entityId: string, config: LostModeConfig): Promise<void> {
    await this.rpc?.call('locator.setLostMode', { entityId, ...config });
  }

  async eraseDevice(entityId: string, confirmToken: string): Promise<void> {
    if (confirmToken !== 'ERASE') throw new Error('Explicit ERASE confirmation required.');
    await this.rpc?.call('locator.eraseDevice', { entityId, confirmToken });
  }

  async configure(patch: Readonly<Record<string, unknown>>): Promise<ProviderHealth> {
    if (typeof patch.offlineBeacon === 'boolean') this.offlineFallback = patch.offlineBeacon;
    if (this.rpc) {
      return this.rpc.call<ProviderHealth>('locator.configure', patch);
    }
    return (await this.snapshot()).health;
  }

  dispose(): void {
    this.rpc?.close?.();
  }
}

/**
 * Provider C: Optional Google Find Hub / `GoogleFindMyTools` bridge adapter for Android devices,
 * earbuds, and Google-network trackers.
 */
export class GoogleBridgeProvider implements LocatorProvider {
  readonly id = 'google-bridge' as const;
  readonly name = 'Google Device Network Bridge';

  constructor(private readonly rpc?: FinddRpcClient) {}

  async snapshot(): Promise<ProviderSnapshot> {
    if (!this.rpc) {
      return {
        people: [],
        devices: [],
        items: [],
        health: {
          id: this.id,
          name: this.name,
          installed: false,
          connected: false,
          detail: 'Optional external adapter compatible with GoogleFindMyTools.',
          installHint: 'Install GoogleFindMyTools helper and authenticate your Google session.',
        },
      };
    }
    try {
      return await this.rpc.call<ProviderSnapshot>('google.snapshot');
    } catch (error) {
      return {
        people: [],
        devices: [],
        items: [],
        health: {
          id: this.id,
          name: this.name,
          installed: true,
          connected: false,
          failed: true,
          detail: error instanceof Error ? error.message : 'Google bridge unreachable.',
          installHint: 'Reconnect GoogleFindMyTools credentials in Provider Settings.',
        },
      };
    }
  }

  async playSound(entityId: string): Promise<'playing' | 'pending'> {
    if (!this.rpc) return 'pending';
    const res = await this.rpc.call<{ readonly state: 'playing' | 'pending' }>('google.playSound', {
      entityId,
    });
    return res.state;
  }

  async configure(patch: Readonly<Record<string, unknown>>): Promise<ProviderHealth> {
    if (this.rpc) return this.rpc.call<ProviderHealth>('google.configure', patch);
    return (await this.snapshot()).health;
  }
}

/** The devices of an empty desktop, and those of an Apple Account where there is one. */
export const defaultProviders = (apple?: AppleAccount): readonly LocatorProvider[] => [
  new MockLocatorProvider(),
  ...(apple ? [new AppleDevices(apple)] : []),
  new GoogleBridgeProvider(),
];
