/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { appleDeviceImageUrl } from '../sync/apple/find-my.js';
import type {
  DeviceForm,
  ItemForm,
  LocatorDevice,
  LocatorItem,
  LocatorPerson,
  LocatorProvider,
  LostModeConfig,
  ProviderDiagnostics,
  ProviderSnapshot,
} from './types.js';

export interface NativeAppleAuthRpc {
  available(): boolean;
  call<T>(method: string, params?: Readonly<Record<string, unknown>>): Promise<T>;
}

export interface NativeApplePhone {
  readonly id: number;
  readonly number: string;
}

export interface NativeAppleAuthStatus {
  readonly state: 'signed_out' | 'needs_2fa' | 'signed_in' | 'reauth_required';
  readonly apple_id: string;
  readonly full_name: string;
  readonly adsid: string;
  readonly adi_provisioned: boolean;
  readonly libs_installed: boolean;
  readonly trusted_device_2fa: boolean;
  readonly phones: readonly NativeApplePhone[];
  readonly silent_refresh_count: number;
  readonly last_renewed_at: string | null;
  readonly fmip_host: string | null;
  readonly fmf_host: string | null;
  readonly last_error: string | null;
}

interface DaemonDiagnostics {
  readonly adi_provisioned: boolean;
  readonly libs_installed: boolean;
  readonly device_id_prefix: string;
  readonly client_info: string;
  readonly account_state: string;
  readonly apple_id: string;
  readonly idms_token_status: 'valid' | 'reauth_required' | 'none';
  readonly silent_refresh_count: number;
  readonly last_renewed_at: string | null;
  readonly fmip_host: string | null;
  readonly fmf_host: string | null;
  readonly cached_scopes: readonly string[];
  readonly offline_key_count: number;
  readonly backoff_until: string | null;
  readonly last_error: string | null;
  readonly clock_ok: boolean;
}

interface DaemonDevice {
  readonly id: string;
  readonly name: string;
  readonly model: string;
  readonly device_class: string;
  readonly raw_device_model?: string | null;
  readonly device_color?: string | null;
  readonly online: boolean;
  readonly shared: boolean;
  readonly owner_name?: string | null;
  readonly battery_level?: number | null;
  readonly battery_charging: boolean;
  readonly lat?: number | null;
  readonly lon?: number | null;
  readonly accuracy_m?: number | null;
  readonly updated_at: number;
  readonly lost_active: boolean;
  readonly lost_phone?: string | null;
  readonly lost_message?: string | null;
  readonly can_lock: boolean;
}

interface DaemonPerson {
  readonly id: string;
  readonly name: string;
  readonly handle: string;
  readonly lat?: number | null;
  readonly lon?: number | null;
  readonly accuracy_m?: number | null;
  readonly updated_at: number;
}

interface DaemonItem {
  readonly id: string;
  readonly name: string;
  readonly form: string;
  readonly lat?: number | null;
  readonly lon?: number | null;
  readonly accuracy_m?: number | null;
  readonly updated_at: number;
}

const FORMS: readonly (readonly [RegExp, DeviceForm])[] = [
  [/iphone|ipod/i, 'phone'],
  [/ipad/i, 'tablet'],
  [/watch/i, 'watch'],
  [/macbook/i, 'laptop'],
  [/mac/i, 'desktop'],
  [/airpods|beats|headphone/i, 'headphones'],
];

const ITEM_FORMS = new Set<ItemForm>(['luggage', 'backpack', 'wallet', 'keys', 'tag']);

function initialsOf(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length >= 2) return `${parts[0]![0] ?? ''}${parts[1]![0] ?? ''}`.toUpperCase();
  return name.slice(0, 2).toUpperCase() || '?';
}

function toDiagnostics(d: DaemonDiagnostics): ProviderDiagnostics {
  return {
    adiProvisioned: d.adi_provisioned,
    libsInstalled: d.libs_installed,
    deviceIdPrefix: d.device_id_prefix,
    appleId: d.apple_id,
    idmsTokenStatus: d.idms_token_status,
    silentRefreshCount: d.silent_refresh_count,
    lastRenewedAt: d.last_renewed_at ?? undefined,
    fmipHost: d.fmip_host ?? undefined,
    fmfHost: d.fmf_host ?? undefined,
    offlineKeyCount: d.offline_key_count,
    backoffUntil: d.backoff_until ?? undefined,
    lastError: d.last_error ?? undefined,
    clockOk: d.clock_ok,
  };
}

/**
 * Native Linux Locator provider backed by `yuzu-apple-authd` (Local Anisette v3 + GSA + native
 * `pXX-fmip.icloud.com`, `pXX-fmf.icloud.com`, and `gateway.icloud.com/acsnservice/fetch`).
 */
