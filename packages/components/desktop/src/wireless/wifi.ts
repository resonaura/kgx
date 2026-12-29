/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import {
  mergeNetworks,
  type SavedWifi,
  type WifiNetwork,
  type WifiSecurity,
  type WifiState,
} from '@kgx/shell';

/** The address that a network sees: the real one, one of its own, or a new one each time. */
export const WIFI_ADDRESSES = ['off', 'fixed', 'rotating'] as const;
export type WifiAddress = (typeof WIFI_ADDRESSES)[number];

/** What a person may choose for a network that is typed in by name. */
export const WIFI_SECURITIES: readonly WifiSecurity[] = ['none', 'wpa2-wpa3', 'wpa2', 'wpa3'];

/** The shortest and the longest password that WPA has. */
export const passwordFits = (security: WifiSecurity, password: string): boolean =>
  security === 'none' ||
  security === 'owe' ||
  (security === 'wpa3' ? password.length > 0 : password.length >= 8 && password.length <= 64);

export interface WifiJoin {
  readonly name: string;
  readonly security: WifiSecurity;
  readonly password?: string;
  /** The network does not tell its name, so the computer has to call it. */
  readonly hidden?: boolean;
}

export interface WifiDetails {
  readonly privacy: WifiAddress;
  /** What the network sees now, while the computer is in it. */
  readonly address?: string;
  readonly ip?: string;
  readonly router?: string;
  readonly dns?: readonly string[];
}

export interface WifiMore {
  /** Looks for networks once. */
  readonly scan: () => void;
  /** Fails when the network does not take the computer in. */
  readonly join: (wanted: WifiJoin) => Promise<void>;
  /** Forgets that a password was asked for. */
  readonly dismiss: () => void;
  readonly leave: () => void;
  readonly forget: (name: string) => Promise<void>;
  readonly setAutoJoin: (name: string, on: boolean) => Promise<void>;
  readonly password: (name: string) => Promise<string | undefined>;
  readonly details: (name: string) => Promise<WifiDetails>;
  readonly setPrivacy: (name: string, privacy: WifiAddress) => Promise<void>;
}

export const ASK_NETWORKS = ['off', 'notify', 'ask'] as const;
export const ASK_HOTSPOTS = ['never', 'ask', 'automatic'] as const;

/** What to do where no known network is near. */
export interface WifiWishes {
  readonly networks: (typeof ASK_NETWORKS)[number];
  readonly hotspots: (typeof ASK_HOTSPOTS)[number];
  /** Networks with protection that is broken are shown too. */
  readonly legacy: boolean;
}

export const WIFI_WISHES: WifiWishes = { networks: 'notify', hotspots: 'ask', legacy: false };

export function readWifiWishes(value: unknown, or: WifiWishes): WifiWishes {
  if (typeof value !== 'object' || value === null) return or;
  const { networks, hotspots, legacy }: Readonly<Record<string, unknown>> = Object.fromEntries(
    Object.entries(value),
  );
  return {
    networks: ASK_NETWORKS.find((one) => one === networks) ?? or.networks,
    hotspots: ASK_HOTSPOTS.find((one) => one === hotspots) ?? or.hotspots,
    legacy: typeof legacy === 'boolean' ? legacy : or.legacy,
  };
}

export const isLegacy = ({ security }: Pick<WifiNetwork, 'security'>): boolean =>
  security === 'wep';

export interface SortedNetworks {
  readonly connected?: WifiNetwork;
  readonly hotspots: readonly WifiNetwork[];
  readonly known: readonly WifiNetwork[];
  readonly others: readonly WifiNetwork[];
}

export function sortNetworks(state: WifiState, legacy: boolean): SortedNetworks {
  const all = mergeNetworks(state.networks).filter(
    (network) => legacy || network.connected || !isLegacy(network),
  );
  const isKnown = ({ known, connected }: WifiNetwork) => known === true || connected === true;
  const connected = all.find((network) => network.connected);
  return {
    ...(connected ? { connected } : {}),
    hotspots: all.filter(({ hotspot }) => hotspot),
    known: all.filter((network) => !network.hotspot && isKnown(network)),
    others: all.filter((network) => !network.hotspot && !isKnown(network)),
  };
}

/** What the computer can do by itself now, where it is on no network and knows none that is near. */
export type WifiOffer =
  | { readonly kind: 'join'; readonly network: WifiNetwork }
  | { readonly kind: 'ask' | 'notify'; readonly networks: readonly WifiNetwork[] };

export function offerOf(state: WifiState, wishes: WifiWishes): WifiOffer | null {
  if (state.cable || !state.available || !state.enabled || state.asking || state.scanning)
    return null;
  const { connected, known, hotspots, others } = sortNetworks(state, false);
  if (connected || known.some((network) => joinsAlone(state.saved, network.name))) return null;
  const [phone] = [...hotspots].sort((a, b) => b.strength - a.strength);
  if (phone && wishes.hotspots === 'automatic' && phone.known)
    return { kind: 'join', network: phone };
  if (phone && wishes.hotspots !== 'never') return { kind: 'ask', networks: [phone] };
  if (others.length === 0 || wishes.networks === 'off') return null;
  return { kind: wishes.networks, networks: others };
}

const joinsAlone = (saved: readonly SavedWifi[] | undefined, name: string): boolean =>
  saved?.find((network) => network.name === name)?.autoJoin !== false;
