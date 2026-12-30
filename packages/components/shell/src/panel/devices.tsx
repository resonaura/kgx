/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { Box, KgxIcon, useSay } from '@kgx/ui';
import { colorToken } from '@kgx/ir';
import { DeviceIcon } from '../devices.js';
import { EthernetIcon, LockIcon, VolumeIcon, WifiIcon } from '../symbols.js';
import {
  Panel,
  PanelHeader,
  PanelLine,
  PanelMeta,
  PanelNote,
  PanelRow,
  PanelSection,
  PanelSlider,
} from './rows.js';
import {
  mergeNetworks,
  type BluetoothDevice,
  type DeviceCharge,
  type BluetoothState,
  type SoundInput,
  type SoundOutput,
  type SoundState,
  type WifiNetwork,
  type WifiSecurity,
  type WifiState,
} from './types.js';

function securityLabel(
  security: WifiSecurity | undefined,
  t: (key: string) => string,
): string | undefined {
  switch (security) {
    case 'wpa3':
      return t('WPA3 Personal');
    case 'wpa2-wpa3':
      return t('WPA2/WPA3 Personal');
    case 'wpa2':
      return t('WPA2 Personal');
    case 'enterprise':
      return t('WPA2 Enterprise');
    case 'owe':
      return t('Enhanced Open');
    case 'wep':
      return 'WEP';
    case 'none':
      return t('Open Network');
    default:
      return undefined;
  }
}

export interface WifiPanelProps {
  readonly state: WifiState;
  readonly diagnostic?: boolean;
  readonly onToggle: (enabled: boolean) => void;
  readonly onSelect: (network: WifiNetwork) => void;
  readonly onToggleLogging?: () => void;
  readonly onCopyDiagnostics?: () => void;
  readonly copiedDiagnostics?: boolean;
  readonly onSettings?: () => void;
}

