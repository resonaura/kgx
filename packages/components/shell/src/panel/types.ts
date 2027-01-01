/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

/** What the panels of the menu bar show. A shell fills these from its services. */

/** How a network keeps strangers out. `wep` is broken and only there for old devices. */
export type WifiSecurity = 'none' | 'wep' | 'wpa2' | 'wpa2-wpa3' | 'wpa3' | 'enterprise' | 'owe';

export interface WifiNetwork {
  readonly id: string;
  readonly name: string;
  /** 0 to 100. */
  readonly strength: number;
  readonly connected?: boolean;
  readonly known?: boolean;
  readonly secure?: boolean;
  readonly security?: WifiSecurity;
  readonly hotspot?: boolean;
  readonly detail?: string;
}

/** Detailed radio & IP diagnostics shown when Option-clicking Wi-Fi in the menu bar. */
export interface WifiDiagnostics {
  readonly interfaceName?: string;
  readonly ip?: string;
  readonly router?: string;
  readonly macAddress?: string;
  readonly bssid?: string;
  readonly channel?: string;
  readonly countryCode?: string;
  /** Signal strength in dBm (e.g. `-47`). */
  readonly rssi?: number;
  /** Noise floor in dBm (e.g. `-92`). */
  readonly noise?: number;
  /** Transmit rate in Mb/s (e.g. `700`). */
  readonly txRate?: number;
  /** PHY standard (e.g. `802.11ax`). */
  readonly phyMode?: string;
  readonly mcsIndex?: number;
  readonly nss?: number;
  readonly logging?: boolean;
}

export interface WifiState {
  readonly available: boolean;
  readonly enabled: boolean;
  readonly scanning?: boolean;
  readonly networks: readonly WifiNetwork[];
  /** Networks that the computer remembers, also those that are not near. */
  readonly saved?: readonly SavedWifi[];
  /** The address of the device itself. */
  readonly address?: string;
  /** The cable that the computer is on the network by. */
  readonly cable?: CableLink;
  /** A network that waits for its password. */
  readonly asking?: { readonly network: WifiNetwork; readonly wrong: boolean };
  /** Detailed connection & interface diagnostics shown on Option-click. */
  readonly diagnostics?: WifiDiagnostics;
}

export interface CableLink {
  /** What the system calls the device, as `enp3s0`. */
  readonly name: string;
  /** In megabits a second. */
  readonly speed?: number;
  readonly address?: string;
  readonly ip?: string;
  readonly router?: string;
  readonly dns?: readonly string[];
}

export interface SavedWifi {
  readonly name: string;
  readonly security: WifiSecurity;
  readonly autoJoin: boolean;
}

/** What a device is. `audio` is one that plays sound, and does not say how. */
export type DeviceKind =
  | 'audio'
  | 'headphones'
  | 'earbuds'
  | 'speaker'
  | 'keyboard'
  | 'mouse'
  | 'trackpad'
  | 'gamepad'
  | 'phone'
  | 'computer'
  | 'watch'
  | 'other';

export interface Charge {
  /** 0 to 100. */
  readonly level: number;
  readonly charging?: boolean;
}

/** How full a device is, in each of its parts that tells. */
export interface DeviceCharge {
  readonly whole?: Charge;
  readonly left?: Charge;
  readonly right?: Charge;
  readonly case?: Charge;
}

/** One thing that a device lets a person set, as the device itself says that it is now. */
export type DeviceSetting =
  | { readonly id: string; readonly kind: 'switch'; readonly value: boolean }
  | {
      readonly id: string;
      readonly kind: 'choice';
      readonly value: string;
      readonly options: readonly string[];
    }
  | {
      readonly id: string;
      readonly kind: 'level';
      readonly value: number;
      readonly min: number;
      readonly max: number;
    };

export interface BluetoothDevice {
  readonly id: string;
  readonly name: string;
  readonly connected?: boolean;
  readonly detail?: string;
  readonly kind?: DeviceKind;
  readonly charge?: DeviceCharge;
  readonly maker?: string;
  readonly model?: string;
  /** What the maker calls the software in it. */
  readonly version?: string;
  readonly address?: string;
  /** It is being connected or paired now. */
  readonly busy?: boolean;
  readonly settings?: readonly DeviceSetting[];
}

/** What a device wants of the person before it is paired. */
export interface PairQuestion {
  readonly device: string;
  /**
   * - `allow`: whether it may at all
   * - `compare`: whether it shows the same code
   * - `show`: the code is to be typed on the device
   * - `enter`: the code that the device has is to be typed here
   */
  readonly kind: 'allow' | 'compare' | 'show' | 'enter';
  readonly code?: string;
}

export interface BluetoothState {
  readonly available: boolean;
  readonly enabled: boolean;
  readonly devices: readonly BluetoothDevice[];
  /** Devices that are near and not paired. */
  readonly nearby?: readonly BluetoothDevice[];
  readonly searching?: boolean;
  /** The name that others find this computer by, while they can. */
  readonly visible?: string;
  readonly asking?: PairQuestion;
  /** Local adapter diagnostics shown on Option-click. */
  readonly adapterName?: string;
  readonly address?: string;
  readonly version?: string;
  readonly discoverable?: boolean;
}

export interface SoundOutput {
  readonly id: string;
  readonly name: string;
  readonly selected?: boolean;
  /** End-to-end output latency in milliseconds used for automatic A/V and multi-room sync. */
  readonly latencyMs?: number;
  /** Transport class when known (wired, AirPlay, Google Cast, Bluetooth, virtual). */
  readonly transport?: 'wired' | 'airplay' | 'cast' | 'bluetooth' | 'virtual';
  /** Active wireless codec when reported by the audio server (e.g. `aac`, `ldac`, `lc3`). */
  readonly codec?: string;
  /** How `latencyMs` was obtained (`reported` by hardware/protocol, `profile` default, or `calibrated`). */
  readonly latencySource?: 'reported' | 'profile' | 'calibrated';
}

export interface SoundInput {
  readonly id: string;
  readonly name: string;
  readonly selected?: boolean;
  readonly kind?: 'builtin' | 'usb' | 'bluetooth' | 'virtual';
}

export interface SoundState {
  readonly available: boolean;
  /** 0 to 100. */
  readonly volume: number;
  readonly muted: boolean;
  readonly outputs: readonly SoundOutput[];
  /** Audio input devices shown when Option-clicking Sound in the menu bar. */
  readonly inputs?: readonly SoundInput[];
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
  /** Battery health diagnostics shown on Option-click. */
  readonly condition?: string;
  /** Maximum capacity percentage (0 to 100). */
  readonly health?: number;
  readonly cycles?: number;
  /** Live power rate in watts. */
  readonly watts?: number;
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
  /** 0 to 100 keyboard backlight level, or `undefined` when unavailable. */
  readonly keyboardBrightness?: number;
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
