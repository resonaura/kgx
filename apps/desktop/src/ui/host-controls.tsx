/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { colorToken, corners, insets, px, SolidMaterial } from '@kgx/ir';
import { Box, Button, Glass, KgxIcon, Row, Text } from '@kgx/ui';
import type { FsSandboxController } from '@kgx/yuzu-host/node';
import type { DevHotClient } from '../host/hot-client.js';
import type { VmHostControlsController } from '../host/vm-controls.js';

export interface VmHostBarProps {
  readonly vm: VmHostControlsController;
  readonly sandbox: FsSandboxController;
  readonly dev: DevHotClient;
  readonly onOpenSandboxSettings: () => void;
}

/**
 * Unobtrusive top-center Mizu Liquid Glass VM Host Control Pill:
 * shows Input Capture state, Fullscreen toggle, Sandbox R/O shield, and live Dev Server status.
 */
export function VmHostControlsPill({
  vm,
  sandbox,
  dev,
  onOpenSandboxSettings,
}: VmHostBarProps): React.ReactElement | null {
  const vmState = React.useSyncExternalStore(vm.subscribe, vm.state, vm.state);
  const sandboxState = React.useSyncExternalStore(sandbox.subscribe, sandbox.state, sandbox.state);
  const devState = React.useSyncExternalStore(dev.subscribe, dev.state, dev.state);
  const [hovered, setHovered] = React.useState(false);

  if (!vmState.hostBarVisible && !vmState.pointer.captured) return null;

  const captured = vmState.pointer.captured;
  const last = devState.lastEvent;

  return (
    <Box
      dataKind="yuzu-vm-host-bar"
      style={{
        layout: {
          position: 'absolute',
          inset: { top: px(32), left: px(0), right: px(0) },
          zIndex: 10000,
          display: 'flex',
          direction: 'column',
          alignItems: 'center',
        },
        pointerEvents: 'none',
      }}
    >
      <Glass
        variant="regular"
        radiusPx={999}
        paddingPx={0}
        onPointerEnter={() => setHovered(true)}
        onPointerLeave={() => setHovered(false)}
        style={{
          layout: { padding: insets(4, 6), flexShrink: 0 },
          opacity: hovered || captured ? 1 : 0.86,
          transitionMs: 180,
          pointerEvents: 'auto',
        }}
      >
        <Row align="center" gapPx={4}>
          <Button
            size="sm"
            variant={captured ? 'primary' : 'ghost'}
            isDisabled={!vmState.pointer.supported}
            onPress={() => vm.togglePointerCapture()}
          >
            <Row align="center" gapPx={5}>
              <KgxIcon name={captured ? 'lock' : 'keyboard'} size={12} />
              <Text size={11.5} weight={600}>
                {captured ? `Captured (${vmState.pointer.releaseHint})` : 'Capture Input'}
              </Text>
            </Row>
          </Button>

          {vmState.pointer.permissionRequired && (
            <Button size="sm" variant="ghost" onPress={() => vm.requestCapturePermission()}>
              <Row align="center" gapPx={5}>
                <KgxIcon name="accessibility" size={12} color={colorToken('accent', 1)} />
                <Text size={11.5} weight={600}>
                  Allow Access
                </Text>
              </Row>
            </Button>
          )}

          <Button
            size="sm"
            variant="ghost"
            isIconOnly
            aria-label={vmState.fullscreen ? 'Exit Fullscreen' : 'Enter Fullscreen'}
            onPress={() => vm.toggleFullscreen()}
          >
            <KgxIcon name={vmState.fullscreen ? 'minimize-2' : 'maximize-2'} size={12} />
          </Button>

          <Button size="sm" variant="ghost" onPress={onOpenSandboxSettings}>
            <Row align="center" gapPx={5}>
              <KgxIcon
                name={sandboxState.enabled ? 'shield-check' : 'shield-alert'}
                size={12}
                color={sandboxState.enabled ? colorToken('success', 1) : colorToken('warning', 1)}
              />
              <Text size={11.5} weight={600}>
                {sandboxState.enabled ? 'Sandbox' : 'Host R/W'}
              </Text>
            </Row>
          </Button>

          {devState.serverUrl && (
            <Button
              size="sm"
              variant="ghost"
              onPress={() => void dev.requestReloadUi()}
              aria-label="Atomic Reload UI"
            >
              <Row align="center" gapPx={5}>
                <Box
                  style={{
                    layout: { width: px(6), height: px(6) },
                    corners: corners(3, 'round'),
                    material: new SolidMaterial(
                      devState.connected ? colorToken('success', 1) : colorToken('warning', 1),
                    ),
                  }}
                />
                <Text size={11} tone="secondary">
                  {last
                    ? `${last.programId ?? last.scope}${last.durationMs !== undefined ? ` ${last.durationMs}ms` : ''}`
                    : devState.connected
                      ? 'Dev'
                      : 'Offline'}
                </Text>
              </Row>
            </Button>
          )}

          <Button
            size="sm"
            variant="ghost"
            isIconOnly
            aria-label="Hide VM Control Pill"
            onPress={() => vm.setHostBarVisible(false)}
          >
            <KgxIcon name="close" size={11} strokeWidth={1.85} />
          </Button>
        </Row>
      </Glass>
    </Box>
  );
}
