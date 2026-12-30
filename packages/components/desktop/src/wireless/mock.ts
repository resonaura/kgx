/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { CableLink, SavedWifi, WifiDiagnostics, WifiNetwork, WifiState } from '@kgx/shell';
import type { WifiPort } from '../core/ports.js';
import { createValue } from '../core/value.js';
import { passwordFits, type WifiAddress, type WifiJoin } from './wifi.js';

const NEAR: readonly WifiNetwork[] = [
  { id: 'home', name: 'Home', strength: 86, known: true, connected: true, security: 'wpa3' },
  { id: 'work', name: 'Workshop', strength: 52, known: true, security: 'wpa2-wpa3' },
  { id: 'cafe', name: 'Corner Cafe', strength: 34, security: 'none' },
  { id: 'library', name: 'Library', strength: 61, security: 'wpa2' },
  { id: 'printer', name: 'Old Printer', strength: 28, security: 'wep' },
  { id: 'phone', name: 'Phone', strength: 70, hotspot: true, security: 'wpa3' },
];
const NETWORKS = NEAR.map((network) => ({ ...network, secure: network.security !== 'none' }));

const SAVED: readonly SavedWifi[] = [
  { name: 'Home', security: 'wpa3', autoJoin: true },
  { name: 'Workshop', security: 'wpa2-wpa3', autoJoin: true },
  { name: 'Grandparents', security: 'wpa2', autoJoin: true },
];
const SCAN_MS = 1800;
const JOIN_MS = 700;

/** Addresses that belong to nobody: the second digit says that they are made up. */
const ADDRESS = '02:00:5e:10:00:01';
const CABLE: CableLink = {
  name: 'demo0',
  speed: 1000,
  address: '02:00:5e:10:00:02',
  ip: '192.0.2.25',
  router: '192.0.2.1',
  dns: ['192.0.2.1'],
};
const addressOf = (name: string, turn: number): string => {
  let sum = turn * 7919;
  for (const letter of name) sum = (sum * 31 + (letter.codePointAt(0) ?? 0)) % 0xffffff;
  const digits = sum.toString(16).padStart(6, '0');
  return `06:00:5e:${digits.slice(0, 2)}:${digits.slice(2, 4)}:${digits.slice(4)}`;
};

const diagnosticsFor = (
  network: WifiNetwork | undefined,
  turn: number,
  mode: WifiAddress = 'fixed',
): WifiDiagnostics => {
  if (!network) return { interfaceName: 'en0' };
  const macAddress =
    mode === 'off' ? ADDRESS : addressOf(network.name, mode === 'rotating' ? turn : 0);
  const rssi = Math.round(-98 + network.strength * 0.59);
  const txRate = Math.max(54, Math.round(network.strength * 8.1));
  return {
    interfaceName: 'en0',
    ip: '192.0.2.24',
    router: '192.0.2.1',
    macAddress,
    bssid: addressOf(`bssid:${network.name}`, 0),
    channel: network.strength >= 60 ? 'DFS, 60 (5 GHz, 80 MHz)' : '11 (2.4 GHz, 20 MHz)',
    countryCode: 'CA',
    rssi,
    noise: -92,
    txRate,
    phyMode: network.strength >= 60 ? '802.11ax' : '802.11ac',
    mcsIndex: network.strength >= 75 ? 6 : 4,
    nss: 2,
  };
};

