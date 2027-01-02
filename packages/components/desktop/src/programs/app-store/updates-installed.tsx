/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { colorToken, corners, insets, pct, px, SolidMaterial } from '@kgx/ir';
import {
  Badge,
  Box,
  Button,
  KgxIcon,
  LabeledContent,
  Picker,
  Row,
  Section,
  Stack,
  Text,
  TextInput,
} from '@kgx/ui';
import { ActionPill } from './action-pill.js';
import { CompositedAppIcon } from './composited-icon.js';
import type {
  CompatPrefixRecord,
  CompatRuntimeInventory,
  DistroFamily,
  ExeLaunchResult,
  InstallProgressEvent,
  StoreApp,
  StoreDistroInfo,
  YuzuChannel,
} from './types.js';

export function UpdatesView({
  apps,
  channel,
  progressByApp,
  onSelectApp,
  onUpdate,
  onUpdateAll,
  onCancel,
  onOpenSoftwareUpdate,
}: {
  readonly apps: readonly StoreApp[];
  readonly channel: YuzuChannel;
  readonly progressByApp: Readonly<Record<string, InstallProgressEvent>>;
  readonly onSelectApp: (appId: string) => void;
  readonly onUpdate: (app: StoreApp) => void;
  readonly onUpdateAll: () => void;
  readonly onCancel: (appId: string) => void;
  readonly onOpenSoftwareUpdate?: () => void;
}): React.ReactElement {
  const pending = apps.filter((a) => a.installed && Boolean(a.updateAvailable));

  return (
    <Stack gapPx={18} style={{ layout: { width: pct(100) } }}>
      <Row justify="between" align="center" wrap gapPx={10}>
        <Stack gapPx={2}>
          <Row align="center" gapPx={8}>
            <Text size={22} weight={700}>
              Updates
            </Text>
            <Badge size="sm" variant="soft">
              Channel: {channel}
            </Badge>
          </Row>
          <Text size={12} tone="secondary">
            User apps (Flatpak, YuzuOS .app bundles, recipes). OS, kernel & firmware updates live in
            System Settings.
          </Text>
        </Stack>
        {pending.length > 0 && (
          <Button variant="primary" size="sm" onClick={onUpdateAll}>
            Update All ({pending.length})
          </Button>
        )}
      </Row>

      {pending.length === 0 ? (
        <Section>
          <Stack align="center" gapPx={6} paddingPx={16}>
            <KgxIcon name="check" size={26} color={colorToken('accent')} />
            <Text size={14} weight={600}>
              All Your Apps Are Up to Date
            </Text>
            <Text size={12} tone="secondary">
              Per-user Flatpak apps and signed YuzuOS .app bundles are current on the {channel}{' '}
              channel.
            </Text>
          </Stack>
        </Section>
      ) : (
        <Stack gapPx={10}>
          {pending.map((app) => (
            <Box
              key={app.id}
              style={{
                layout: { padding: insets(12, 14) },
                corners: corners(14, 'superellipse'),
                material: new SolidMaterial(colorToken('surfaceElevated')),
                border: { width: 1, style: 'solid', color: colorToken('border') },
              }}
            >
              <Row justify="between" align="center" gapPx={12}>
                <Row align="center" gapPx={12} style={{ layout: { minWidth: px(0), flexGrow: 1 } }}>
                  <CompositedAppIcon app={app} size={46} />
                  <Stack gapPx={2} style={{ layout: { minWidth: px(0), flexGrow: 1 } }}>
                    <Row align="center" gapPx={8}>
                      <Text size={14} weight={600}>
                        {app.name}
                      </Text>
                      <Badge size="sm" variant="soft">
                        {app.version} → {app.updateAvailable}
                      </Badge>
                    </Row>
                    <Text size={12} tone="secondary" style={{ typography: { truncate: true } }}>
                      {app.releases[0]?.notes ?? app.subtitle}
                    </Text>
                  </Stack>
                </Row>
                <Row gapPx={8}>
                  <Button size="sm" variant="ghost" onClick={() => onSelectApp(app.id)}>
                    Details
                  </Button>
                  <ActionPill
                    app={app}
                    progress={progressByApp[app.id]}
                    onGet={() => onUpdate(app)}
                    onUpdate={() => onUpdate(app)}
                    onOpen={() => onSelectApp(app.id)}
                    onCancel={() => onCancel(app.id)}
                  />
                </Row>
              </Row>
            </Box>
          ))}
        </Stack>
      )}

      <Section header="System & Hardware Updates (macOS Parity)">
        <Row justify="between" align="center" gapPx={12} wrap>
          <Stack gapPx={2} style={{ layout: { flexGrow: 1, minWidth: px(220) } }}>
            <Text size={13} weight={600}>
              Looking for OS, Kernel, Driver, or Firmware updates?
            </Text>
            <Text size={12} tone="secondary">
              Linux kernel, GPU/Wi-Fi drivers, distro packages, and LVFS firmware (fwupd) are
              managed in Settings → General → Software Update.
            </Text>
          </Stack>
          {onOpenSoftwareUpdate && (
            <Button size="sm" variant="secondary" onClick={onOpenSoftwareUpdate}>
              Open Software Update
            </Button>
          )}
        </Row>
      </Section>
    </Stack>
  );
}