export function WifiPanel({
  state,
  diagnostic = false,
  onToggle,
  onSelect,
  onToggleLogging,
  onCopyDiagnostics,
  copiedDiagnostics = false,
  onSettings,
}: WifiPanelProps) {
  const t = useSay();

  const [more, setMore] = React.useState(false);
  const { available, enabled, scanning, networks, diagnostics } = state;
  const all = mergeNetworks(networks);
  const known = all.filter(({ hotspot, known, connected }) => !hotspot && (known || connected));
  const hotspots = all.filter(({ hotspot }) => hotspot);
  const others = all.filter((network) => !hotspots.includes(network) && !known.includes(network));
  const row = (network: WifiNetwork) => {
    const security = securityLabel(network.security, t);
    const mac = diagnostics?.macAddress ?? state.address;
    return (
      <React.Fragment key={network.id}>
        <PanelRow
          label={network.name}
          detail={network.detail}
          on={network.connected === true}
          symbol={
            network.hotspot ? (
              <KgxIcon name="link" size={15} />
            ) : (
              <WifiIcon strength={network.strength} size={14} />
            )
          }
          trailing={
            network.secure ? (
              <Box role="img" ariaLabel={t('Secured')}>
                <LockIcon color={colorToken('textSecondary')} />
              </Box>
            ) : undefined
          }
          onActivate={() => onSelect(network)}
        />
        {diagnostic && network.connected && (
          <PanelMeta
            indent
            lines={[
              diagnostics?.ip && `${t('IP Address')}: ${diagnostics.ip}`,
              diagnostics?.router && `${t('Router')}: ${diagnostics.router}`,
              mac && `${t('MAC Address')}: ${mac}`,
              security && `${t('Security')}: ${security}`,
              diagnostics?.bssid && `${t('BSSID')}: ${diagnostics.bssid}`,
              diagnostics?.channel && `${t('Channel')}: ${diagnostics.channel}`,
              diagnostics?.countryCode && `${t('Country Code')}: ${diagnostics.countryCode}`,
              diagnostics?.rssi !== undefined && `${t('RSSI')}: ${diagnostics.rssi} dBm`,
              diagnostics?.noise !== undefined && `${t('Noise')}: ${diagnostics.noise} dBm`,
              diagnostics?.txRate !== undefined && `${t('Tx Rate')}: ${diagnostics.txRate} Mb/s`,
              diagnostics?.phyMode && `${t('PHY Mode')}: ${diagnostics.phyMode}`,
              diagnostics?.mcsIndex !== undefined && `${t('MCS Index')}: ${diagnostics.mcsIndex}`,
              diagnostics?.nss !== undefined && `${t('NSS')}: ${diagnostics.nss}`,
            ]}
          />
        )}
      </React.Fragment>
    );
  };
  return (
    <Panel label={t('Wi-Fi')}>
      <PanelHeader
        title={t('Wi-Fi')}
        checked={available && enabled}
        disabled={!available}
        onChange={onToggle}
      />
      {diagnostic && (
        <PanelMeta
          lines={[
            diagnostics?.interfaceName && `${t('Interface Name')}: ${diagnostics.interfaceName}`,
            state.address && `${t('Hardware Address')}: ${state.address}`,
          ]}
        />
      )}
      <PanelLine />
      {diagnostic && (onToggleLogging || onCopyDiagnostics) && (
        <>
          {onToggleLogging && (
            <PanelRow
              label={diagnostics?.logging ? t('Disable Wi-Fi Logging') : t('Enable Wi-Fi Logging')}
              onActivate={onToggleLogging}
            />
          )}
          {onCopyDiagnostics && (
            <PanelRow
              label={
                copiedDiagnostics ? t('Diagnostics Report Copied') : t('Create Diagnostics Report…')
              }
              onActivate={onCopyDiagnostics}
            />
          )}
          <PanelLine />
        </>
      )}
      {state.cable && (
        <>
          <PanelRow
            label={t('Ethernet')}
            detail={t('Connected')}
            on
            symbol={<EthernetIcon size={9} />}
          />
          {diagnostic && (
            <PanelMeta
              indent
              lines={[
                `${t('Interface Name')}: ${state.cable.name}`,
                state.cable.ip && `${t('IP Address')}: ${state.cable.ip}`,
                state.cable.router && `${t('Router')}: ${state.cable.router}`,
                state.cable.address && `${t('Hardware Address')}: ${state.cable.address}`,
                state.cable.speed !== undefined && `${t('Tx Rate')}: ${state.cable.speed} Mb/s`,
                state.cable.dns &&
                  state.cable.dns.length > 0 &&
                  `DNS: ${state.cable.dns.join(', ')}`,
              ]}
            />
          )}
          <PanelLine />
        </>
      )}
      {!available && <PanelNote>{t('Wi-Fi is not available')}</PanelNote>}
      {available && !enabled && <PanelNote>{t('Wi-Fi is off')}</PanelNote>}
      {available && enabled && (
        <>
          {hotspots.length > 0 && <PanelSection>{t('Personal Hotspots')}</PanelSection>}
          {hotspots.map(row)}
          {hotspots.length > 0 && known.length > 0 && <PanelLine />}
          {known.length > 0 && <PanelSection>{t('Known Networks')}</PanelSection>}
          {known.map(row)}
          {all.length === 0 && (
            <PanelNote>{scanning ? t('Looking for networks…') : t('No networks found')}</PanelNote>
          )}
          {others.length > 0 && (
            <>
              {hotspots.length + known.length > 0 && <PanelLine />}
              <PanelRow
                heading
                label={t('Other Networks')}
                expanded={more}
                onActivate={() => setMore(!more)}
              />
              {more && others.map(row)}
            </>
          )}
        </>
      )}
      <Settings onSettings={onSettings}>{t('Wi-Fi Settings…')}</Settings>
    </Panel>
  );
}

/** The last row of a panel, for a shell that has settings to show. */
export function Settings({
  children,
  onSettings,
}: {
  readonly children: string;
  readonly onSettings?: () => void;
}): React.ReactElement | null {
  if (!onSettings) return null;
  return (
    <>
      <PanelLine />
      <PanelRow label={children} onActivate={onSettings} />
    </>
  );
}

/** The charge of a device in a few signs: `80%`, or `L 80%  R 75%`. */
export function chargeText(
  charge: DeviceCharge | undefined,
  say: (side: 'L' | 'R') => string,
): string | undefined {
  if (!charge) return undefined;
  const { whole, left, right } = charge;
  const parts = [
    whole && `${Math.round(whole.level)}%`,
    left && `${say('L')} ${Math.round(left.level)}%`,
    right && `${say('R')} ${Math.round(right.level)}%`,
  ].filter((part) => part !== undefined);
  return parts.length > 0 ? parts.join('  ') : undefined;
}

export interface BluetoothPanelProps {
  readonly state: BluetoothState;
  readonly diagnostic?: boolean;
  readonly onToggle: (enabled: boolean) => void;
  readonly onSelect: (device: BluetoothDevice) => void;
  readonly onSettings?: () => void;
}

