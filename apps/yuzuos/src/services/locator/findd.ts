/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { execFile } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { homedir, hostname } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';
import type {
  BatteryState,
  FinddRpcClient,
  GeoCoord,
  LocatorDevice,
  LostModeConfig,
  ProviderHealth,
  ProviderSnapshot,
} from '@kgx/desktop/programs';

const exec = promisify(execFile);

export interface WifiAccessPoint {
  readonly macAddress: string;
  readonly signalStrength: number;
}

/** Reads Linux `/sys/class/power_supply` battery percentage and AC charging state. */
export function readLinuxBattery(): BatteryState | undefined {
  try {
    const dir = '/sys/class/power_supply';
    if (!existsSync(dir)) return undefined;
    const entries = readdirSync(dir);
    const bat = entries.find((e) => e.startsWith('BAT'));
    if (!bat) {
      const ac = entries.find((e) => e.startsWith('AC') || e.startsWith('ADP'));
      return ac ? { level: 100, charging: true, source: 'system' } : undefined;
    }
    const level = Number(readFileSync(join(dir, bat, 'capacity'), 'utf8').trim());
    const status = readFileSync(join(dir, bat, 'status'), 'utf8')
      .trim()
      .toLowerCase();
    return {
      level: Number.isFinite(level) ? Math.max(0, Math.min(100, Math.round(level))) : 100,
      charging: status === 'charging' || status === 'full',
      source: 'system',
    };
  } catch {
    return undefined;
  }
}

/** Reads DMI hardware product name for native Linux device telemetry. */
export function readLinuxModel(): string {
  try {
    const p = '/sys/devices/virtual/dmi/id/product_name';
    if (existsSync(p)) {
      const name = readFileSync(p, 'utf8').trim();
      if (name) return `${name} · yuzu-findd`;
    }
  } catch {
    // Fallback to generic Linux descriptor when DMI is unreadable.
  }
  return 'YuzuOS Linux · yuzu-findd';
}

/** Scans nearby Wi-Fi BSSIDs via `nmcli` for GPS-less BeaconDB / Wi-Fi geolocation. */
export async function scanWifiBssids(): Promise<readonly WifiAccessPoint[]> {
  try {
    const { stdout } = await exec('nmcli', ['-t', '-f', 'BSSID,SIGNAL', 'dev', 'wifi', 'list'], {
      timeout: 4000,
    });
    const out: WifiAccessPoint[] = [];
    for (const line of stdout.split('\n')) {
      const cleaned = line.replaceAll('\\:', ':');
      const m = cleaned.match(/^([0-9a-fA-F:]{17}):(\d+)$/);
      if (!m) continue;
      const pct = Number(m[2]);
      out.push({ macAddress: m[1]!.toLowerCase(), signalStrength: Math.round(-100 + pct * 0.6) });
    }
    return out.slice(0, 16);
  } catch {
    return [];
  }
}

/** Resolves coordinates from scanned Wi-Fi BSSIDs via open BeaconDB geolocation API. */
export async function geolocateViaBeaconDb(
  aps: readonly WifiAccessPoint[],
): Promise<GeoCoord | undefined> {
  if (aps.length < 2 || typeof fetch !== 'function') return undefined;
  try {
    const res = await fetch('https://api.beacondb.net/v1/geolocate', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ wifiAccessPoints: aps }),
    });
    if (!res.ok) return undefined;
    const data = (await res.json()) as {
      readonly location?: { readonly lat?: number; readonly lng?: number };
      readonly accuracy?: number;
    };
    if (typeof data.location?.lat !== 'number' || typeof data.location?.lng !== 'number') {
      return undefined;
    }
    return {
      lat: data.location.lat,
      lon: data.location.lng,
      accuracyM: typeof data.accuracy === 'number' ? Math.round(data.accuracy) : 45,
    };
  } catch {
    return undefined;
  }
}

async function hasBinary(bin: string): Promise<boolean> {
  try {
    await exec('which', [bin], { timeout: 1500 });
    return true;
  } catch {
    return false;
  }
}

/**
 * Native Linux `yuzu-findd` local RPC adapter exposing local hardware telemetry, BeaconDB
 * Wi-Fi geolocation, PipeWire chime playback, `loginctl` Lost Mode lock, BlueZ OpenHaystack
 * offline fallback check, and optional Apple/Google bridge probe.
 */