export class NativeAppleLocatorProvider implements LocatorProvider {
  readonly id = 'apple-bridge' as const;
  readonly name = 'Apple Account (Native GSA)';
  readonly adds = ['item'] as const;
  private activeSource: 'native' | 'fallback' = 'native';

  constructor(
    private readonly rpc: NativeAppleAuthRpc,
    private readonly fallback?: LocatorProvider,
  ) {}

  async authStatus(): Promise<NativeAppleAuthStatus> {
    return this.rpc.call<NativeAppleAuthStatus>('auth.status');
  }

  async login(appleId: string, password: string): Promise<NativeAppleAuthStatus> {
    return this.rpc.call<NativeAppleAuthStatus>('auth.login', { apple_id: appleId, password });
  }

  async sendDevice2fa(): Promise<NativeAppleAuthStatus> {
    return this.rpc.call<NativeAppleAuthStatus>('auth.send_2fa_device');
  }

  async sendSms2fa(phoneId: number): Promise<NativeAppleAuthStatus> {
    return this.rpc.call<NativeAppleAuthStatus>('auth.send_2fa_sms', { phone_id: phoneId });
  }

  async submit2fa(code: string): Promise<NativeAppleAuthStatus> {
    return this.rpc.call<NativeAppleAuthStatus>('auth.submit_2fa', { code });
  }

  async logout(resetDeviceIdentity = false): Promise<NativeAppleAuthStatus> {
    return this.rpc.call<NativeAppleAuthStatus>('auth.logout', {
      reset_device_identity: resetDeviceIdentity,
    });
  }

  async refreshTokens(): Promise<ProviderDiagnostics> {
    const diag = await this.rpc.call<DaemonDiagnostics>('auth.refresh_tokens', { force: true });
    return toDiagnostics(diag);
  }

  async importOfflineKey(entry: {
    readonly id: string;
    readonly name: string;
    readonly form: ItemForm;
    readonly privateKeyB64: string;
  }): Promise<void> {
    await this.rpc.call('locator.import_key', {
      id: entry.id,
      name: entry.name,
      form: entry.form,
      private_key_b64: entry.privateKeyB64,
    });
  }

