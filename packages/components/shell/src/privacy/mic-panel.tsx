/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { colorToken, corners, insets, pct, px, SolidMaterial } from '@kgx/ir';
import { Box, KgxIcon, Pressable, Row, Stack, Text, useSay } from '@kgx/ui';
import { Panel, PANEL, PanelGroup, PanelLine, PanelRow, PanelSection } from '../panel/rows.js';
import { privacyToneColor, privacyToneForeground } from './colors.js';

export type ShellMicMode = 'standard' | 'voice-isolation' | 'wide-spectrum';

export interface ShellAudioInputDevice {
  readonly id: string;
  readonly name: string;
  readonly selected: boolean;
}

export interface MicModeSectionProps {
  readonly mode: ShellMicMode;
  readonly backendLabel?: string;
  readonly onSelectMode: (mode: ShellMicMode) => void;
}

const MIC_MODE_ITEMS: readonly {
  readonly id: ShellMicMode;
  readonly label: string;
  readonly description: string;
  readonly icon: string;
}[] = [
  {
    id: 'standard',
    label: 'Standard',
    description: 'Normal voice and natural room tone',
    icon: 'mic',
  },
  {
    id: 'voice-isolation',
    label: 'Voice Isolation',
    description: 'Prioritizes your voice and blocks ambient noise',
    icon: 'audio-lines',
  },
  {
    id: 'wide-spectrum',
    label: 'Wide Spectrum',
    description: 'Captures your voice and all sounds around you',
    icon: 'radio',
  },
];

/**
 * Reusable macOS Mic Mode radio list — rendered standalone in `MicModePopover` and expandable
 * inline inside `CameraEffectsPopover` when the same app uses both Camera and Microphone.
 */
export const MicModeSection = React.memo(function MicModeSection({
  mode,
  backendLabel,
  onSelectMode,
}: MicModeSectionProps): React.ReactElement {
  const t = useSay();
  return (
    <Stack gapPx={2} dataKind="mic-mode-list">
      {MIC_MODE_ITEMS.map((item) => {
        const active = mode === item.id;
        const detail =
          item.id === 'voice-isolation' && active && backendLabel
            ? `${t(item.description)} (${backendLabel})`
            : t(item.description);
        return (
          <PanelRow
            key={item.id}
            label={t(item.label)}
            detail={detail}
            checked={active}
            on={active}
            symbol={<KgxIcon name={item.icon} size={14} />}
            onActivate={() => onSelectMode(item.id)}
          />
        );
      })}
    </Stack>
  );
});

/** Subtle live segmented RMS input level meter showing live microphone capture. */
export const MicLevelMeter = React.memo(function MicLevelMeter({
  level,
}: {
  readonly level: number;
}): React.ReactElement {
  const t = useSay();
  const clamped = Math.max(0, Math.min(1, level));
  const bars = 14;
  return (
    <Row
      align="center"
      gapPx={2}
      ariaLabel={t('Microphone input level {level}%', { level: Math.round(clamped * 100) })}
      dataKind="mic-level-meter"
      style={{ layout: { height: px(10), flexGrow: 1 } }}
    >
      {Array.from({ length: bars }, (_, idx) => {
        const threshold = (idx + 1) / bars;
        const lit = clamped >= threshold - 0.05;
        return (
          <Box
            key={idx}
            style={{
              layout: {
                flexGrow: 1,
                height: px(lit ? 6 : 4),
              },
              corners: corners(2, 'round'),
              material: new SolidMaterial(
                lit ? privacyToneColor('orange') : colorToken('controlFill'),
              ),
              ...(lit ? {} : { opacity: 0.55 }),
            }}
          />
        );
      })}
    </Row>
  );
});

export interface MicModePopoverProps {
  readonly appName: string;
  readonly apps?: readonly { readonly client: string; readonly appName: string }[];
  readonly selectedClient?: string;
  readonly onSelectClient?: (client: string) => void;
  readonly mode: ShellMicMode;
  readonly level: number;
  readonly backendLabel?: string;
  readonly devices: readonly ShellAudioInputDevice[];
  readonly onSelectMode: (mode: ShellMicMode) => void;
  readonly onSelectDevice: (deviceId: string) => void;
}

