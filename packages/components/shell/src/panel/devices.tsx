/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { PanelLanguage } from './language.js';
import * as React from 'react';
import { Box, KgxIcon, Text } from '@kgx/ui';
import { colorToken } from '@kgx/ir';
import { DeviceIcon } from '../devices.js';
import { EthernetIcon, LockIcon, VolumeIcon, WifiIcon } from '../symbols.js';
import {
  Panel,
  PanelHeader,
  PanelLine,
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
  type SoundOutput,
  type SoundState,
  type WifiNetwork,
  type WifiState,
} from './types.js';

export interface WifiPanelProps {
  readonly state: WifiState;
  readonly onToggle: (enabled: boolean) => void;
  readonly onSelect: (network: WifiNetwork) => void;
  readonly onSettings?: () => void;
}

export function WifiPanel({ state, onToggle, onSelect, onSettings }: WifiPanelProps) {
  const t = React.useContext(PanelLanguage);

  const [more, setMore] = React.useState(false);
  const { available, enabled, scanning, networks } = state;
  const all = mergeNetworks(networks);
  const known = all.filter(({ hotspot, known, connected }) => !hotspot && (known || connected));
  const hotspots = all.filter(({ hotspot }) => hotspot);
  const others = all.filter((network) => !hotspots.includes(network) && !known.includes(network));
  const row = (network: WifiNetwork) => (
    <PanelRow
      key={network.id}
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
  );
  return (
    <Panel label={t('Wi-Fi')}>
      <PanelHeader
        title={t('Wi-Fi')}
        checked={available && enabled}
        disabled={!available}
        onChange={onToggle}
      />
      <PanelLine />
      {state.cable && (
        <>
          <PanelRow
            label={t('Ethernet')}
            detail={t('Connected')}
            on
            symbol={<EthernetIcon size={9} />}
          />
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
  readonly onToggle: (enabled: boolean) => void;
  readonly onSelect: (device: BluetoothDevice) => void;
  readonly onSettings?: () => void;
}

export function BluetoothPanel({ state, onToggle, onSelect, onSettings }: BluetoothPanelProps) {
  const t = React.useContext(PanelLanguage);

  const { available, enabled, devices } = state;
  return (
    <Panel label={t('Bluetooth')}>
      <PanelHeader
        title={t('Bluetooth')}
        checked={available && enabled}
        disabled={!available}
        onChange={onToggle}
      />
      <PanelLine />
      {!available && <PanelNote>{t('Bluetooth is not available')}</PanelNote>}
      {available && !enabled && <PanelNote>{t('Bluetooth is off')}</PanelNote>}
      {available && enabled && devices.length === 0 && (
        <PanelNote>{t('No paired devices')}</PanelNote>
      )}
      {available &&
        enabled &&
        devices.map((device) => (
          <PanelRow
            key={device.id}
            label={device.name}
            detail={device.detail ?? chargeText(device.charge, t)}
            on={device.connected === true}
            symbol={<DeviceIcon kind={device.kind} size={16} />}
            onActivate={() => onSelect(device)}
          />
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
  const t = React.useContext(PanelLanguage);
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
  /** How many outputs show before "Show More". */
  readonly visible?: number;
  readonly onVolume: (volume: number) => void;
  readonly onOutput: (output: SoundOutput) => void;
  readonly onSettings?: () => void;
}

export function SoundPanel({
  state,
  visible = 4,
  onVolume,
  onOutput,
  onSettings,
}: SoundPanelProps) {
  const t = React.useContext(PanelLanguage);

  const [more, setMore] = React.useState(false);
  const { available, outputs } = state;
  const shown = more ? outputs : outputs.slice(0, visible);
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
      {available && outputs.length > visible && (
        <PanelRow
          label={more ? t('Show Less') : t('Show More')}
          expanded={more}
          onActivate={() => setMore(!more)}
        />
      )}
      <Settings onSettings={onSettings}>{t('Sound Settings…')}</Settings>
    </Panel>
  );
}

/** Two letters in a frame, as the menu bar shows the language of the keyboard. */
export function InputBadge({ children }: { readonly children: string }): React.ReactElement {
  return (
    <Box
      ariaHidden
      style={{
        layout: {
          height: { unit: 'px', value: 16 },
          minWidth: { unit: 'px', value: 22 },
          padding: { left: { unit: 'px', value: 3 }, right: { unit: 'px', value: 3 } },
          display: 'flex',
          direction: 'row',
          alignItems: 'center',
          justifyContent: 'center',
          flexShrink: 0,
        },
        corners: { topLeft: 4.5, topRight: 4.5, bottomRight: 4.5, bottomLeft: 4.5, shape: 'round' },
        border: { width: 1.2, style: 'solid', color: colorToken('textPrimary', 0.85) },
      }}
    >
      <Text tone="primary" size={10} weight={600} style={{ typography: { lineHeight: 1 } }}>
        {children}
      </Text>
    </Box>
  );
}
