/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

/** How NetworkManager writes what the shell says about a network, and the other way round. */

import type { WifiAddress, WifiJoin } from '@kgx/desktop';
import type { WifiSecurity } from '@kgx/shell';
import { Variant } from '@kgx/platform-desktop';
import { fields, number, text, type Properties } from '../bus.js';

export const WIRELESS = '802-11-wireless';
export const PROTECTION = '802-11-wireless-security';

/** Settings as the bus has them: groups of values that know their types. */
export type RawSettings = ReadonlyMap<string, ReadonlyMap<string, Variant>>;

export const nameOf = (ssid: unknown): string =>
  Array.isArray(ssid) ? Buffer.from(ssid.map(number)).toString('utf8') : '';

/** Bits of `NM80211ApSecurityFlags`. */
const KEY = { psk: 0x100, enterprise: 0x200, sae: 0x400, owe: 0x800, suiteB: 0x2000 } as const;
/** `NM_802_11_AP_FLAGS_PRIVACY`: something is encrypted, and without WPA that is WEP. */
const PRIVATE = 0x1;

export function securityOf(point: Properties): WifiSecurity {
  const keys = number(point.WpaFlags) | number(point.RsnFlags);
  if (keys & (KEY.enterprise | KEY.suiteB)) return 'enterprise';
  if (keys & KEY.sae) return keys & KEY.psk ? 'wpa2-wpa3' : 'wpa3';
  if (keys & KEY.owe) return 'owe';
  if (keys !== 0) return 'wpa2';
  return number(point.Flags) & PRIVATE ? 'wep' : 'none';
}

/** The protection of a network that is saved. */
export function savedSecurity(settings: Properties): WifiSecurity {
  const manage = text(fields(settings[PROTECTION])['key-mgmt']);
  if (manage === '') return 'none';
  if (manage === 'none' || manage === 'ieee8021x') return 'wep';
  if (manage.startsWith('wpa-eap')) return 'enterprise';
  return manage === 'sae' ? 'wpa3' : manage === 'owe' ? 'owe' : 'wpa2';
}

const group = (values: Readonly<Record<string, Variant>>): ReadonlyMap<string, Variant> =>
  new Map(Object.entries(values));

/** Settings of a new network. The service fills in what is not here. */
export function settingsOf({ name, security, password, hidden }: WifiJoin): RawSettings {
  const all = new Map([
    ['connection', group({ id: new Variant('s', name), type: new Variant('s', WIRELESS) })],
    [
      WIRELESS,
      group({
        ssid: new Variant('ay', [...Buffer.from(name)]),
        ...(hidden ? { hidden: new Variant('b', true) } : {}),
      }),
    ],
  ]);
  if (security === 'none') return all;
  if (security === 'enterprise' || security === 'wep')
    throw new Error(`A network with ${security} cannot be added here.`);
  // `wpa-psk` also joins by WPA3 where the network has both.
  const manage = security === 'wpa3' ? 'sae' : security === 'owe' ? 'owe' : 'wpa-psk';
  return all.set(
    PROTECTION,
    group({
      'key-mgmt': new Variant('s', manage),
      ...(password && security !== 'owe' ? { psk: new Variant('s', password) } : {}),
    }),
  );
}

/** The same settings with other values in one group. A value that is `null` goes. */
export function changed(
  settings: RawSettings,
  name: string,
  values: Readonly<Record<string, Variant | null>>,
): RawSettings {
  const next = new Map(settings.get(name));
  for (const [key, value] of Object.entries(values)) {
    if (value) next.set(key, value);
    else next.delete(key);
  }
  return new Map(settings).set(name, next);
}

const ADDRESSES: Readonly<Record<WifiAddress, string>> = {
  off: 'permanent',
  fixed: 'stable',
  rotating: 'random',
};

export const withAddress = (settings: RawSettings, privacy: WifiAddress): RawSettings =>
  changed(settings, WIRELESS, {
    'assigned-mac-address': new Variant('s', ADDRESSES[privacy]),
    // The older name of the same setting would win over the new one.
    'cloned-mac-address': null,
  });

export function addressOf(settings: Properties): WifiAddress {
  const given = text(fields(settings[WIRELESS])['assigned-mac-address']);
  return given === 'random' ? 'rotating' : given.startsWith('stable') ? 'fixed' : 'off';
}

export const withAutoJoin = (settings: RawSettings, on: boolean): RawSettings =>
  changed(settings, 'connection', { autoconnect: new Variant('b', on) });