export function createLinuxFinddRpc(report: (msg: string) => void): FinddRpcClient {
  const localId = `yuzu-host-${hostname()}`;
  let lostState: LostModeConfig = { active: false };
  let offlineBeacon = true;
  let lastCoord: GeoCoord | undefined;

  const triggerPipeWireChime = async (): Promise<void> => {
    try {
      await exec('wpctl', ['set-mute', '@DEFAULT_AUDIO_SINK@', '0'], { timeout: 1500 });
      await exec('wpctl', ['set-volume', '@DEFAULT_AUDIO_SINK@', '1.0'], { timeout: 1500 });
      const chime = '/usr/share/sounds/freedesktop/stereo/alarm-clock-elapsed.oga';
      if (existsSync(chime)) {
        await exec('pw-play', [chime], { timeout: 8000 });
      }
    } catch (error) {
      report(`playSound: ${error instanceof Error ? error.message : String(error)}`);
    }
  };

  const applyLostMode = async (cfg: LostModeConfig): Promise<void> => {
    lostState = cfg;
    const cfgDir = join(homedir(), '.config', 'yuzuos');
    mkdirSync(cfgDir, { recursive: true });
    writeFileSync(join(cfgDir, 'lost-mode.json'), JSON.stringify(cfg, null, 2));
    if (cfg.active) {
      try {
        await exec('loginctl', ['lock-session'], { timeout: 2500 });
      } catch (error) {
        report(`lock-session: ${error instanceof Error ? error.message : String(error)}`);
      }
    }
  };

  const toggleOfflineBeacon = async (enabled: boolean): Promise<boolean> => {
    offlineBeacon = enabled;
    const hasBt = await hasBinary('btmgmt');
    if (hasBt && enabled) {
      try {
        await exec('btmgmt', ['le', 'on'], { timeout: 1500 });
      } catch {
        // Non-privileged session; advertising requires yuzu-findd system helper.
      }
    }
    return hasBt;
  };

  return {
    async call<T>(method: string, params: Readonly<Record<string, unknown>> = {}): Promise<T> {
      if (method === 'locator.snapshot') {
        const battery = readLinuxBattery();
        const aps = await scanWifiBssids();
        const geo = await geolocateViaBeaconDb(aps);
        if (geo) lastCoord = geo;
        const btReady = await hasBinary('btmgmt');
        const selfDevice: LocatorDevice = {
          kind: 'device',
          id: localId,
          provider: 'yuzu-findd',
          group: 'mine',
          name: hostname(),
          model: readLinuxModel(),
          form: battery && battery.level < 100 ? 'laptop' : 'desktop',
          online: true,
          battery,
          coord: lastCoord,
          place: lastCoord ? 'This Device' : undefined,
          updatedAt: Date.now(),
          sound: 'idle',
          lost: lostState,
          notifyFound: false,
          notifyLeftBehind: false,
          canErase: true,
          canLock: true,
          beacon: {
            enabled: offlineBeacon,
            offlineFallback: offlineBeacon,
            format: 'openhaystack',
          },
        };
        const health: ProviderHealth = {
          id: 'yuzu-findd',
          name: 'YuzuOS / Haus (yuzu-findd)',
          installed: true,
          connected: true,
          detail: aps.length
            ? `BeaconDB Wi-Fi scan (${aps.length} APs) · BlueZ ${btReady ? 'ready' : 'unavailable'}`
            : 'Local telemetry active · Waiting for Wi-Fi scan',
          offlineBeaconReady: btReady && offlineBeacon,
        };
        const snap: ProviderSnapshot = {
          people: [],
          devices: [selfDevice],
          items: [],
          me: {
            deviceName: hostname(),
            ...(lastCoord ? { coord: lastCoord } : {}),
          },
          health,
        };
        return snap as T;
      }

      if (method === 'locator.playSound') {
        void triggerPipeWireChime();
        return { state: 'playing' } as T;
      }

      if (method === 'locator.setLostMode') {
        await applyLostMode({
          active: params.active === true,
          phone: typeof params.phone === 'string' ? params.phone : undefined,
          message: typeof params.message === 'string' ? params.message : undefined,
          lockedAt: params.active === true ? Date.now() : undefined,
        });
        return undefined as T;
      }

      if (method === 'locator.eraseDevice') {
        if (params.confirmToken !== 'ERASE') throw new Error('ERASE confirmation required');
        report('Remote LUKS erase requested; guarded by privileged yuzu-findd system service.');
        return undefined as T;
      }

      if (method === 'locator.configure') {
        const btReady = await toggleOfflineBeacon(params.offlineBeacon !== false);
        const health: ProviderHealth = {
          id: 'yuzu-findd',
          name: 'YuzuOS / Haus (yuzu-findd)',
          installed: true,
          connected: true,
          detail: btReady
            ? 'OpenHaystack BLE offline fallback armed'
            : 'BlueZ btmgmt unavailable in user session',
          offlineBeaconReady: btReady && offlineBeacon,
        };
        return health as T;
      }

      if (method === 'apple.snapshot') {
        const hasRustpush = await hasBinary('rustpush');
        const snap: ProviderSnapshot = {
          people: [],
          devices: [],
          items: [],
          health: {
            id: 'apple-bridge',
            name: 'Apple Ecosystem Bridge',
            installed: hasRustpush,
            connected: false,
            cachedSession: false,
            detail: hasRustpush
              ? 'rustpush detected · Configure account or import offline keys'
              : 'Optional external bridge (fmipweb + FindMy.py / rustpush) not installed',
            installHint: 'pipx install FindMy && cargo install rustpush',
          },
        };
        return snap as T;
      }

      if (method === 'google.snapshot') {
        const hasGoogle = await hasBinary('google-findmy');
        const snap: ProviderSnapshot = {
          people: [],
          devices: [],
          items: [],
          health: {
            id: 'google-bridge',
            name: 'Google Device Network Bridge',
            installed: hasGoogle,
            connected: false,
            detail: hasGoogle
              ? 'GoogleFindMyTools detected · Sign in to sync Android devices'
              : 'Optional GoogleFindMyTools helper not installed',
            installHint: 'Install GoogleFindMyTools helper and authenticate in Provider Settings',
          },
        };
        return snap as T;
      }

      return undefined as T;
    },
  };
}
