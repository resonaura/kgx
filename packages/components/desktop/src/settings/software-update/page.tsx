/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { colorToken, corners, insets, px, SolidMaterial } from '@kgx/ir';
import {
  Badge,
  Box,
  Button,
  KgxIcon,
  LabeledContent,
  Picker,
  ProgressBar,
  Row,
  Section,
  Stack,
  Text,
  Toggle,
} from '@kgx/ui';
import type {
  OsUpdateCategory,
  OsUpdateItem,
  SoftwareUpdatePort,
  YuzuChannel,
} from '../../programs/app-store/types.js';
import { usePort } from '../../view/context.js';

export interface SoftwareUpdatePageProps {
  readonly port: SoftwareUpdatePort;
  readonly copy?: (text: string) => void;
  readonly onOpenAppStoreUpdates?: () => void;
}

const CATEGORY_LABELS: Readonly<Record<OsUpdateCategory, string>> = {
  kernel: 'Linux Kernel',
  driver: 'GPU & Wi-Fi Drivers',
  firmware: 'Device Firmware (fwupd)',
  'yuzu-core': 'YuzuOS System Core',
  system: 'OS System Packages',
};

function formatMb(bytes: number): string {
  if (bytes <= 0) return 'Managed';
  return `${Math.max(1, Math.round(bytes / 1_000_000))} MB`;
}

/**
 * macOS-parity `Settings -> General -> Software Update` page:
 * Dedicated strictly to OS packages, Linux kernel, GPU/Wi-Fi drivers, and hardware firmware
 * (`fwupd`), keeping user apps cleanly separated inside App Store -> Updates.
 */
