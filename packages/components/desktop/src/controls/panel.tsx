/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { colorToken, corners, insets, px, rgba, SolidMaterial } from '@kgx/ir';
import { Box, Glass, KgxIcon, Pressable, Row, Stack, Text, useKgxUi, VariableBlur } from '@kgx/ui';
import { usePort, useShell, useShellSelector } from '../view/context.js';
import { CONTROL_GRID, packControlGrid } from './store.js';
import { ControlTile } from './tile.js';
import { useLocalize, useTranslation } from '../locale/i18n.js';

/**
 * macOS 26 Tahoe Floating Liquid Glass Control Center backed by `<VariableBlur>` feathered halo
 * (zero outer card frame, never overlapping Menu Bar). Renders privacy indicator pill, 4-column
 * floating control grid, Edit Mode controls (`-` remove, shape-conforming white resize arc,
 * pointer drag-to-reorder, empty drop slots), and Edit Controls pill.
 */
export const TahoeControlCenter = React.memo(function TahoeControlCenter({
  onOpenStatus,
  editControlsMode = false,
  privacyBanner,
}: {
  readonly onOpenStatus: (id: string | null) => void;
  readonly editControlsMode?: boolean;
  readonly privacyBanner?: React.ReactNode;
}): React.ReactElement {
  const t = useTranslation();
  const localize = useLocalize();
  const shell = useShell();
  const { theme } = useKgxUi();
  const dark = theme.mode === 'dark';

  const cc = React.useSyncExternalStore(
    shell.controls.subscribe,
    shell.controls.state,
    shell.controls.state,
  );
  const recentCapture = React.useSyncExternalStore(
    shell.capture.subscribe,
    () => shell.capture.state().recentActivity,
    () => shell.capture.state().recentActivity,
  );
  useShellSelector((s) => s.wishes);
  usePort(shell.ports.wifi);
  usePort(shell.ports.bluetooth);
  usePort(shell.ports.battery);
  React.useSyncExternalStore(
    (cb) => (shell.ports.focus ? shell.ports.focus.subscribe(cb) : () => {}),
    () => shell.ports.focus?.state(),
    () => shell.ports.focus?.state(),
  );

  const effectiveEdit = editControlsMode || cc.editMode;
  const effectiveCc = effectiveEdit === cc.editMode ? cc : { ...cc, editMode: true };
  const packed = React.useMemo(() => packControlGrid(effectiveCc.items), [effectiveCc.items]);
  const emptyRows = effectiveEdit ? 2 : 0;
  const gridHeight =
    packed.height + (emptyRows > 0 ? emptyRows * (CONTROL_GRID.cell + CONTROL_GRID.gap) : 0);

  return (
    <Box
      role="region"
      ariaLabel={t('Control Center')}
      dataKind="tahoe-control-center"
      style={{
        layout: {
          position: 'relative',
          width: px(CONTROL_GRID.width + 16),
          padding: insets(6, 8, 12, 8),
        },
      }}
    >
      {/* macOS CAFilter variableBlur feathered halo — compact, softly rounded, below Menu Bar */}
      <VariableBlur
        maxRadius={22}
        spread={60}
        cornerRadius={86}
        bleed={{ left: 60, top: 6, right: 8, bottom: 60 }}
        scrimOpacity={dark ? 0.08 : 0.04}
        saturation={1.08}
        style={{
          layout: {
            position: 'absolute',
            inset: {
              left: px(-60),
              top: px(-6),
              right: px(-8),
              bottom: px(-60),
            },
          },
        }}
      />

      <Stack gapPx={12} align="center" style={{ layout: { position: 'relative' } }}>
        {privacyBanner}
        {recentCapture && (
          <Glass
            paddingPx={0}
            radiusPx={14}
            style={{ layout: { position: 'relative' }, corners: corners(14, 'round') }}
          >
            <Row
              align="center"
              gapPx={7}
              style={{ layout: { height: px(28), padding: insets(0, 12, 0, 8) } }}
            >
              <Box
                style={{
                  layout: {
                    width: px(18),
                    height: px(18),
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                  },
                  corners: corners(9, 'round'),
                  material: new SolidMaterial(rgba(94, 92, 230, 0.92)),
                }}
              >
                <KgxIcon
                  name={recentCapture.kind === 'recording' ? 'film' : 'image'}
                  size={11}
                  color={rgba(255, 255, 255, 0.96)}
                />
              </Box>
              <Text size={12} weight={600} tone="primary">
                {localize(recentCapture.label)}
              </Text>
            </Row>
          </Glass>
        )}

        <Box
          style={{
            layout: {
              position: 'relative',
              width: px(CONTROL_GRID.width),
              height: px(Math.max(CONTROL_GRID.cell, gridHeight)),
            },
          }}
        >
          {packed.slots.map((slot) => (
            <ControlTile
              key={slot.instanceId}
              slot={slot}
              cc={effectiveCc}
              slots={packed.slots}
              onOpenStatus={onOpenStatus}
            />
          ))}

          {effectiveEdit &&
            Array.from({ length: emptyRows * CONTROL_GRID.cols }, (_, idx) => {
              const col = idx % CONTROL_GRID.cols;
              const row = packed.rows + Math.floor(idx / CONTROL_GRID.cols);
              return (
                <Box
                  key={`slot-${row}-${col}`}
                  ariaHidden
                  style={{
                    layout: {
                      position: 'absolute',
                      inset: {
                        left: px(col * (CONTROL_GRID.cell + CONTROL_GRID.gap)),
                        top: px(row * (CONTROL_GRID.cell + CONTROL_GRID.gap)),
                      },
                      width: px(CONTROL_GRID.cell),
                      height: px(CONTROL_GRID.cell),
                    },
                    corners: corners(CONTROL_GRID.cell / 2, 'round'),
                    material: new SolidMaterial(colorToken('textPrimary', 0.1)),
                  }}
                />
              );
            })}
        </Box>

        {!editControlsMode && (
          <Glass
            paddingPx={0}
            radiusPx={15}
            style={{ layout: { position: 'relative' }, corners: corners(15, 'round') }}
          >
            <Pressable
              ariaLabel={t('Edit Controls')}
              onActivate={() => {
                shell.set({ bar: null });
                shell.controls.setEditMode(true);
              }}
              style={{
                layout: {
                  height: px(30),
                  padding: insets(0, 16),
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                },
                cursor: 'pointer',
              }}
            >
              <Text size={12.5} weight={600} tone="primary">
                Edit Controls
              </Text>
            </Pressable>
          </Glass>
        )}
      </Stack>
    </Box>
  );
});