/**
 * Orange Microphone Menu Bar Popover matching macOS Sonoma/Sequoia:
 * - Active app badge + live input level meter
 * - Mic Mode radio list (`Standard`, `Voice Isolation`, `Wide Spectrum`)
 * - Collapsible quick physical input device switcher
 */
export function MicModePopover({
  appName,
  apps,
  selectedClient,
  onSelectClient,
  mode,
  level,
  backendLabel,
  devices,
  onSelectMode,
  onSelectDevice,
}: MicModePopoverProps): React.ReactElement {
  const t = useSay();
  const [showDevices, setShowDevices] = React.useState(false);
  const activeDevice = devices.find((d) => d.selected) ?? devices[0];

  return (
    <Panel label={t('Microphone')} width={PANEL.width}>
      <Stack gapPx={8} paddingPx={4}>
        {apps && apps.length > 1 && onSelectClient && (
          <Row gapPx={6} wrap style={{ layout: { padding: insets(2, 4) } }}>
            {apps.map((app) => {
              const current = app.client === selectedClient;
              return (
                <Pressable
                  key={app.client}
                  onActivate={() => onSelectClient(app.client)}
                  style={{
                    layout: { padding: insets(4, 9) },
                    corners: corners(12, 'round'),
                    material: new SolidMaterial(
                      current ? privacyToneColor('orange') : colorToken('controlFill'),
                    ),
                  }}
                >
                  <Text
                    size={11}
                    weight={600}
                    style={{
                      typography: {
                        color: current ? privacyToneForeground() : colorToken('textPrimary'),
                      },
                    }}
                  >
                    {app.appName}
                  </Text>
                </Pressable>
              );
            })}
          </Row>
        )}

        <PanelGroup>
          <Stack gapPx={8} style={{ layout: { padding: insets(6, 8) } }}>
            <Row align="center" gapPx={8}>
              <Box
                style={{
                  layout: {
                    width: px(24),
                    height: px(24),
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    flexShrink: 0,
                  },
                  corners: corners(12, 'round'),
                  material: new SolidMaterial(privacyToneColor('orange')),
                }}
              >
                <KgxIcon name="mic" size={13} color={privacyToneForeground()} />
              </Box>
              <Stack gapPx={1} style={{ layout: { flexGrow: 1, minWidth: px(0) } }}>
                <Text size={13} weight={600} style={{ typography: { truncate: true } }}>
                  {appName}
                </Text>
                <Text size={11} tone="secondary" style={{ typography: { truncate: true } }}>
                  {activeDevice?.name ?? t('Managed Microphone')}
                </Text>
              </Stack>
            </Row>
            <Row align="center" gapPx={8} style={{ layout: { width: pct(100) } }}>
              <KgxIcon name="audio-lines" size={12} color={colorToken('textSecondary')} />
              <MicLevelMeter level={level} />
            </Row>
          </Stack>
        </PanelGroup>

        <PanelGroup>
          <PanelSection>{t('Mic Mode')}</PanelSection>
          <MicModeSection mode={mode} backendLabel={backendLabel} onSelectMode={onSelectMode} />
        </PanelGroup>

        {devices.length > 0 && (
          <PanelGroup>
            <PanelRow
              label={t('Input Device')}
              detail={activeDevice?.name}
              expanded={showDevices}
              onActivate={() => setShowDevices((open) => !open)}
            />
            {showDevices && (
              <>
                <PanelLine />
                <Stack gapPx={2}>
                  {devices.map((device) => (
                    <PanelRow
                      key={device.id}
                      label={device.name}
                      checked={device.selected}
                      onActivate={() => onSelectDevice(device.id)}
                    />
                  ))}
                </Stack>
              </>
            )}
          </PanelGroup>
        )}
      </Stack>
    </Panel>
  );
}