  async snapshot(): Promise<ProviderSnapshot> {
    if (!this.rpc.available()) {
      if (this.fallback) {
        this.activeSource = 'fallback';
        return this.fallback.snapshot();
      }
      return {
        people: [],
        devices: [],
        items: [],
        health: {
          id: this.id,
          name: this.name,
          installed: false,
          connected: false,
          detail: 'yuzu-apple-authd daemon is not built yet.',
        },
      };
    }

    try {
      const diag = await this.rpc.call<DaemonDiagnostics>('auth.diagnostics');
      const diagnostics = toDiagnostics(diag);
      if (diag.idms_token_status !== 'valid') {
        if (this.fallback) {
          this.activeSource = 'fallback';
          const fb = await this.fallback.snapshot();
          return {
            ...fb,
            health: {
              ...fb.health,
              diagnostics,
            },
          };
        }
        return {
          people: [],
          devices: [],
          items: [],
          health: {
            id: this.id,
            name: this.name,
            installed: true,
            connected: false,
            detail: diag.last_error ?? '',
            diagnostics,
          },
        };
      }
      this.activeSource = 'native';

      const [devRes, peopleRes, itemsRes] = await Promise.allSettled([
        this.rpc.call<{ readonly devices: readonly DaemonDevice[] }>('locator.devices'),
        this.rpc.call<{ readonly people: readonly DaemonPerson[] }>('locator.people'),
        this.rpc.call<{ readonly items: readonly DaemonItem[] }>('locator.items'),
      ]);

      const devices: LocatorDevice[] =
        devRes.status === 'fulfilled'
          ? devRes.value.devices.map((d) => {
              const imageUrl = d.raw_device_model
                ? appleDeviceImageUrl(d.device_class, d.raw_device_model, d.device_color ?? undefined)
                : undefined;
              return {
                kind: 'device',
                id: d.id,
                provider: 'apple-bridge',
                group: d.shared ? 'shared' : 'mine',
                ...(d.owner_name ? { ownerName: d.owner_name } : {}),
                name: d.name,
                model: d.model,
                form:
                  FORMS.find(([re]) => re.test(`${d.device_class} ${d.model}`))?.[1] ?? 'accessory',
                ...(imageUrl ? { imageUrl } : {}),
                online: d.online,
                ...(typeof d.battery_level === 'number'
                  ? {
                      battery: {
                        level: d.battery_level,
                        charging: d.battery_charging,
                        source: 'system' as const,
                      },
                    }
                  : {}),
                ...(typeof d.lat === 'number' && typeof d.lon === 'number'
                  ? {
                      coord: {
                        lat: d.lat,
                        lon: d.lon,
                        ...(typeof d.accuracy_m === 'number' ? { accuracyM: d.accuracy_m } : {}),
                      },
                    }
                  : {}),
                updatedAt: d.updated_at,
                sound: 'idle',
                lost: {
                  active: d.lost_active,
                  ...(d.lost_phone ? { phone: d.lost_phone } : {}),
                  ...(d.lost_message ? { message: d.lost_message } : {}),
                },
                notifyFound: false,
                notifyLeftBehind: false,
                canErase: false,
                canLock: d.can_lock,
              };
            })
          : [];

      const rawPeople: LocatorPerson[] =
        peopleRes.status === 'fulfilled'
          ? peopleRes.value.people.map((p) => ({
              kind: 'person',
              id: p.id,
              provider: 'apple-bridge',
              name: p.name,
              initials: initialsOf(p.name),
              avatarTone: 'accent',
              handle: p.handle,
              favorite: false,
              ...(typeof p.lat === 'number' && typeof p.lon === 'number'
                ? {
                    coord: {
                      lat: p.lat,
                      lon: p.lon,
                      ...(typeof p.accuracy_m === 'number' ? { accuracyM: p.accuracy_m } : {}),
                    },
                  }
                : {}),
              updatedAt: p.updated_at,
              sharingWithMe: true,
              sharingMyLocation: false,
              notifyArrive: false,
              notifyLeave: false,
            }))
          : [];
      const seenOwners = new Set(rawPeople.map((p) => p.name.toLowerCase()));
      const derivedPeople: LocatorPerson[] = [];
      for (const d of devices) {
        if (d.group !== 'shared' || !d.ownerName || seenOwners.has(d.ownerName.toLowerCase())) continue;
        seenOwners.add(d.ownerName.toLowerCase());
        derivedPeople.push({
          kind: 'person',
          id: `apple-person:${d.ownerName.toLowerCase().replace(/\s+/g, '-')}`,
          provider: 'apple-bridge',
          name: d.ownerName,
          initials: initialsOf(d.ownerName),
          avatarTone: 'info',
          handle: d.ownerName,
          favorite: false,
          ...(d.coord ? { coord: d.coord } : {}),
          updatedAt: d.updatedAt,
          sharingWithMe: true,
          sharingMyLocation: true,
          notifyArrive: false,
          notifyLeave: false,
        });
      }
      const people = [...rawPeople, ...derivedPeople];

      const items: LocatorItem[] =
        itemsRes.status === 'fulfilled'
          ? itemsRes.value.items.map((it) => ({
              kind: 'item',
              id: it.id,
              provider: 'apple-bridge',
              group: 'mine',
              name: it.name,
              form: ITEM_FORMS.has(it.form as ItemForm) ? (it.form as ItemForm) : 'tag',
              online: typeof it.lat === 'number',
              ...(typeof it.lat === 'number' && typeof it.lon === 'number'
                ? {
                    coord: {
                      lat: it.lat,
                      lon: it.lon,
                      ...(typeof it.accuracy_m === 'number' ? { accuracyM: it.accuracy_m } : {}),
                    },
                  }
                : {}),
              updatedAt: it.updated_at,
              sound: 'idle',
              lost: { active: false },
              notifyFound: false,
              notifyLeftBehind: false,
            }))
          : [];

      const devFailed = devRes.status === 'rejected';
      return {
        people,
        devices,
        items,
        health: {
          id: this.id,
          name: this.name,
          installed: true,
          connected: !devFailed,
          failed: devFailed,
          detail: devFailed ? String(devRes.reason) : '',
          cachedSession: true,
          diagnostics,
        },
      };
    } catch (error) {
      if (this.fallback) {
        this.activeSource = 'fallback';
        return this.fallback.snapshot();
      }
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
          detail: error instanceof Error ? error.message : String(error),
        },
      };
    }
  }

  async playSound(entityId: string): Promise<'playing' | 'pending'> {
    if (this.activeSource === 'fallback' && this.fallback) {
      return this.fallback.playSound(entityId);
    }
    const res = await this.rpc.call<{ readonly state: 'playing' | 'pending' }>(
      'locator.play_sound',
      { entity_id: entityId },
    );
    return res.state;
  }

  async setLostMode(entityId: string, config: LostModeConfig): Promise<void> {
    if (this.activeSource === 'fallback' && this.fallback?.setLostMode) {
      return this.fallback.setLostMode(entityId, config);
    }
    await this.rpc.call('locator.lost_mode', {
      entity_id: entityId,
      active: config.active,
      ...(config.phone ? { phone: config.phone } : {}),
      ...(config.message ? { message: config.message } : {}),
    });
  }
}