export function SoftwareUpdatePage({
  port,
  copy,
  onOpenAppStoreUpdates,
}: SoftwareUpdatePageProps): React.ReactElement {
  const state = usePort(port);
  const [expanded, setExpanded] = React.useState<ReadonlySet<string>>(() => new Set());
  const [copiedCmd, setCopiedCmd] = React.useState(false);

  const toggleNotes = (id: string): void => {
    setExpanded((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const isNix = state.distro.family === 'nixos';
  const lastChecked = state.lastCheckedAt
    ? new Date(state.lastCheckedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
    : 'Never';

  return (
    <>
      <Section
        header="System Software Update"
        footer="User applications update inside App Store → Updates. This pane manages OS packages, Linux kernel, GPU/Wi-Fi drivers, and LVFS device firmware (fwupd)."
      >
        <Stack gapPx={12}>
          <Row justify="between" align="center" gapPx={12} wrap>
            <Row align="center" gapPx={12} style={{ layout: { flexGrow: 1, minWidth: px(220) } }}>
              <Box
                style={{
                  layout: {
                    width: px(42),
                    height: px(42),
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    flexShrink: 0,
                  },
                  corners: corners(11, 'superellipse'),
                  material: new SolidMaterial(colorToken('accent')),
                }}
              >
                <KgxIcon name="refresh" size={20} color={colorToken('accentForeground')} />
              </Box>
              <Stack gapPx={2}>
                <Text size={14} weight={700}>
                  {state.distro.prettyName}
                </Text>
                <Text size={12} tone="secondary">
                  {state.statusMessage}
                </Text>
                <Text size={11} tone="secondary">
                  Last checked: {lastChecked}
                  {state.requiresRestart ? ' · Restart required after install' : ''}
                </Text>
              </Stack>
            </Row>
            <Row gapPx={8}>
              <Button
                size="sm"
                variant="secondary"
                disabled={state.checking || state.installing}
                onClick={() => void port.checkNow()}
              >
                {state.checking ? 'Checking…' : 'Check Now'}
              </Button>
              {!isNix && state.updates.length > 0 && (
                <Button
                  size="sm"
                  variant="primary"
                  disabled={state.installing}
                  onClick={() => void port.installUpdates(true)}
                >
                  {state.installing ? 'Updating…' : 'Update Now'}
                </Button>
              )}
            </Row>
          </Row>

          {state.installing && (
            <ProgressBar
              value={Math.round(state.progress * 100)}
              size="sm"
              aria-label="System update progress"
            />
          )}
        </Stack>
      </Section>

      {state.declarativeRebuildCommand && (
        <Section
          header="Declarative-Safe OS Mode (NixOS / Atomic)"
          footer="YuzuOS never modifies /etc/nixos/configuration.nix or user flakes. Copy or explicitly trigger the rebuild command below."
        >
          <Stack gapPx={8}>
            <Box
              style={{
                layout: { padding: insets(10, 12) },
                corners: corners(8),
                material: new SolidMaterial(colorToken('surfaceElevated')),
              }}
            >
              <Text size={12} style={{ typography: { fontFamily: 'mono' } }}>
                {state.declarativeRebuildCommand}
              </Text>
            </Box>
            <Row gapPx={8}>
              <Button
                size="sm"
                variant="secondary"
                icon={<KgxIcon name="copy" size={13} />}
                onClick={() => {
                  copy?.(state.declarativeRebuildCommand ?? '');
                  setCopiedCmd(true);
                  setTimeout(() => setCopiedCmd(false), 2000);
                }}
              >
                {copiedCmd ? 'Copied Command' : 'Copy Command'}
              </Button>
              {port.runDeclarativeRebuild && (
                <Button
                  size="sm"
                  variant="primary"
                  icon={<KgxIcon name="terminal" size={13} />}
                  onClick={() => port.runDeclarativeRebuild?.()}
                >
                  Run Rebuild in Terminal
                </Button>
              )}
            </Row>
          </Stack>
        </Section>
      )}

      <Section header="Automatic Updates & Release Channel">
        <Stack gapPx={10}>
          <Toggle
            label="Automatic Background Checks"
            description="Check for OS, kernel, driver, and fwupd firmware updates in the background."
            isOn={state.automaticChecks}
            onIsOnChange={(on) => void port.setAutomaticChecks(on)}
          />
          <Picker<YuzuChannel>
            label="YuzuOS Update Channel"
            selection={state.channel}
            options={[
              { value: 'stable', label: 'Stable (Recommended)' },
              { value: 'beta', label: 'Beta' },
              { value: 'dev', label: 'Dev' },
            ]}
            onSelectionChange={(ch) => void port.setChannel(ch)}
          />
          <LabeledContent label="Hardware Firmware (fwupd)">
            <Badge size="sm" variant="soft">
              {state.distro.hasFwupd ? 'LVFS / fwupd Active' : 'Not Detected'}
            </Badge>
          </LabeledContent>
        </Stack>
      </Section>

      {state.updates.length > 0 && (
        <Section
          header={`Available System, Kernel, Driver & Firmware Updates (${state.updates.length})`}
        >
          <Stack gapPx={10}>
            {state.updates.map((item: OsUpdateItem) => {
              const isOpen = expanded.has(item.id);
              return (
                <Box
                  key={item.id}
                  style={{
                    layout: { padding: insets(10, 12) },
                    corners: corners(10),
                    material: new SolidMaterial(colorToken('surfaceElevated')),
                    border: { width: 1, style: 'solid', color: colorToken('border') },
                  }}
                >
                  <Stack gapPx={6}>
                    <Row justify="between" align="center" gapPx={8} wrap>
                      <Stack gapPx={2} style={{ layout: { flexGrow: 1, minWidth: px(180) } }}>
                        <Row align="center" gapPx={6} wrap>
                          <Text size={13} weight={600}>
                            {item.name}
                          </Text>
                          <Badge size="sm" variant="soft">
                            {CATEGORY_LABELS[item.category]}
                          </Badge>
                          {item.requiresRestart && (
                            <Badge size="sm" variant="soft">
                              Restart Required
                            </Badge>
                          )}
                        </Row>
                        <Text size={11} tone="secondary">
                          {item.currentVersion} → {item.newVersion} · {formatMb(item.sizeBytes)} ·{' '}
                          {item.source}
                        </Text>
                      </Stack>
                      <Button size="sm" variant="ghost" onClick={() => toggleNotes(item.id)}>
                        {isOpen ? 'Hide Notes' : 'Changelog'}
                      </Button>
                    </Row>
                    <Text size={12} tone="secondary">
                      {item.summary}
                    </Text>
                    {isOpen && (
                      <Box
                        style={{
                          layout: { padding: insets(8, 10) },
                          corners: corners(8),
                          material: new SolidMaterial(colorToken('controlFill')),
                        }}
                      >
                        <Text size={11} style={{ typography: { fontFamily: 'mono' } }}>
                          {item.changelog}
                        </Text>
                      </Box>
                    )}
                  </Stack>
                </Box>
              );
            })}
          </Stack>
        </Section>
      )}

      {onOpenAppStoreUpdates && (
        <Section header="User Applications">
          <Row justify="between" align="center">
            <Text size={12} tone="secondary">
              Manage Flatpak, YuzuOS .app, and Wine/Proton app updates in App Store.
            </Text>
            <Button size="sm" variant="secondary" onClick={onOpenAppStoreUpdates}>
              Open App Store Updates
            </Button>
          </Row>
        </Section>
      )}
    </>
  );
}
