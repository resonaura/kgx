/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

/** What the panels of the menu bar show. A shell fills these from its services. */

export interface WifiNetwork {
  readonly id: string;
  readonly name: string;
  /** 0 to 100. */
  readonly strength: number;
  readonly connected?: boolean;
  readonly known?: boolean;
  readonly secure?: boolean;
  readonly hotspot?: boolean;
  readonly detail?: string;
}

export interface WifiState {
  readonly available: boolean;
  readonly enabled: boolean;
  readonly scanning?: boolean;
  readonly networks: readonly WifiNetwork[];
}

export interface BluetoothDevice {
  readonly id: string;
  readonly name: string;
  readonly connected?: boolean;
  readonly detail?: string;
  readonly kind?: 'audio' | 'keyboard' | 'phone' | 'computer' | 'other';
}

export interface BluetoothState {
  readonly available: boolean;
  readonly enabled: boolean;
  readonly devices: readonly BluetoothDevice[];
}

export interface SoundOutput {
  readonly id: string;
  readonly name: string;
  readonly selected?: boolean;
}

export interface SoundState {
  readonly available: boolean;
  /** 0 to 100. */
  readonly volume: number;
  readonly muted: boolean;
  readonly outputs: readonly SoundOutput[];
}

export interface BatteryState {
  readonly available: boolean;
  /** 0 to 100. */
  readonly level: number;
  readonly charging: boolean;
  readonly plugged: boolean;
  /** `undefined` where the computer has no such mode. */
  readonly lowPower?: boolean;
  /** One line about the time that is left, as the service says it. */
  readonly detail?: string;
  /** The same as a number, where it is known: until it is full, or until it is empty. */
  readonly minutes?: number;
}

export interface InputSource {
  readonly id: string;
  readonly name: string;
  /** Two letters for the menu bar. */
  readonly short: string;
  readonly selected?: boolean;
}

export interface DisplayState {
  /** 0 to 100, or `undefined` for a screen that does not tell. */
  readonly brightness?: number;
}

/** One entry for each name, with the best of its access points: connected, known, then strongest. */
export function mergeNetworks(networks: readonly WifiNetwork[]): readonly WifiNetwork[] {
  const weight = (network: WifiNetwork): number =>
    (network.connected ? 1000 : 0) + (network.known ? 500 : 0) + network.strength;
  const best = new Map<string, WifiNetwork>();
  for (const network of networks) {
    if (network.name.trim() === '') continue;
    const key = JSON.stringify([network.name, network.secure === true, network.hotspot === true]);
    const other = best.get(key);
    if (!other || weight(network) > weight(other)) best.set(key, network);
  }
  return [...best.values()].sort(
    (a, b) => weight(b) - weight(a) || a.name.localeCompare(b.name) || a.id.localeCompare(b.id),
  );
}
