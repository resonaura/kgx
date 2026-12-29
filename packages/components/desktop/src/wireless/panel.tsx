/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import type { ColorValue } from '@kgx/ir';
import { EthernetIcon, WifiIcon, WifiPanel, type WifiState } from '@kgx/shell';
import { usePort, useShell, useShellSelector } from '../view/context.js';
import { isLegacy } from './wifi.js';

/** How the computer is on the network now: by cable, or how near the wireless one is. */
export function NetworkGlyph({
  wifi,
  size,
  color,
}: {
  readonly wifi: WifiState;
  readonly size: number;
  readonly color?: ColorValue;
}) {
  if (wifi.cable) return <EthernetIcon size={Math.round(size * 0.6)} color={color} />;
  const strength = wifi.networks.find(({ connected }) => connected)?.strength ?? 0;
  return (
    <WifiIcon
      off={!wifi.enabled}
      strength={wifi.enabled ? strength : 0}
      size={size}
      color={color}
    />
  );
}

export function NetworkPanel({ onSettings }: { readonly onSettings?: () => void }) {
  const port = useShell().ports.wifi;
  const wifi = usePort(port);
  const legacy = useShellSelector(({ wishes }) => wishes.wifi.legacy);
  const state = React.useMemo(
    () => ({
      ...wifi,
      networks: legacy
        ? wifi.networks
        : wifi.networks.filter((network) => network.connected || !isLegacy(network)),
    }),
    [wifi, legacy],
  );
  return (
    <WifiPanel
      state={state}
      onToggle={port.enable}
      onSelect={({ id }) => port.connect(id)}
      onSettings={onSettings}
    />
  );
}
