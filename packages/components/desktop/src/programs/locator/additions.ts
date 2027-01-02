/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type {
  DeviceForm,
  ItemForm,
  LocatorDevice,
  LocatorEntity,
  LocatorItem,
  LocatorPerson,
} from './types.js';

/**
 * What a person writes down by hand. Where it is stays unknown until somebody has seen it: a made up
 * place would send them looking there.
 */
const newId = (kind: string): string => `${kind}-${crypto.randomUUID().slice(0, 8)}`;

export function newItem(name: string, form: ItemForm, publicKeyHex: string): LocatorItem {
  const key = publicKeyHex.trim();
  return {
    kind: 'item',
    id: newId('item'),
    provider: 'yuzu-findd',
    group: 'mine',
    name,
    form,
    online: false,
    updatedAt: Date.now(),
    sound: 'idle',
    lost: { active: false },
    notifyFound: false,
    notifyLeftBehind: false,
    ...(key
      ? {
          beacon: {
            enabled: true,
            publicKeyHex: key,
            offlineFallback: true,
            format: 'openhaystack' as const,
          },
        }
      : {}),
  };
}

export function newDevice(name: string, form: DeviceForm): LocatorDevice {
  return {
    kind: 'device',
    id: newId('dev'),
    provider: 'yuzu-findd',
    group: 'mine',
    name,
    model: '',
    form,
    online: false,
    updatedAt: Date.now(),
    sound: 'idle',
    lost: { active: false },
    notifyFound: false,
    notifyLeftBehind: false,
    canErase: false,
    canLock: false,
  };
}

export function newPerson(name: string, handle: string): LocatorPerson {
  const initials = name
    .split(/\s+/)
    .slice(0, 2)
    .map((word) => word[0]?.toUpperCase() ?? '')
    .join('');
  return {
    kind: 'person',
    id: newId('person'),
    provider: 'yuzu-findd',
    name,
    initials,
    avatarTone: 'accent',
    handle: handle.trim(),
    favorite: false,
    updatedAt: Date.now(),
    sharingWithMe: false,
    sharingMyLocation: true,
    notifyArrive: false,
    notifyLeave: false,
  };
}

const isEntity = (value: unknown): value is LocatorEntity =>
  typeof value === 'object' &&
  value !== null &&
  'id' in value &&
  typeof value.id === 'string' &&
  'name' in value &&
  typeof value.name === 'string' &&
  'kind' in value &&
  (value.kind === 'person' || value.kind === 'device' || value.kind === 'item');

/** What was added by hand and kept; anything else in the file is passed over. */
export const readAdded = (value: unknown): readonly LocatorEntity[] =>
  (Array.isArray(value) ? value : [])
    .filter(isEntity)
    .map((one) => (one.kind === 'person' ? one : { ...one, sound: 'idle' }));

/** Strips large inline data-URL avatars before persisting remote Locator cache snapshots. */
export const compactCached = (
  all: readonly LocatorEntity[],
  added: ReadonlySet<string>,
): readonly LocatorEntity[] =>
  all
    .filter((one) => !added.has(one.id))
    .map((one) =>
      one.kind === 'person' && one.avatarUrl?.startsWith('data:')
        ? { ...one, avatarUrl: undefined }
        : one,
    );

function normalizeDeviceName(name: string): string {
  return name
    .normalize('NFKD')
    .toLowerCase()
    .replace(/['’`\-_.,()]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function deviceRichness(device: LocatorDevice): number {
  let score = 0;
  if (device.provider === 'apple-bridge' || device.provider === 'google-bridge') score += 40;
  if (device.id.startsWith('yuzu-host-')) score += 50;
  if (device.coord) score += 20;
  if (device.imageUrl) score += 15;
  if (device.battery) score += 5;
  if (device.model) score += 4;
  if (device.online) score += 2;
  return score;
}

/**
 * Deduplicates devices reported by multiple providers (e.g., a Bluetooth-paired iPhone from
 * `yuzu-findd` and the same iPhone from Apple Find My) while preserving distinct devices from
 * the same provider. Keeps the richer record and inherits live BLE battery/online state if needed.
 */
export function deduplicateDevices(devices: readonly LocatorDevice[]): readonly LocatorDevice[] {
  const byKey = new Map<string, LocatorDevice[]>();
  const out: LocatorDevice[] = [];
  for (const device of devices) {
    const key = normalizeDeviceName(device.name);
    if (!key) {
      out.push(device);
      continue;
    }
    const existingList = byKey.get(key);
    const crossMatchIdx = existingList?.findIndex(
      (other) => other.provider !== device.provider && other.group === device.group,
    );
    if (existingList && crossMatchIdx !== undefined && crossMatchIdx >= 0) {
      const other = existingList[crossMatchIdx]!;
      const [winner, loser] =
        deviceRichness(device) >= deviceRichness(other) ? [device, other] : [other, device];
      const merged: LocatorDevice = {
        ...winner,
        online: winner.online || loser.online,
        ...(winner.battery ? {} : loser.battery ? { battery: loser.battery } : {}),
        ...(winner.coord ? {} : loser.coord ? { coord: loser.coord } : {}),
        ...(winner.place ? {} : loser.place ? { place: loser.place } : {}),
        ...(winner.imageUrl ? {} : loser.imageUrl ? { imageUrl: loser.imageUrl } : {}),
        updatedAt: Math.max(winner.updatedAt, loser.updatedAt),
      };
      existingList[crossMatchIdx] = merged;
      const outIdx = out.indexOf(other);
      if (outIdx >= 0) out[outIdx] = merged;
    } else {
      if (existingList) existingList.push(device);
      else byKey.set(key, [device]);
      out.push(device);
    }
  }
  return out;
}
