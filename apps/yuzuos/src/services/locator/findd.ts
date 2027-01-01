/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { execFile } from 'node:child_process';
import { mkdir, readdir, readFile, writeFile } from 'node:fs/promises';
import { homedir, hostname } from 'node:os';
import { dirname, join } from 'node:path';
import { promisify } from 'node:util';
import type { StorePort } from '@kgx/desktop';
import type { BluetoothDevice } from '@kgx/shell';
import type {
  BatteryState,
  FinddRpcClient,
  GeoCoord,
  LocatorDevice,
  LostModeConfig,
  ProviderHealth,
  ProviderSnapshot,
} from '@kgx/desktop/programs';
import { nearStations, placeBy } from './place.js';
import { createSightings } from './seen.js';
import { createCaller } from './sound.js';

const execFileAsync = promisify(execFile);
const SUPPLIES = '/sys/class/power_supply';
const DMI = '/sys/devices/virtual/dmi/id';
/** Notebooks of every sort, by the numbers of the SMBIOS standard. */
const LAPTOPS = new Set(['8', '9', '10', '14', '31', '32']);

function lostBannerPath(): string {
  const base = process.env.XDG_STATE_HOME?.trim() || join(homedir(), '.local/state');
  return join(base, 'yuzuos', 'lost-mode.json');
}

/** Engages OpenHaystack-compatible BLE advertising fallback via `btmgmt` when offline/lost. */
async function triggerOfflineBeacon(
  active: boolean,
  report: (error: unknown) => void,
): Promise<boolean> {
  if (process.platform !== 'linux') return false;
  try {
    await execFileAsync('btmgmt', ['advertising', active ? 'on' : 'off'], { timeout: 3000 });
    return true;
  } catch (err) {
    report(`yuzu-findd BLE beacon: ${String(err)}`);
    return false;
  }
}

async function lineOf(file: string): Promise<string> {
  try {
    return (await readFile(file, 'utf8')).trim();
  } catch {
    // Not every computer has every one of these files, and that is an answer too.
    return '';
  }
}

export async function readBattery(folder = SUPPLIES): Promise<BatteryState | undefined> {
  let supplies: readonly string[];
  try {
    supplies = await readdir(folder);
  } catch {
    // A computer without the folder has no battery.
    return undefined;
  }
  const battery = supplies.find((name) => name.startsWith('BAT'));
  if (battery === undefined) return undefined;
  const level = Number(await lineOf(`${folder}/${battery}/capacity`));
  const status = await lineOf(`${folder}/${battery}/status`);
  return {
    level: Math.max(0, Math.min(100, Math.round(level) || 0)),
    charging: status === 'Charging',
    source: 'system',
  };
}

export interface LocatorParts {
  /** Paired devices, as Bluetooth has them now. */
  readonly devices: () => readonly BluetoothDevice[];
  /** Keeps where they were seen. */
  readonly store: StorePort;
  readonly report: (error: unknown) => void;
}

/** Answers the program for this computer. What it cannot do it does not offer. */
export function createLinuxFinddRpc({ devices, store, report }: LocatorParts): FinddRpcClient {
  const id = `yuzu-host-${hostname()}`;
  const sightings = createSightings(store, report);
  const caller = createCaller(report);
  let here: GeoCoord | undefined;
  let lostState: LostModeConfig = { active: false };
  let offlineBeaconEnabled = true;

  const snapshot = async (): Promise<ProviderSnapshot> => {
    try {
      const next = await placeBy(await nearStations());
      if (next) here = next;
      else if (offlineBeaconEnabled) void triggerOfflineBeacon(true, report);
    } catch (error) {
      report(error);
      if (offlineBeaconEnabled) void triggerOfflineBeacon(true, report);
    }
    const [battery, model, chassis] = await Promise.all([
      readBattery(),
      lineOf(`${DMI}/product_name`),
      lineOf(`${DMI}/chassis_type`),
    ]);
    const own: LocatorDevice = {
      kind: 'device',
      id,
      provider: 'yuzu-findd',
      group: 'mine',
      name: hostname(),
      model,
      form: LAPTOPS.has(chassis) || battery ? 'laptop' : 'desktop',
      online: true,
      ...(battery ? { battery } : {}),
      ...(here ? { coord: here } : {}),
      updatedAt: Date.now(),
      sound: 'idle',
      lost: lostState,
      notifyFound: false,
      notifyLeftBehind: false,
      canErase: false,
      canLock: true,
    };
    return {
      people: [],
      devices: [own, ...sightings.list(devices(), here)],
      items: [],
      me: { deviceName: hostname(), ...(here ? { coord: here } : {}) },
      health: { ...network('yuzu-findd', true), offlineBeaconReady: offlineBeaconEnabled },
    };
  };

  const answer = async (
    method: string,
    params: Readonly<Record<string, unknown>>,
  ): Promise<unknown> => {
    const own = params.entityId === id;
    if (method === 'locator.snapshot') return snapshot();
    if (method === 'locator.playSound') {
      if (!own) return { state: 'pending' };
      await caller.play();
      return { state: 'playing' };
    }
    if (method === 'locator.stopSound') return caller.stop();
    if (method === 'locator.setLostMode') {
      const active = params.active === true;
      const phone = typeof params.phone === 'string' ? params.phone : undefined;
      const message = typeof params.message === 'string' ? params.message : undefined;
      lostState = {
        active,
        ...(phone ? { phone } : {}),
        ...(message ? { message } : {}),
        ...(active ? { lockedAt: Date.now() } : {}),
      };
      const bannerPath = lostBannerPath();
      await mkdir(dirname(bannerPath), { recursive: true, mode: 0o700 });
      await writeFile(bannerPath, JSON.stringify(lostState, null, 2), { mode: 0o600 });
      if (active) {
        await execFileAsync('loginctl', ['lock-session'], { timeout: 3000 }).catch((err) =>
          report(`loginctl lock-session: ${String(err)}`),
        );
        if (offlineBeaconEnabled) await triggerOfflineBeacon(true, report);
      } else {
        await triggerOfflineBeacon(false, report);
      }
      return { ok: true, lost: lostState };
    }
    if (method === 'locator.configure') {
      if (typeof params.offlineBeacon === 'boolean') {
        offlineBeaconEnabled = params.offlineBeacon;
        await triggerOfflineBeacon(offlineBeaconEnabled && lostState.active, report);
      }
      return { ...network('yuzu-findd', true), offlineBeaconReady: offlineBeaconEnabled };
    }
    if (method === 'google.snapshot') return empty('google-bridge');
    throw new Error(`The Locator of this computer has no ${method}`);
  };
  return {
    // The contract of the program names the answer to each of its questions.
    call: async <T>(method: string, params = {}): Promise<T> => (await answer(method, params)) as T,
    close: caller.stop,
  };
}

const network = (id: ProviderHealth['id'], connected: boolean): ProviderHealth => ({
  id,
  name: id,
  installed: connected,
  connected,
  detail: '',
});
/** Nothing here speaks with their networks yet, and it says so. */
const empty = (id: ProviderHealth['id']): ProviderSnapshot => ({
  people: [],
  devices: [],
  items: [],
  health: network(id, false),
});
