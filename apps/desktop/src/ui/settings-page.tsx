/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { Button, Chip, Row, Section, Stack, Switch, Text } from '@kgx/ui';
import type { FsSandboxController } from '@kgx/yuzu-host/node';
import type { DevHotClient } from '../host/hot-client.js';
import type { StandPaths } from '../host/paths.js';
import type { VmHostControlsController } from '../host/vm-controls.js';
import { AccessibilityDragZone } from './accessibility-guide.js';

export interface HostSandboxSettingsProps {
  readonly paths: StandPaths;
  readonly appIconPath: string;
  readonly sandbox: FsSandboxController;
  readonly vm: VmHostControlsController;
  readonly dev: DevHotClient;
  readonly onRevealSandbox: () => void;
  readonly onScreenshot: () => void;
}

/**
 * Settings page (`Host & Sandbox`) allowing live toggle of Sandbox Mode (ON by default:
 * everything outside YuzuOS is read-only), VM pointer capture, fullscreen, and atomic Dev Server.
 */
export function HostSandboxSettings({
  paths,
  appIconPath,
  sandbox,
  vm,
  dev,
  onRevealSandbox,
  onScreenshot,
}: HostSandboxSettingsProps): React.ReactElement {
  const sb = React.useSyncExternalStore(sandbox.subscribe, sandbox.state, sandbox.state);
  const vmState = React.useSyncExternalStore(vm.subscribe, vm.state, vm.state);
  const devState = React.useSyncExternalStore(dev.subscribe, dev.state, dev.state);

  const osLabel =
    vmState.platform === 'darwin'
      ? `macOS (${vmState.arch})`
      : vmState.platform === 'win32'
        ? `Windows (${vmState.arch})`
        : `Linux (${vmState.arch})`;

  return (
    <Stack gapPx={16}>
      <Section
        header="Filesystem Sandbox"
        footer={
          sb.enabled
            ? 'Active (default): full read/write file operations work inside the YuzuOS folder, while your host computer files outside YuzuOS are strictly read-only.'
            : 'Disabled: YuzuOS has full read/write access to your host computer filesystem (subject to normal OS permissions).'
        }
      >
        <Row justify="between" align="center" gapPx={12}>
          <Stack gapPx={2}>
            <Text weight={600} size={13}>
              Sandbox Mode (Host Read-Only)
            </Text>
            <Text tone="secondary" size={12}>
              Protect everything outside YuzuOS from accidental edits or deletion
            </Text>
          </Stack>
          <Switch
            aria-label="Sandbox Mode"
            isSelected={sb.enabled}
            onChange={(next) => sandbox.setEnabled(next)}
          />
        </Row>

        <Row justify="between" align="center" gapPx={12}>
          <Stack gapPx={2}>
            <Text weight={600} size={12.5}>
              YuzuOS Writable Folder
            </Text>
            <Text tone="secondary" size={12}>
              {paths.sandboxHostRoot}
            </Text>
          </Stack>
          <Button size="sm" variant="secondary" onPress={onRevealSandbox}>
            Reveal on Host
          </Button>
        </Row>

        <Row gapPx={8} align="center">
          <Chip size="sm" color={sb.enabled ? 'success' : 'warning'} variant="soft">
            {sb.enabled ? 'Host Disk: Read-Only' : 'Host Disk: Read / Write'}
          </Chip>
          <Chip size="sm" variant="soft">
            {osLabel}
          </Chip>
        </Row>
      </Section>

      <Section
        header="VM Window & Input Controls"
        footer={`Use ${vmState.pointer.releaseHint} (or Ctrl+Option+Esc) at any time to release captured mouse, keyboard, and trackpad gestures.`}
      >
        <Row justify="between" align="center" gapPx={12}>
          <Stack gapPx={2}>
            <Text weight={600} size={13}>
              VM Input Capture (Mouse, Keyboard & Gestures)
            </Text>
            <Text tone="secondary" size={12}>
              {vmState.pointer.permissionRequired
                ? 'Grant macOS Accessibility permission to intercept Cmd+Tab, Spotlight, and 4-finger Launchpad/Mission Control gestures'
                : vmState.pointer.supported
                  ? `Backend: ${vmState.pointer.backend} · Release: ${vmState.pointer.releaseHint}`
                  : 'Native input capture unavailable on this display server'}
            </Text>
          </Stack>
          <Row gapPx={8}>
            {vmState.pointer.permissionRequired && (
              <Button size="sm" variant="secondary" onPress={() => vm.requestCapturePermission()}>
                Grant Accessibility
              </Button>
            )}
            <Button
              size="sm"
              variant={vmState.pointer.captured ? 'primary' : 'secondary'}
              isDisabled={!vmState.pointer.supported}
              onPress={() => vm.togglePointerCapture()}
            >
              {vmState.pointer.captured ? 'Release Input' : 'Capture Input'}
            </Button>
          </Row>
        </Row>

        {vmState.platform === 'darwin' && vmState.pointer.permissionRequired && (
          <AccessibilityDragZone vm={vm} iconSrc={appIconPath} compact />
        )}

        <Row gapPx={8} align="center">
          <Chip size="sm" color={vmState.pointer.supported ? 'success' : 'default'} variant="soft">
            Mouse Confinement
          </Chip>
          <Chip
            size="sm"
            color={vmState.pointer.capturesKeyboard ? 'success' : 'warning'}
            variant="soft"
          >
            {vmState.pointer.capturesKeyboard
              ? 'Keyboard Grab Active'
              : 'Keyboard Grab Needs Access'}
          </Chip>
          <Chip
            size="sm"
            color={vmState.pointer.capturesGestures ? 'success' : 'default'}
            variant="soft"
          >
            {vmState.pointer.capturesGestures
              ? 'Trackpad Gestures Captured'
              : 'Trackpad Pass-Through'}
          </Chip>
        </Row>

        <Row justify="between" align="center" gapPx={12}>
          <Stack gapPx={2}>
            <Text weight={600} size={13}>
              Native Fullscreen
            </Text>
            <Text tone="secondary" size={12}>
              Run YuzuOS full-screen inside its own native OS Space
            </Text>
          </Stack>
          <Button size="sm" variant="secondary" onPress={() => vm.toggleFullscreen()}>
            {vmState.fullscreen ? 'Exit Fullscreen' : 'Enter Fullscreen'}
          </Button>
        </Row>

        <Row justify="between" align="center" gapPx={12}>
          <Stack gapPx={2}>
            <Text weight={600} size={13}>
              Floating VM Control Pill
            </Text>
            <Text tone="secondary" size={12}>
              Show quick capture, fullscreen, sandbox & dev controls in the corner
            </Text>
          </Stack>
          <Switch
            aria-label="Show VM Control Pill"
            isSelected={vmState.hostBarVisible}
            onChange={(next) => vm.setHostBarVisible(next)}
          />
        </Row>

        <Row justify="end">
          <Button size="sm" variant="secondary" onPress={onScreenshot}>
            Capture Screenshot to Pictures
          </Button>
        </Row>
      </Section>

      <Section
        header="Selective Atomic Dev Server"
        footer="Program and UI edits reload in-process without restarting the native window; only host service edits restart the native host."
      >
        <Row justify="between" align="center" gapPx={12}>
          <Stack gapPx={2}>
            <Text weight={600} size={13}>
              Dev Channel Status
            </Text>
            <Text tone="secondary" size={12}>
              {devState.serverUrl
                ? devState.connected
                  ? `Connected (${devState.reloadCount} atomic updates)`
                  : `Reconnecting to ${devState.serverUrl}…`
                : 'Standalone launch (no dev server attached)'}
            </Text>
          </Stack>
          <Row gapPx={8}>
            <Button
              size="sm"
              variant="secondary"
              isDisabled={!devState.connected}
              onPress={() => void dev.requestReloadUi()}
            >
              Reload UI
            </Button>
            <Button
              size="sm"
              variant="secondary"
              isDisabled={!devState.connected}
              onPress={() => void dev.requestRestartHost()}
            >
              Restart Host
            </Button>
          </Row>
        </Row>

        {devState.lastEvent && (
          <Stack gapPx={2}>
            <Text size={12} weight={600}>
              Last change: [{devState.lastEvent.scope}
              {devState.lastEvent.programId ? `:${devState.lastEvent.programId}` : ''}]
              {devState.lastEvent.durationMs !== undefined
                ? ` (${devState.lastEvent.durationMs}ms)`
                : ''}
            </Text>
            <Text tone="secondary" size={11.5}>
              {devState.lastEvent.path} — {devState.lastEvent.summary}
            </Text>
          </Stack>
        )}
      </Section>
    </Stack>
  );
}