export function BluetoothPanel({
  state,
  diagnostic = false,
  onToggle,
  onSelect,
  onSettings,
}: BluetoothPanelProps) {
  const t = useSay();

  const { available, enabled, devices } = state;
  const discoverable = state.discoverable ?? Boolean(state.visible);
  const adapterName = state.adapterName ?? state.visible;
  const hasAdapterMeta = Boolean(adapterName || state.address || state.version);
  return (
    <Panel label={t('Bluetooth')}>
      <PanelHeader
        title={t('Bluetooth')}
        checked={available && enabled}
        disabled={!available}
        onChange={onToggle}
      />
      {diagnostic && (
        <PanelMeta lines={[`${t('Discoverable')}: ${discoverable ? t('On') : t('Off')}`]} />
      )}
      <PanelLine />
      {diagnostic && hasAdapterMeta && (
        <>
          <PanelMeta
            lines={[
              adapterName && `${t('Name')}: ${adapterName}`,
              state.address && `${t('Address')}: ${state.address}`,
              state.version && `${t('Version')}: ${state.version}`,
            ]}
          />
          <PanelLine />
        </>
      )}
      {!available && <PanelNote>{t('Bluetooth is not available')}</PanelNote>}
      {available && !enabled && <PanelNote>{t('Bluetooth is off')}</PanelNote>}
      {available && enabled && devices.length === 0 && (
        <PanelNote>{t('No paired devices')}</PanelNote>
      )}
      {available &&
        enabled &&
        devices.map((device) => (
          <React.Fragment key={device.id}>
            <PanelRow
              label={device.name}
              detail={device.detail ?? chargeText(device.charge, t)}
              on={device.connected === true}
              symbol={<DeviceIcon kind={device.kind} size={16} />}
              onActivate={() => onSelect(device)}
            />
            {diagnostic && (device.address || device.version) && (
              <PanelMeta
                indent
                lines={[
                  device.address && `${t('Address')}: ${device.address}`,
                  device.version && `${t('Firmware Version')}: ${device.version}`,
                ]}
              />
            )}
          </React.Fragment>
        ))}
      <Settings onSettings={onSettings}>{t('Bluetooth Settings…')}</Settings>
    </Panel>
  );
}

export function VolumeSlider({
  state,
  onVolume,
}: {
  readonly state: SoundState;
  readonly onVolume: (volume: number) => void;
}) {
  const t = useSay();
  return (
    <PanelSlider
      label={t('Volume')}
      value={state.muted ? 0 : state.volume}
      disabled={!state.available}
      leading={<VolumeIcon level={0} plain size={16} />}
      trailing={<VolumeIcon level={100} size={16} />}
      onChange={onVolume}
    />
  );
}

export interface SoundPanelProps {
  readonly state: SoundState;
  readonly diagnostic?: boolean;
  /** How many outputs show before "Show More". */
  readonly visible?: number;
  readonly onVolume: (volume: number) => void;
  readonly onOutput: (output: SoundOutput) => void;
  readonly onInput?: (input: SoundInput) => void;
  readonly onSettings?: () => void;
}

export function SoundPanel({
  state,
  diagnostic = false,
  visible = 4,
  onVolume,
  onOutput,
  onInput,
  onSettings,
}: SoundPanelProps) {
  const t = useSay();

  const [more, setMore] = React.useState(false);
  const { available, outputs, inputs = [] } = state;
  const shown = diagnostic || more ? outputs : outputs.slice(0, visible);
  return (
    <Panel label={t('Sound')}>
      <PanelHeader title={t('Sound')} />
      <VolumeSlider state={state} onVolume={onVolume} />
      <PanelLine />
      <PanelSection>{t('Output')}</PanelSection>
      {!available && <PanelNote>{t('Sound is not available')}</PanelNote>}
      {available && outputs.length === 0 && <PanelNote>{t('No output devices')}</PanelNote>}
      {available &&
        shown.map((output) => (
          <PanelRow
            key={output.id}
            label={output.name}
            on={output.selected === true}
            symbol={<VolumeIcon level={60} size={15} />}
            onActivate={() => onOutput(output)}
          />
        ))}
      {!diagnostic && available && outputs.length > visible && (
        <PanelRow
          label={more ? t('Show Less') : t('Show More')}
          expanded={more}
          onActivate={() => setMore(!more)}
        />
      )}
      {diagnostic && (
        <>
          <PanelLine />
          <PanelSection>{t('Input')}</PanelSection>
          {inputs.length === 0 && <PanelNote>{t('No input devices')}</PanelNote>}
          {inputs.map((input) => (
            <PanelRow
              key={input.id}
              label={input.name}
              on={input.selected === true}
              symbol={<KgxIcon name={input.kind === 'builtin' ? 'laptop' : 'mic'} size={15} />}
              onActivate={() => onInput?.(input)}
            />
          ))}
        </>
      )}
      <Settings onSettings={onSettings}>{t('Sound Settings…')}</Settings>
    </Panel>
  );
}

export { InputBadge } from './badge.js';
