/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { colorToken } from '@kgx/ir';
import { KgxIcon, Row, Stack, useSay } from '@kgx/ui';
import { BatteryIcon } from '../glyphs.js';
import { WifiIcon } from '../symbols.js';
import { InputBadge, Settings, VolumeSlider } from './devices.js';
import {
  Panel,
  PANEL,
  PanelGroup,
  PanelHeader,
  PanelLine,
  PanelMeta,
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
  readonly diagnostic?: boolean;
  readonly onLowPower?: (enabled: boolean) => void;
  readonly onSettings?: () => void;
}

export function BatteryPanel({
  state,
  diagnostic = false,
  onLowPower,
  onSettings,
}: BatteryPanelProps) {
  const t = useSay();

  const { level, plugged, charging, lowPower, detail, condition, health, cycles, watts } = state;
  return (
    <Panel label={t('Battery')}>
      <PanelHeader title={t('Battery')} detail={`${Math.round(level)}%`} />
      <PanelNote>
        {t('Power Source') + ' · ' + (plugged || charging ? t('Power Adapter') : t('Battery'))}
      </PanelNote>
      {detail !== undefined && <PanelNote>{detail}</PanelNote>}
      {diagnostic && (
        <PanelMeta
          lines={[
            condition && `${t('Battery Condition')}: ${t(condition)}`,
            health !== undefined && `${t('Maximum Capacity')}: ${Math.round(health)}%`,
            cycles !== undefined && `${t('Cycle Count')}: ${cycles}`,
            watts !== undefined && watts > 0 && `${t('Power Draw')}: ${watts.toFixed(1)} W`,
          ]}
        />
      )}
      {lowPower !== undefined && (
        <>
          <PanelLine />
          <PanelSection>{t('Energy Mode')}</PanelSection>
          <PanelRow
            label={t('Low Power')}
            on={lowPower}
            symbol={<BatteryIcon level={30} size={10} />}
            onActivate={() => onLowPower?.(!lowPower)}
          />
        </>
      )}
      <Settings onSettings={onSettings}>{t('Battery Settings…')}</Settings>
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
  const t = useSay();

  return (
    <Panel label={t('Input Sources')} width={264}>
      {sources.length === 0 && <PanelNote>{t('No input sources')}</PanelNote>}
      {sources.map((source) => (
        <PanelRow
          key={source.id}
          label={source.name}
          checked={source.selected === true}
          badge={<InputBadge solid>{source.short}</InputBadge>}
          onActivate={() => onSelect(source)}
        />
      ))}
      {onEmoji && (
        <>
          <PanelLine />
          <PanelRow label={t('Show Emoji & Symbols')} onActivate={onEmoji} />
        </>
      )}
      {onShowName && (
        <>
          <PanelLine />
          <PanelRow
            label={t('Show Input Source Name')}
            checked={showName === true}
            onActivate={() => onShowName(!showName)}
          />
        </>
      )}
      <Settings onSettings={onSettings}>{t('Keyboard Settings…')}</Settings>
    </Panel>
  );
}

export interface FocusModeItem {
  readonly id: string;
  readonly label: string;
  readonly icon: 'moon' | 'briefcase' | 'bed' | 'user';
}

export interface FocusPanelProps {
  readonly enabled: boolean;
  readonly activeMode?: string;
  readonly modes?: readonly FocusModeItem[];
  readonly shareStatus?: boolean;
  readonly onToggle: (enabled: boolean) => void;
  readonly onSelectMode?: (modeId: string) => void;
  readonly onSettings?: () => void;
}

const DEFAULT_FOCUS_MODES: readonly FocusModeItem[] = [
  { id: 'dnd', label: 'Do Not Disturb', icon: 'moon' },
  { id: 'work', label: 'Work', icon: 'briefcase' },
  { id: 'sleep', label: 'Sleep', icon: 'bed' },
  { id: 'personal', label: 'Personal', icon: 'user' },
];

export function FocusPanel({
  enabled,
  activeMode,
  modes = DEFAULT_FOCUS_MODES,
  shareStatus,
  onToggle,
  onSelectMode,
  onSettings,
}: FocusPanelProps) {
  const t = useSay();
  const current = enabled ? (activeMode && activeMode !== 'off' ? activeMode : 'dnd') : 'off';

  return (
    <Panel label={t('Focus')}>
      <PanelHeader title={t('Focus')} detail={enabled ? t('On') : t('Off')} />
      {modes.map((mode) => {
        const isOn = current === mode.id;
        return (
          <PanelRow
            key={mode.id}
            label={t(mode.label)}
            detail={isOn ? t('On') : undefined}
            on={isOn}
            symbol={<KgxIcon name={mode.icon} size={15} />}
            onActivate={() => {
              if (onSelectMode) onSelectMode(isOn ? 'off' : mode.id);
              else onToggle(!enabled);
            }}
          />
        );
      })}
      {shareStatus !== undefined && (
        <>
          <PanelLine />
          <PanelNote>
            {shareStatus ? t('Share Focus Status: On') : t('Share Focus Status: Off')}
          </PanelNote>
        </>
      )}
      <Settings onSettings={onSettings}>{t('Focus Settings…')}</Settings>
    </Panel>
  );
}

export interface ControlPanelProps {
  readonly batteryPercentage?: number;
  /** Optional privacy status banner rendered at the very top of Control Center. */
  readonly privacyBanner?: React.ReactNode;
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
  const t = useSay();

  const { wifi, bluetooth, sound, display, focus, dark } = props;
  const network = wifi.networks.find(({ connected }) => connected);
  const linked = bluetooth.devices.filter(({ connected }) => connected);
  return (
    <Panel label={t('Control Center')} width={PANEL.width + 12}>
      <Stack gapPx={8} paddingPx={5}>
        {props.privacyBanner}
        <Row gapPx={8} align="stretch">
          <PanelGroup grow>
            <PanelRow
              label={t('Wi-Fi')}
              detail={
                !wifi.available
                  ? t('Unavailable')
                  : !wifi.enabled
                    ? t('Off')
                    : (network?.name ?? t('Not Connected'))
              }
              on={wifi.available && wifi.enabled}
              symbol={
                <WifiIcon off={!wifi.enabled} strength={network?.strength ?? 100} size={17} />
              }
              onActivate={props.onWifi}
            />
            <PanelRow
              label={t('Bluetooth')}
              detail={
                !bluetooth.available
                  ? t('Unavailable')
                  : !bluetooth.enabled
                    ? t('Off')
                    : (linked[0]?.name ?? t('On'))
              }
              on={bluetooth.available && bluetooth.enabled}
              symbol={<KgxIcon name="bluetooth" size={16} />}
              onActivate={props.onBluetooth}
            />
          </PanelGroup>
          <PanelGroup grow>
            <PanelRow
              label={t('Focus')}
              detail={focus ? t('On') : t('Off')}
              on={focus}
              symbol={<KgxIcon name="moon" size={15} />}
              onActivate={() => props.onFocus(!focus)}
            />
            {dark !== undefined && props.onDark && (
              <PanelRow
                label={t('Dark Mode')}
                detail={dark ? t('On') : t('Off')}
                on={dark}
                symbol={<KgxIcon name="palette" size={15} />}
                onActivate={() => props.onDark?.(!dark)}
              />
            )}
          </PanelGroup>
        </Row>
        {props.batteryPercentage !== undefined && (
          <PanelHeader title={t('Battery')} detail={props.batteryPercentage + '%'} />
        )}
        {display.brightness !== undefined && (
          <PanelGroup>
            <PanelSection>{t('Display')}</PanelSection>
            <PanelSlider
              label={t('Brightness')}
              value={display.brightness}
              leading={<KgxIcon name="sun" size={13} color={colorToken('textSecondary')} />}
              trailing={<KgxIcon name="sun" size={17} color={colorToken('textSecondary')} />}
              onChange={props.onBrightness}
            />
          </PanelGroup>
        )}
        <PanelGroup>
          <PanelSection>{t('Sound')}</PanelSection>
          <VolumeSlider state={sound} onVolume={props.onVolume} />
          {props.onOutput && (
            <PanelRow
              label={sound.outputs.find(({ selected }) => selected)?.name ?? t('Sound Output')}
              trailing={
                <KgxIcon name="chevron-right" size={13} color={colorToken('textSecondary')} />
              }
              onActivate={props.onOutput}
            />
          )}
        </PanelGroup>
        {props.onSettings && (
          <PanelGroup>
            <PanelRow label={t('System Settings…')} onActivate={props.onSettings} />
          </PanelGroup>
        )}
      </Stack>
    </Panel>
  );
}