export function InstalledAccountView({
  apps,
  distro,
  channel,
  repoUrl,
  inventory,
  prefixes,
  busyExe,
  lastExeResult,
  canSimulateDistro,
  onSelectApp,
  onOpenApp,
  onRemoveApp,
  onSetChannel,
  onSetSimulatedDistro,
  onRunExe,
}: {
  readonly apps: readonly StoreApp[];
  readonly distro: StoreDistroInfo | null;
  readonly channel: YuzuChannel;
  readonly repoUrl: string;
  readonly inventory: CompatRuntimeInventory | null;
  readonly prefixes: readonly CompatPrefixRecord[];
  readonly busyExe: boolean;
  readonly lastExeResult: ExeLaunchResult | null;
  readonly canSimulateDistro: boolean;
  readonly onSelectApp: (appId: string) => void;
  readonly onOpenApp: (app: StoreApp) => void;
  readonly onRemoveApp: (app: StoreApp) => void;
  readonly onSetChannel: (channel: YuzuChannel) => void;
  readonly onSetSimulatedDistro?: (family: DistroFamily) => void;
  readonly onRunExe: (path?: string) => void;
}): React.ReactElement {
  const [exePath, setExePath] = React.useState('');
  const installed = apps.filter((a) => a.installed);

  return (
    <Stack gapPx={18} style={{ layout: { width: pct(100) } }}>
      <Stack gapPx={2}>
        <Text size={22} weight={700}>
          Account, Installed & Windows Runner
        </Text>
        <Text size={12} tone="secondary">
          Unified ~/Applications projection, YuzuOS repository channel, and embedded Wine/Proton
          (.exe) compatibility engine.
        </Text>
      </Stack>

      <Section header="Host Distro & YuzuOS Repository">
        <Stack gapPx={10}>
          {distro && (
            <LabeledContent label="Detected Host">
              <Row align="center" gapPx={8} wrap>
                <Text size={13} weight={600}>
                  {distro.prettyName}
                </Text>
                <Badge size="sm" variant="soft">
                  {distro.declarativeSafe
                    ? 'Declarative-Safe (NixOS/Immutable)'
                    : `Default: ${distro.defaultSource}`}
                </Badge>
              </Row>
            </LabeledContent>
          )}
          <Picker<YuzuChannel>
            label="YuzuOS App Channel"
            selection={channel}
            options={[
              { value: 'stable', label: 'Stable (Ed25519 Signed Releases)' },
              { value: 'beta', label: 'Beta (Early Access)' },
              { value: 'dev', label: 'Dev (Nightly / Local Repo)' },
            ]}
            onSelectionChange={onSetChannel}
          />
          <LabeledContent label="Repository Endpoint">
            <Text size={12} tone="secondary">
              {repoUrl}
            </Text>
          </LabeledContent>
          {canSimulateDistro && onSetSimulatedDistro && distro && (
            <Picker<DistroFamily>
              label="Testbench Distro Preview"
              selection={distro.family}
              options={[
                { value: 'arch', label: 'Arch / CachyOS' },
                { value: 'nixos', label: 'NixOS (Declarative-Safe)' },
                { value: 'fedora', label: 'Fedora Workstation' },
                { value: 'debian-ubuntu', label: 'Debian / Ubuntu' },
                { value: 'immutable', label: 'Immutable Atomic' },
              ]}
              onSelectionChange={onSetSimulatedDistro}
            />
          )}
        </Stack>
      </Section>

      <Section
        header="Zero-Friction Windows .exe / .msi Runner (yuzu-compatd)"
        footer="Double-click any .exe or .msi in Files, or launch one here. Linux folders are strictly gated by yuzu-tccd."
      >
        <Stack gapPx={10}>
          {inventory && (
            <Row gapPx={6} wrap>
              <Badge size="sm" variant="soft">
                umu-launcher: {inventory.umuLauncher ? 'Ready' : 'Auto-Fetch'}
              </Badge>
              <Badge size="sm" variant="soft">
                GE-Proton: {inventory.geProton ? 'Ready' : 'Auto-Fetch'}
              </Badge>
              <Badge size="sm" variant="soft">
                Wine-Adobe 2026: {inventory.wineAdobe2026 ? 'Ready' : 'Available'}
              </Badge>
              <Badge size="sm" variant="soft">
                Bubblewrap: {inventory.bwrapAvailable ? 'Active' : 'Fallback'}
              </Badge>
            </Row>
          )}
          <Row gapPx={8} align="center" wrap>
            <Box style={{ layout: { flexGrow: 1, minWidth: px(220) } }}>
              <TextInput
                ariaLabel="Windows executable path"
                placeholder="/path/to/installer.exe or .msi (leave blank to pick)"
                value={exePath}
                onChange={setExePath}
              />
            </Box>
            <Button
              size="sm"
              variant="primary"
              disabled={busyExe}
              icon={<KgxIcon name="play" size={13} />}
              onClick={() => onRunExe(exePath.trim() || undefined)}
            >
              {busyExe ? 'Launching…' : 'Run .exe / .msi'}
            </Button>
          </Row>
          {lastExeResult && (
            <Text size={12} tone="secondary">
              {lastExeResult.message} ({lastExeResult.commandSummary})
            </Text>
          )}
          {prefixes.length > 0 && (
            <Stack gapPx={6}>
              <Text size={12} weight={600}>
                Registered Windows Apps ({prefixes.length})
              </Text>
              {prefixes.map((p) => (
                <Row key={p.id} justify="between" align="center">
                  <Stack gapPx={1}>
                    <Text size={13} weight={500}>
                      {p.appName}
                    </Text>
                    <Text size={11} tone="secondary">
                      {p.runtime} · {p.bundlePath ?? p.prefixPath}
                    </Text>
                  </Stack>
                  <Button size="sm" variant="secondary" onClick={() => onRunExe(p.exePath)}>
                    Launch
                  </Button>
                </Row>
              ))}
            </Stack>
          )}
        </Stack>
      </Section>

      <Section header={`Installed in ~/Applications (${installed.length})`}>
        {installed.length === 0 ? (
          <Text size={12} tone="secondary">
            No user apps installed yet.
          </Text>
        ) : (
          <Stack gapPx={8}>
            {installed.map((app) => (
              <Row key={app.id} justify="between" align="center" gapPx={10}>
                <Row align="center" gapPx={10} style={{ layout: { minWidth: px(0), flexGrow: 1 } }}>
                  <CompositedAppIcon app={app} size={36} />
                  <Stack gapPx={1} style={{ layout: { minWidth: px(0), flexGrow: 1 } }}>
                    <Text size={13} weight={600} style={{ typography: { truncate: true } }}>
                      {app.name}
                    </Text>
                    <Text size={11} tone="secondary" style={{ typography: { truncate: true } }}>
                      {app.version} · {app.bundlePath ?? `~/Applications/${app.name}.app`}
                    </Text>
                  </Stack>
                </Row>
                <Row gapPx={6}>
                  <Button size="sm" variant="ghost" onClick={() => onSelectApp(app.id)}>
                    Info
                  </Button>
                  <Button size="sm" variant="secondary" onClick={() => onOpenApp(app)}>
                    Open
                  </Button>
                  <Button
                    size="sm"
                    variant="secondary"
                    icon={<KgxIcon name="trash" size={13} />}
                    onClick={() => onRemoveApp(app)}
                  />
                </Row>
              </Row>
            ))}
          </Stack>
        )}
      </Section>
    </Stack>
  );
}
