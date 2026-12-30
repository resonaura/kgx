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

function formatWifiReport(wifi: WifiState): string {
  const active = wifi.networks.find(({ connected }) => connected);
  const diag = wifi.diagnostics;
  return [
    `Interface Name: ${diag?.interfaceName ?? 'unknown'}`,
    wifi.address ? `Hardware Address: ${wifi.address}` : undefined,
    active ? `Network: ${active.name}` : 'Network: Not Connected',
    diag?.ip ? `IP Address: ${diag.ip}` : undefined,
    diag?.router ? `Router: ${diag.router}` : undefined,
    diag?.bssid ? `BSSID: ${diag.bssid}` : undefined,
    diag?.channel ? `Channel: ${diag.channel}` : undefined,
    diag?.countryCode ? `Country Code: ${diag.countryCode}` : undefined,
    diag?.rssi !== undefined ? `RSSI: ${diag.rssi} dBm` : undefined,
    diag?.noise !== undefined ? `Noise: ${diag.noise} dBm` : undefined,
    diag?.txRate !== undefined ? `Tx Rate: ${diag.txRate} Mb/s` : undefined,
    diag?.phyMode ? `PHY Mode: ${diag.phyMode}` : undefined,
  ]
    .filter((line): line is string => line !== undefined)
    .join('\n');
}

export function NetworkPanel({
  diagnostic = false,
  onSettings,
}: {
  readonly diagnostic?: boolean;
  readonly onSettings?: () => void;
}) {
  const shell = useShell();
  const port = shell.ports.wifi;
  const wifi = usePort(port);
  const legacy = useShellSelector(({ wishes }) => wishes.wifi.legacy);
  const [logging, setLogging] = React.useState(wifi.diagnostics?.logging === true);
  const [copied, setCopied] = React.useState(false);
  const state = React.useMemo(
    () => ({
      ...wifi,
      ...(wifi.diagnostics || diagnostic ? { diagnostics: { ...wifi.diagnostics, logging } } : {}),
      networks: legacy
        ? wifi.networks
        : wifi.networks.filter((network) => network.connected || !isLegacy(network)),
    }),
    [wifi, legacy, diagnostic, logging],
  );
  const copyReport = React.useCallback(() => {
    const text = formatWifiReport(state);
    shell.ports.clipboard?.record({ kind: 'text', text, sourceApp: 'Wi-Fi Diagnostics' });
    if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
      void navigator.clipboard.writeText(text).catch(() => undefined);
    }
    setCopied(true);
    setTimeout(() => setCopied(false), 2200);
  }, [shell.ports.clipboard, state]);
  return (
    <WifiPanel
      state={state}
      diagnostic={diagnostic}
      onToggle={port.enable}
      onSelect={({ id }) => port.connect(id)}
      onToggleLogging={diagnostic ? () => setLogging((on) => !on) : undefined}
      onCopyDiagnostics={diagnostic ? copyReport : undefined}
      copiedDiagnostics={copied}
      onSettings={onSettings}
    />
  );
}
