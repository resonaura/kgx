/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { colorToken, corners, insets, px, SolidMaterial } from '@kgx/ir';
import { Box, Button, Glass, Heading, Image, KgxIcon, Modal, Row, Stack, Text } from '@kgx/ui';
import type { VmHostControlsController } from '../host/vm-controls.js';

export interface AccessibilityDragZoneProps {
  readonly vm: VmHostControlsController;
  readonly iconSrc: string;
  readonly compact?: boolean;
}

/**
 * Mizu-native drag zone for macOS Accessibility permission:
 * users grab `YuzuOS Dev` directly out of this well via AppKit `NSDraggingSession` and drop it
 * into macOS System Settings -> Privacy & Security -> Accessibility.
 */
export function AccessibilityDragZone({
  vm,
  iconSrc,
  compact = false,
}: AccessibilityDragZoneProps): React.ReactElement {
  const vmState = React.useSyncExternalStore(vm.subscribe, vm.state, vm.state);
  const [hovered, setHovered] = React.useState(false);
  const [dragging, setDragging] = React.useState(false);
  const dragStartRef = React.useRef<{ readonly x: number; readonly y: number } | null>(null);
  const draggedRef = React.useRef(false);

  const granted = !vmState.pointer.permissionRequired;

  const beginDrag = React.useCallback(() => {
    if (draggedRef.current) return;
    draggedRef.current = true;
    setDragging(true);
    void vm.startBundleDrag().finally(() => {
      setTimeout(() => {
        setDragging(false);
        draggedRef.current = false;
        dragStartRef.current = null;
      }, 300);
    });
  }, [vm]);

  return (
    <Box
      dataKind="yuzu-accessibility-drag-zone"
      onPointerEnter={() => setHovered(true)}
      onPointerLeave={() => setHovered(false)}
      onPointerDownEvent={(ev) => {
        draggedRef.current = false;
        dragStartRef.current = { x: ev.clientX, y: ev.clientY };
      }}
      onPointerMoveEvent={(ev) => {
        const origin = dragStartRef.current;
        if (!origin || draggedRef.current) return;
        if (Math.hypot(ev.clientX - origin.x, ev.clientY - origin.y) >= 4) {
          beginDrag();
        }
      }}
      onPointerUpEvent={() => {
        dragStartRef.current = null;
      }}
      style={{
        layout: {
          padding: insets(compact ? 16 : 22, 18),
          display: 'flex',
          direction: 'column',
          alignItems: 'center',
          gap: px(12),
        },
        corners: corners(16, 'round'),
        material: new SolidMaterial(
          granted
            ? colorToken('success', 0.1)
            : dragging
              ? colorToken('accent', 0.14)
              : hovered
                ? colorToken('surfaceSecondary', 0.85)
                : colorToken('surfaceSecondary', 0.52),
        ),
        border: {
          width: 1,
          style: granted ? 'solid' : 'dashed',
          color: granted
            ? colorToken('success', 0.45)
            : dragging || hovered
              ? colorToken('accent', 0.65)
              : colorToken('border', 0.7),
        },
        cursor: granted ? 'default' : 'grab',
        transitionMs: 140,
      }}
    >
      <Row align="center" gapPx={18}>
        <Image
          src={iconSrc}
          alt="YuzuOS Dev"
          style={{ layout: { width: px(52), height: px(52) } }}
        />
        <KgxIcon
          name={granted ? 'check' : 'arrow-right'}
          size={18}
          color={granted ? colorToken('success', 1) : colorToken('textSecondary', 0.7)}
        />
        <KgxIcon
          name={granted ? 'shield-check' : 'accessibility'}
          size={30}
          color={granted ? colorToken('success', 1) : colorToken('accent', 1)}
        />
      </Row>

      <Stack align="center" gapPx={4}>
        <Text size={13} weight={600}>
          {granted
            ? 'Accessibility Access Granted'
            : dragging
              ? 'Drop YuzuOS Dev into the Accessibility list'
              : 'Drag YuzuOS Dev into macOS Accessibility'}
        </Text>
        <Text tone="secondary" size={12}>
          {granted
            ? 'Mouse, keyboard shortcuts, and trackpad gestures are now routed to YuzuOS.'
            : 'Open Accessibility Settings, drag this card into the list, and toggle it on.'}
        </Text>
      </Stack>
    </Box>
  );
}

