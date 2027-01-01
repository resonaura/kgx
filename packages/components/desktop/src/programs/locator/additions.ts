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
