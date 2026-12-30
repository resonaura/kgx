/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { StorePort } from '@kgx/desktop';
import type { BluetoothDevice } from '@kgx/shell';
import type { GeoCoord, LocatorDevice } from '@kgx/desktop/programs';
import { fields, number, text } from '../bus.js';

/** Where and when a device was last beside this computer. */
interface Sighting {
  readonly coord: GeoCoord;
  readonly at: number;
}

function readSightings(saved: string | null, report: (error: unknown) => void) {
  const seen = new Map<string, Sighting>();
  if (saved === null) return seen;
  let kept: unknown;
  try {
    kept = JSON.parse(saved);
  } catch (error) {
    report(error);
    return seen;
  }
  for (const [id, value] of Object.entries(fields(kept))) {
    const { lat, lon, accuracyM, at } = fields(value);
    if (typeof lat !== 'number' || typeof lon !== 'number') continue;
    seen.set(id, { coord: { lat, lon, accuracyM: number(accuracyM) }, at: number(at) });
  }
  return seen;
}

const FORMS: Partial<Record<NonNullable<BluetoothDevice['kind']>, LocatorDevice['form']>> = {
  audio: 'headphones',
  headphones: 'headphones',
  earbuds: 'headphones',
  phone: 'phone',
  computer: 'laptop',
  watch: 'watch',
};

/** Paired devices: where they are while connected, and where they were seen last after that. */
export function createSightings(store: StorePort, report: (error: unknown) => void) {
  const seen = readSightings(store.load(), report);
  return {
    list: (
      devices: readonly BluetoothDevice[],
      here: GeoCoord | undefined,
      now = Date.now(),
    ): readonly LocatorDevice[] => {
      let changed = false;
      for (const { id, connected } of devices) {
        if (!connected || !here) continue;
        seen.set(id, { coord: here, at: now });
        changed = true;
      }
      if (changed)
        store.save(
          JSON.stringify(
            Object.fromEntries([...seen].map(([id, { coord, at }]) => [id, { ...coord, at }])),
          ),
        );
      return devices.map((device) => {
        const { id, name, kind, connected = false, charge } = device;
        const last = seen.get(id);
        const full = charge?.whole ?? charge?.left ?? charge?.right;
        return {
          kind: 'device',
          id,
          provider: 'yuzu-findd',
          group: 'mine',
          name,
          model: [text(device.maker), text(device.model)].filter(Boolean).join(' '),
          form: (kind && FORMS[kind]) ?? 'accessory',
          online: connected,
          ...(full
            ? { battery: { level: full.level, charging: full.charging === true, source: 'ble' } }
            : {}),
          ...(last ? { coord: last.coord } : {}),
          updatedAt: last?.at ?? 0,
          sound: 'idle',
          lost: { active: false },
          notifyFound: false,
          notifyLeftBehind: false,
          canErase: false,
          canLock: false,
        };
      });
    },
  };
}