export interface AccessibilityGuideModalProps {
  readonly vm: VmHostControlsController;
  readonly iconSrc: string;
}

/**
 * Native Mizu Liquid Glass `Modal` shown when macOS Accessibility permission is needed
 * for full VM capture (pointer confinement, keyboard chords, and 4-finger trackpad gestures).
 */
export function AccessibilityGuideModal({
  vm,
  iconSrc,
}: AccessibilityGuideModalProps): React.ReactElement {
  const vmState = React.useSyncExternalStore(vm.subscribe, vm.state, vm.state);
  const granted = !vmState.pointer.permissionRequired;

  React.useEffect(() => {
    if (vmState.accessibilityGuideOpen && granted) {
      const t = setTimeout(() => vm.setAccessibilityGuideOpen(false), 1200);
      return () => clearTimeout(t);
    }
    return undefined;
  }, [vm, vmState.accessibilityGuideOpen, granted]);

  return (
    <Modal
      open={vmState.accessibilityGuideOpen}
      title="Allow Input Capture"
      size="md"
      onOpenChange={(next) => vm.setAccessibilityGuideOpen(next)}
      footer={
        granted ? (
          <Button variant="primary" onPress={() => vm.setAccessibilityGuideOpen(false)}>
            Done
          </Button>
        ) : (
          <Row gapPx={8}>
            <Button variant="secondary" onPress={() => vm.revealAppBundle()}>
              Reveal App
            </Button>
            <Button variant="primary" onPress={() => vm.openAccessibilitySettings()}>
              Open Accessibility
            </Button>
          </Row>
        )
      }
    >
      <Stack gapPx={12}>
        <Text tone="secondary" size={12.5}>
          macOS requires Accessibility permission to confine the pointer and send Cmd+Tab,
          Spotlight, and 4-finger trackpad gestures to YuzuOS instead of the host.
        </Text>
        <AccessibilityDragZone vm={vm} iconSrc={iconSrc} />
      </Stack>
    </Modal>
  );
}

/**
 * Compact Mizu Liquid Glass content rendered inside a dedicated macOS always-on-top floating
 * window (`NSFloatingWindowLevel`) so the drag zone stays ABOVE System Settings and all apps.
 */
export function AccessibilityGuideWindowContent({
  vm,
  iconSrc,
}: AccessibilityGuideModalProps): React.ReactElement {
  const vmState = React.useSyncExternalStore(vm.subscribe, vm.state, vm.state);
  const granted = !vmState.pointer.permissionRequired;

  return (
    <Box
      style={{
        layout: {
          position: 'absolute',
          inset: insets(0),
          padding: insets(16, 18),
          display: 'flex',
          direction: 'column',
          justifyContent: 'between',
          gap: px(12),
        },
        material: new SolidMaterial(colorToken('surface', 1)),
      }}
    >
      <Stack gapPx={12}>
        <Row justify="between" align="center" gapPx={10}>
          <Heading level={2} size={16} weight={600}>
            Allow Input Capture
          </Heading>
          <Glass variant="regular" radiusPx={999} paddingPx={0}>
            <Button
              size="sm"
              variant="ghost"
              isIconOnly
              aria-label="Close"
              onPress={() => vm.setAccessibilityGuideOpen(false)}
            >
              <KgxIcon name="close" size={13} strokeWidth={1.85} />
            </Button>
          </Glass>
        </Row>

        <Text tone="secondary" size={12}>
          macOS requires Accessibility access for full mouse, keyboard, and 4-finger gesture
          capture. Keep this panel floating while dragging into System Settings.
        </Text>

        <AccessibilityDragZone vm={vm} iconSrc={iconSrc} compact />
      </Stack>

      <Row justify="end" gapPx={8}>
        {granted ? (
          <Button variant="primary" size="sm" onPress={() => vm.setAccessibilityGuideOpen(false)}>
            Done
          </Button>
        ) : (
          <>
            <Button variant="secondary" size="sm" onPress={() => vm.revealAppBundle()}>
              Reveal App
            </Button>
            <Button variant="primary" size="sm" onPress={() => vm.openAccessibilitySettings()}>
              Open Accessibility
            </Button>
          </>
        )}
      </Row>
    </Box>
  );
}