/** A Wi-Fi that only looks like one: networks, passwords and addresses are made up. */
export function createMockWifi(cable = false): WifiPort {
  const initialActive = NETWORKS.find(({ connected }) => connected);
  const state = createValue<WifiState>({
    available: true,
    enabled: true,
    networks: NETWORKS,
    saved: SAVED,
    address: ADDRESS,
    diagnostics: diagnosticsFor(initialActive, 0),
    ...(cable ? { cable: CABLE } : {}),
  });
  const passwords = new Map(SAVED.map(({ name }) => [name, 'only-a-demo']));
  const privacy = new Map<string, WifiAddress>();
  let turn = 0;
  let scan: ReturnType<typeof setTimeout> | undefined;

  const enter = (name: string): void => {
    turn += 1;
    state.set(({ asking: _asked, ...now }) => {
      const networks = now.networks.map((network) => ({
        ...network,
        connected: network.name === name,
        known: network.known === true || network.name === name,
      }));
      const active = networks.find(({ connected }) => connected);
      return {
        ...now,
        networks,
        diagnostics: diagnosticsFor(
          active,
          turn,
          active ? (privacy.get(active.name) ?? 'fixed') : 'fixed',
        ),
      };
    });
  };
  const save = ({ name, security }: Pick<SavedWifi, 'name' | 'security'>): void =>
    state.set((now) => ({
      ...now,
      saved: [
        ...(now.saved ?? []).filter((one) => one.name !== name),
        { name, security, autoJoin: true },
      ],
    }));
  const change = (name: string, to: (network: SavedWifi) => readonly SavedWifi[]): void =>
    state.set((now) => ({
      ...now,
      saved: now.saved?.flatMap((one) => (one.name === name ? to(one) : [one])),
    }));

  const join = async (wanted: WifiJoin): Promise<void> => {
    await new Promise((resolve) => setTimeout(resolve, JOIN_MS));
    if (!passwordFits(wanted.security, wanted.password ?? ''))
      throw new Error('The password does not fit');
    if (!state.state().networks.some(({ name }) => name === wanted.name)) {
      const { name, security } = wanted;
      const secure = security !== 'none';
      const network = { id: `added-${name}`, name, security, secure, strength: 58 };
      state.set((now) => ({ ...now, networks: [...now.networks, network] }));
    }
    if (wanted.password) passwords.set(wanted.name, wanted.password);
    save(wanted);
    enter(wanted.name);
  };

  return {
    ...state,
    enable: (enabled) =>
      state.set((now) => ({
        ...now,
        enabled,
        diagnostics: enabled
          ? diagnosticsFor(
              now.networks.find(({ connected }) => connected),
              turn,
            )
          : { interfaceName: 'en0' },
      })),
    connect: (id) => {
      const network = state.state().networks.find((one) => one.id === id);
      if (!network || network.connected) return;
      if (network.secure && !network.known) {
        state.set((now) => ({ ...now, asking: { network, wrong: false } }));
        return;
      }
      if (!network.known) save({ name: network.name, security: network.security ?? 'none' });
      enter(network.name);
    },
    more: {
      scan: () => {
        clearTimeout(scan);
        state.set((now) => ({ ...now, scanning: true }));
        scan = setTimeout(() => state.set(({ scanning: _scanning, ...now }) => now), SCAN_MS);
      },
      join,
      dismiss: () => state.set(({ asking: _asked, ...now }) => now),
      leave: () => enter(''),
      forget: async (name) => {
        change(name, () => []);
        passwords.delete(name);
        state.set((now) => ({
          ...now,
          networks: now.networks.map((network) =>
            network.name === name ? { ...network, known: false, connected: false } : network,
          ),
        }));
      },
      setAutoJoin: async (name, autoJoin) => change(name, (one) => [{ ...one, autoJoin }]),
      password: async (name) => passwords.get(name),
      details: async (name) => {
        const mode = privacy.get(name) ?? 'fixed';
        const on = state.state().networks.some((one) => one.name === name && one.connected);
        const address = mode === 'off' ? ADDRESS : addressOf(name, mode === 'rotating' ? turn : 0);
        return {
          privacy: mode,
          address,
          ...(on ? { ip: '192.0.2.24', router: '192.0.2.1', dns: ['192.0.2.1'] } : {}),
        };
      },
      setPrivacy: async (name, mode) => void privacy.set(name, mode),
    },
  };
}
