/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  createAdaptivePoller,
  LOCATOR_ACTIVE_POLL_MS,
  LOCATOR_BACKGROUND_POLL_MS,
  LOCATOR_MANUAL_COOLDOWN_MS,
  LocatorSession,
  NativeAppleLocatorProvider,
  type NativeAppleAuthRpc,
} from '../../src/programs/locator/index.js';

describe('NativeAppleLocatorProvider', () => {
  it('maps devices, people, offline items, and diagnostics without exposing raw tokens', async () => {
    const calls: Array<{ method: string; params?: Readonly<Record<string, unknown>> }> = [];
    const rpc: NativeAppleAuthRpc = {
      available: () => true,
      async call<T>(method: string, params?: Readonly<Record<string, unknown>>): Promise<T> {
        calls.push({ method, ...(params ? { params } : {}) });
        if (method === 'auth.diagnostics') {
          return {
            adi_provisioned: true,
            libs_installed: true,
            device_id_prefix: 'A1B2C3D4…',
            client_info: '<MacBookPro13,2> <macOS;13.1;22C65>',
            account_state: 'signed_in',
            apple_id: 'andrii@icloud.com',
            idms_token_status: 'valid',
            silent_refresh_count: 4,
            last_renewed_at: '2026-12-30T10:00:00Z',
            fmip_host: 'p42-fmip.icloud.com',
            fmf_host: 'p42-fmf.icloud.com',
            cached_scopes: ['com.apple.gs.icloud.auth'],
            offline_key_count: 1,
            backoff_until: null,
            last_error: null,
            clock_ok: true,
          } as T;
        }
        if (method === 'locator.devices') {
          return {
            devices: [
              {
                id: 'dev-1',
                name: 'MacBook Pro',
                model: 'MacBookPro18,1',
                device_class: 'MacBookPro',
                online: true,
                shared: false,
                battery_level: 84,
                battery_charging: true,
                lat: 49.2827,
                lon: -123.1207,
                accuracy_m: 12,
                updated_at: 1_798_600_000_000,
                lost_active: false,
                can_lock: true,
              },
            ],
          } as T;
        }
        if (method === 'locator.people') {
          return {
            people: [
              {
                id: 'person-1',
                name: 'Alex Morgan',
                handle: 'alex@icloud.com',
                lat: 49.26,
                lon: -123.11,
                accuracy_m: 25,
                updated_at: 1_798_600_000_000,
              },
            ],
          } as T;
        }
        if (method === 'locator.items') {
          return {
            items: [
              {
                id: 'tag-1',
                name: 'House Keys',
                form: 'keys',
                lat: 49.28,
                lon: -123.12,
                accuracy_m: 35,
                updated_at: 1_798_600_000_000,
              },
            ],
          } as T;
        }
        if (method === 'locator.play_sound') return { state: 'playing' } as T;
        if (method === 'auth.logout') {
          return {
            state: 'signed_out',
            apple_id: '',
            full_name: '',
            adsid: '',
            adi_provisioned: true,
            libs_installed: true,
            trusted_device_2fa: false,
            phones: [],
            silent_refresh_count: 0,
            last_renewed_at: null,
            fmip_host: null,
            fmf_host: null,
            last_error: null,
          } as T;
        }
        return { ok: true } as T;
      },
    };

    const provider = new NativeAppleLocatorProvider(rpc);
    const snap = await provider.snapshot();

    expect(snap.health.connected).toBe(true);
    expect(snap.health.diagnostics?.adiProvisioned).toBe(true);
    expect(snap.health.diagnostics?.idmsTokenStatus).toBe('valid');
    expect(snap.health.diagnostics?.silentRefreshCount).toBe(4);
    expect(snap.health.diagnostics?.fmipHost).toBe('p42-fmip.icloud.com');
    expect(JSON.stringify(snap.health.diagnostics)).not.toContain('idms_token');

    expect(snap.devices).toHaveLength(1);
    expect(snap.devices[0]?.form).toBe('laptop');
    expect(snap.devices[0]?.battery).toEqual({ level: 84, charging: true, source: 'system' });
    expect(snap.people).toHaveLength(1);
    expect(snap.people[0]?.initials).toBe('AM');
    expect(snap.items).toHaveLength(1);
    expect(snap.items[0]?.form).toBe('keys');

    expect(await provider.playSound('dev-1')).toBe('playing');
    await provider.setLostMode('dev-1', { active: true, phone: '+15551234', message: 'Call me' });
    await provider.logout();
    expect(calls.find((c) => c.method === 'auth.logout')?.params).toEqual({
      reset_device_identity: false,
    });
  });

  it('reports disconnected gracefully when daemon binary is absent', async () => {
    const provider = new NativeAppleLocatorProvider({
      available: () => false,
      call: async () => {
        throw new Error('should not be called');
      },
    });
    const snap = await provider.snapshot();
    expect(snap.health.installed).toBe(false);
    expect(snap.health.connected).toBe(false);
    expect(snap.devices).toEqual([]);
  });
});

describe('createAdaptivePoller & LocatorSession polling hygiene', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('polls at 55s while visible, switches to 12m in background, and enforces 15s manual cooldown', () => {
    vi.useFakeTimers();
    let now = 1_000_000;
    let polls = 0;
    const poller = createAdaptivePoller(
      () => {
        polls += 1;
        poller.recordRefresh(now);
      },
      () => now,
    );

    // Initial active poll interval.
    now += LOCATOR_ACTIVE_POLL_MS;
    vi.advanceTimersByTime(LOCATOR_ACTIVE_POLL_MS);
    expect(polls).toBe(1);

    // Within 15s cooldown manual refresh is rejected.
    expect(poller.canManualRefresh(now + 5_000)).toBe(false);
    expect(poller.canManualRefresh(now + LOCATOR_MANUAL_COOLDOWN_MS)).toBe(true);

    // Switching to background lowers polling frequency to 12m.
    poller.setVisible(false);
    now += LOCATOR_ACTIVE_POLL_MS * 2;
    vi.advanceTimersByTime(LOCATOR_ACTIVE_POLL_MS * 2);
    expect(polls).toBe(1);

    now += LOCATOR_BACKGROUND_POLL_MS;
    vi.advanceTimersByTime(LOCATOR_BACKGROUND_POLL_MS);
    expect(polls).toBe(2);

    // Returning to foreground after cooldown triggers an on-demand refresh immediately.
    now += LOCATOR_MANUAL_COOLDOWN_MS + 1_000;
    poller.setVisible(true);
    expect(polls).toBe(3);

    poller.dispose();
  });

  it('debounces LocatorSession.manualRefresh within 15 seconds', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-30T12:00:00Z'));
    let snapshots = 0;
    const session = new LocatorSession({
      providers: [
        {
          id: 'yuzu-findd',
          name: 'Test',
          async snapshot() {
            snapshots += 1;
            return {
              people: [],
              devices: [],
              items: [],
              health: { id: 'yuzu-findd', name: 'Test', installed: true, connected: true, detail: '' },
            };
          },
          async playSound() {
            return 'playing';
          },
        },
      ],
    });
    await Promise.resolve();
    expect(snapshots).toBe(1);

    // Immediate manual refresh should be ignored by cooldown.
    await session.manualRefresh();
    expect(snapshots).toBe(1);

    // After 15s cooldown elapses, manual refresh runs.
    vi.advanceTimersByTime(LOCATOR_MANUAL_COOLDOWN_MS + 100);
    await session.manualRefresh();
    expect(snapshots).toBe(2);
    session.dispose();
  });
});
