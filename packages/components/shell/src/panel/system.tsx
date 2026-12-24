/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { colorToken } from '@kgx/ir';
import { KgxIcon, Row, Stack } from '@kgx/ui';
import { BatteryIcon, WifiIcon } from '../glyphs.js';
import { InputBadge, Settings, VolumeSlider } from './devices.js';
import {
  Panel,
  PANEL,
  PanelGroup,
  PanelHeader,
  PanelLine,
  PanelNote,
  PanelRow,
  PanelSection,
  PanelSlider,
} from './rows.js';
import type {
  BatteryState,
  BluetoothState,
  DisplayState,
  InputSource,
  SoundState,
  WifiState,
} from './types.js';

export interface BatteryPanelProps {
  readonly state: BatteryState;
  readonly onLowPower?: (enabled: boolean) => void;
  readonly onSettings?: () => void;
}

export function BatteryPanel({ state, onLowPower, onSettings }: BatteryPanelProps) {
  const { level, plugged, charging, lowPower, detail } = state;
  return (
    <Panel label="Battery">
      <PanelHeader title="Battery" detail={`${Math.round(level)}%`} />
      <PanelNote>{`Power Source: ${plugged || charging ? 'Power Adapter' : 'Battery'}`}</PanelNote>
      {detail !== undefined && <PanelNote>{detail}</PanelNote>}
      {lowPower !== undefined && (
        <>
          <PanelLine />
          <PanelSection>Energy Mode</PanelSection>
          <PanelRow
            label="Low Power"
            on={lowPower}
            symbol={<BatteryIcon level={30} size={10} />}
            onActivate={() => onLowPower?.(!lowPower)}
          />
        </>
      )}
      <Settings onSettings={onSettings}>Battery Settings…</Settings>
    </Panel>
  );
}

export interface InputPanelProps {
  readonly sources: readonly InputSource[];
  readonly showName?: boolean;
  readonly onSelect: (source: InputSource) => void;
  readonly onShowName?: (shown: boolean) => void;
  readonly onEmoji?: () => void;
  readonly onSettings?: () => void;
}

export function InputPanel({
  sources,
  showName,
  onSelect,
  onShowName,
  onEmoji,
  onSettings,
}: InputPanelProps) {
  return (
    <Panel label="Input Sources" width={264}>
      {sources.length === 0 && <PanelNote>No input sources</PanelNote>}
      {sources.map((source) => (
        <PanelRow
          key={source.id}
          label={source.name}
          checked={source.selected === true}
          trailing={<InputBadge>{source.short}</InputBadge>}
          onActivate={() => onSelect(source)}
        />
      ))}
      {onEmoji && (
        <>
          <PanelLine />
          <PanelRow label="Show Emoji & Symbols" onActivate={onEmoji} />
        </>
      )}
      {onShowName && (
        <>
          <PanelLine />
          <PanelRow
            label="Show Input Source Name"
            checked={showName === true}
            onActivate={() => onShowName(!showName)}
          />
        </>
      )}
      <Settings onSettings={onSettings}>Keyboard Settings…</Settings>
    </Panel>
  );
}

export interface FocusPanelProps {
  readonly enabled: boolean;
  readonly onToggle: (enabled: boolean) => void;
  readonly onSettings?: () => void;
}

export function FocusPanel({ enabled, onToggle, onSettings }: FocusPanelProps) {
  return (
    <Panel label="Focus">
      <PanelHeader title="Focus" />
      <PanelRow
        label="Do Not Disturb"
        detail={enabled ? 'On' : undefined}
        on={enabled}
        symbol={<KgxIcon name="moon" size={15} />}
        onActivate={() => onToggle(!enabled)}
      />
      <Settings onSettings={onSettings}>Notification Settings…</Settings>
    </Panel>
  );
}

export interface ControlPanelProps {
  readonly wifi: WifiState;
  readonly bluetooth: BluetoothState;
  readonly sound: SoundState;
  readonly display: DisplayState;
  readonly focus: boolean;
  readonly dark?: boolean;
  readonly onWifi: () => void;
  readonly onBluetooth: () => void;
  readonly onFocus: (enabled: boolean) => void;
  readonly onDark?: (dark: boolean) => void;
  readonly onVolume: (volume: number) => void;
  readonly onBrightness: (brightness: number) => void;
  /** The list of outputs, which the panel of the sound has. */
  readonly onOutput?: () => void;
  readonly onSettings?: () => void;
}

/** Control Center: what the other panels have, a press away. */
export function ControlPanel(props: ControlPanelProps) {
  const { wifi, bluetooth, sound, display, focus, dark } = props;
  const network = wifi.networks.find(({ connected }) => connected);
  const linked = bluetooth.devices.filter(({ connected }) => connected);
  return (
    <Panel label="Control Center" width={PANEL.width + 12}>
      <Stack gapPx={8} paddingPx={5}>
        <Row gapPx={8} align="stretch">
          <PanelGroup grow>
            <PanelRow
              label="Wi-Fi"
              detail={
                !wifi.available
                  ? 'Unavailable'
                  : !wifi.enabled
                    ? 'Off'
                    : (network?.name ?? 'Not Connected')
              }
              on={wifi.available && wifi.enabled}
              symbol={
                <WifiIcon off={!wifi.enabled} strength={network?.strength ?? 100} size={17} />
              }
              onActivate={props.onWifi}
            />
            <PanelRow
              label="Bluetooth"
              detail={
                !bluetooth.available
                  ? 'Unavailable'
                  : !bluetooth.enabled
                    ? 'Off'
                    : (linked[0]?.name ?? 'On')
              }
              on={bluetooth.available && bluetooth.enabled}
              symbol={<KgxIcon name="bluetooth" size={16} />}
              onActivate={props.onBluetooth}
            />
          </PanelGroup>
          <PanelGroup grow>
            <PanelRow
              label="Focus"
              detail={focus ? 'On' : 'Off'}
              on={focus}
              symbol={<KgxIcon name="moon" size={15} />}
              onActivate={() => props.onFocus(!focus)}
            />
            {dark !== undefined && props.onDark && (
              <PanelRow
                label="Dark Mode"
                detail={dark ? 'On' : 'Off'}
                on={dark}
                symbol={<KgxIcon name="palette" size={15} />}
                onActivate={() => props.onDark?.(!dark)}
              />
            )}
          </PanelGroup>
        </Row>
        {display.brightness !== undefined && (
          <PanelGroup>
            <PanelSection>Display</PanelSection>
            <PanelSlider
              label="Brightness"
              value={display.brightness}
              leading={<KgxIcon name="sun" size={13} color={colorToken('textSecondary')} />}
              trailing={<KgxIcon name="sun" size={17} color={colorToken('textSecondary')} />}
              onChange={props.onBrightness}
            />
          </PanelGroup>
        )}
        <PanelGroup>
          <PanelSection>Sound</PanelSection>
          <VolumeSlider state={sound} onVolume={props.onVolume} />
          {props.onOutput && (
            <PanelRow
              label={sound.outputs.find(({ selected }) => selected)?.name ?? 'Sound Output'}
              trailing={
                <KgxIcon name="chevron-right" size={13} color={colorToken('textSecondary')} />
              }
              onActivate={props.onOutput}
            />
          )}
        </PanelGroup>
        {props.onSettings && (
          <PanelGroup>
            <PanelRow label="System Settings…" onActivate={props.onSettings} />
          </PanelGroup>
        )}
      </Stack>
    </Panel>
  );
}
