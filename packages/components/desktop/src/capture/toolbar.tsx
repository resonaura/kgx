/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { colorToken, corners, insets, pct, px, rgba, SolidMaterial } from '@kgx/ir';
import type { ModelWindow, Screen } from '@kgx/spaces';
import {
  ActionMenu,
  Box,
  Button,
  Glass,
  KgxIcon,
  Pressable,
  Row,
  Stack,
  Text,
  type MenuEntry,
  type SemanticIconName,
} from '@kgx/ui';
import type { CaptureController } from './controller.js';
import { isRecordingMode, type CaptureMode, type CaptureRect, type CaptureState } from './types.js';
import { useLocalize, useTranslation } from '../locale/i18n.js';

const MODE_BUTTONS: readonly {
  readonly mode: CaptureMode;
  readonly label: string;
  readonly icon: SemanticIconName;
}[] = [
  { mode: 'capture-screen', label: 'Capture Entire Screen', icon: 'monitor' },
  { mode: 'capture-window', label: 'Capture Selected Window', icon: 'app-window' },
  { mode: 'capture-portion', label: 'Capture Selected Portion', icon: 'image' },
  { mode: 'record-screen', label: 'Record Entire Screen', icon: 'film' },
  { mode: 'record-window', label: 'Record Selected Window', icon: 'layers' },
  { mode: 'record-portion', label: 'Record Selected Portion', icon: 'circle' },
];

export interface CaptureHudToolbarProps {
  readonly controller: CaptureController;
  readonly state: CaptureState;
  readonly screen: Screen;
  readonly selectionRect: CaptureRect;
  readonly hoveredWin?: ModelWindow;
  readonly offset: { readonly x: number; readonly y: number };
  readonly onStartDrag: (clientX: number, clientY: number) => void;
  readonly onMoveDrag: (clientX: number, clientY: number) => void;
  readonly onEndDrag: () => void;
}

/** Draggable frosted-glass `Shift+Cmd+5` Floating HUD Toolbar with 6 modes and Options menu. */
export const CaptureHudToolbar = React.memo(function CaptureHudToolbar({
  controller,
  state,
  screen,
  selectionRect,
  hoveredWin,
  offset,
  onStartDrag,
  onMoveDrag,
  onEndDrag,
}: CaptureHudToolbarProps): React.ReactElement {
  const t = useTranslation();
  const localize = useLocalize();
  const [optionsOpen, setOptionsOpen] = React.useState(false);
  const { mode, options } = state;

  const optionsMenuItems: readonly MenuEntry[] = [
    { label: t('Save to'), disabled: true, onSelect: () => undefined },
    {
      label: t('Desktop'),
      checked: options.saveTo === 'desktop',
      onSelect: () => controller.setOptions({ saveTo: 'desktop' }),
    },
    {
      label: t('Documents'),
      checked: options.saveTo === 'documents',
      onSelect: () => controller.setOptions({ saveTo: 'documents' }),
    },
    {
      label: t('Clipboard'),
      checked: options.saveTo === 'clipboard',
      onSelect: () => controller.setOptions({ saveTo: 'clipboard' }),
    },
    {
      label: options.customFolder
        ? t('Other ({name})…', { name: options.customFolder.split('/').at(-1) ?? '' })
        : t('Other Location…'),
      checked: options.saveTo === 'other',
      onSelect: () => void controller.pickOtherFolder(),
    },
    'separator',
    { label: t('Timer'), disabled: true, onSelect: () => undefined },
    {
      label: t('None'),
      checked: options.timerSeconds === 0,
      onSelect: () => controller.setOptions({ timerSeconds: 0 }),
    },
    {
      label: t('5 Seconds'),
      checked: options.timerSeconds === 5,
      onSelect: () => controller.setOptions({ timerSeconds: 5 }),
    },
    {
      label: t('10 Seconds'),
      checked: options.timerSeconds === 10,
      onSelect: () => controller.setOptions({ timerSeconds: 10 }),
    },
    'separator',
    { label: t('Microphone'), disabled: true, onSelect: () => undefined },
    {
      label: t('None'),
      checked: options.microphoneId === null,
      onSelect: () => controller.setOptions({ microphoneId: null }),
    },
    ...state.audioDevices.map((dev): MenuEntry => ({
      label: dev.label,
      checked: options.microphoneId === dev.id,
      onSelect: () => controller.setOptions({ microphoneId: dev.id }),
    })),
    {
      label: t('Capture System Audio'),
      checked: options.captureSystemAudio,
      onSelect: () => controller.setOptions({ captureSystemAudio: !options.captureSystemAudio }),
    },
    'separator',
    {
      label: t('Show Floating Thumbnail'),
      checked: options.showFloatingThumbnail,
      onSelect: () =>
        controller.setOptions({ showFloatingThumbnail: !options.showFloatingThumbnail }),
    },
    {
      label: t('Remember Last Selection'),
      checked: options.rememberLastSelection,
      onSelect: () =>
        controller.setOptions({ rememberLastSelection: !options.rememberLastSelection }),
    },
    isRecordingMode(mode)
      ? {
          label: t('Show Mouse Clicks'),
          checked: options.showMouseClicks,
          onSelect: () => controller.setOptions({ showMouseClicks: !options.showMouseClicks }),
        }
      : {
          label: t('Show Mouse Pointer'),
          checked: options.showMousePointer,
          onSelect: () => controller.setOptions({ showMousePointer: !options.showMousePointer }),
        },
  ];

  return (
    <Box
      dataKind="capture-hud-toolbar"
      motion={{
        initial: { opacity: 0, y: 24, scale: 0.95 },
        animate: { opacity: 1, y: 0, scale: 1 },
        durationMs: 220,
        ease: 'easeOut',
      }}
      style={{
        layout: {
          position: 'absolute',
          inset: {
            left: px(Math.max(16, Math.round(screen.frame.width / 2 - 270 + offset.x))),
            bottom: px(Math.max(24, 92 - offset.y)),
          },
          zIndex: 7550,
        },
        pointerEvents: 'auto',
      }}
    >
      <Glass
        paddingPx={0}
        radiusPx={22}
        style={{
          layout: { position: 'relative' },
          shadows: [{ offsetX: 0, offsetY: 16, blurRadius: 42, color: colorToken('shadow') }],
        }}
      >
        <Row
          align="center"
          gapPx={4}
          onPointerDownEvent={(ev) => {
            if (ev.button !== 0 || ev.fromControl) return;
            ev.setPointerCapture();
            onStartDrag(ev.clientX, ev.clientY);
          }}
          onPointerMoveEvent={(ev) => onMoveDrag(ev.clientX, ev.clientY)}
          onPointerUpEvent={() => onEndDrag()}
          onPointerCancel={() => onEndDrag()}
          style={{ layout: { padding: insets(8, 10), height: px(54) }, cursor: 'grab' }}
        >
          <Pressable
            ariaLabel={t('Close Screenshot Toolbar')}
            onActivate={() => controller.cancel()}
            style={{
              layout: {
                width: px(28),
                height: px(28),
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
              },
              corners: corners(14, 'round'),
              material: new SolidMaterial(colorToken('textPrimary', 0.1)),
              cursor: 'pointer',
            }}
          >
            <KgxIcon name="close" size={13} color={colorToken('textPrimary')} />
          </Pressable>

          {MODE_BUTTONS.map((btn, idx) => {
            const active = mode === btn.mode;
            return (
              <React.Fragment key={btn.mode}>
                {idx === 3 && (
                  <Box
                    ariaHidden
                    style={{
                      layout: { width: px(1), height: px(24), margin: insets(0, 4) },
                      material: new SolidMaterial(colorToken('separator')),
                    }}
                  />
                )}
                <Pressable
                  ariaLabel={localize(btn.label)}
                  ariaPressed={active}
                  onActivate={() => controller.setMode(btn.mode)}
                  style={{
                    layout: {
                      width: px(38),
                      height: px(36),
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                    },
                    corners: corners(10, 'round'),
                    material: new SolidMaterial(
                      active ? colorToken('textPrimary', 0.2) : rgba(0, 0, 0, 0),
                    ),
                    cursor: 'pointer',
                  }}
                >
                  <KgxIcon
                    name={btn.icon}
                    size={18}
                    color={active ? colorToken('textPrimary') : colorToken('textSecondary')}
                  />
                </Pressable>
              </React.Fragment>
            );
          })}

          <Box
            ariaHidden
            style={{
              layout: { width: px(1), height: px(24), margin: insets(0, 4) },
              material: new SolidMaterial(colorToken('separator')),
            }}
          />

          <ActionMenu
            open={optionsOpen}
            onOpenChange={setOptionsOpen}
            placement="top"
            align="end"
            aria-label={t('Capture Options')}
            items={optionsMenuItems}
            trigger={
              <Button size="sm" variant="ghost" onClick={() => setOptionsOpen((v) => !v)}>
                <Row gapPx={4} align="center">
                  <Text size={12.5} weight={500}>
                    {t('Options')}
                  </Text>
                  <KgxIcon name="chevron-down" size={12} color={colorToken('textSecondary')} />
                </Row>
              </Button>
            }
          />

          <Button
            size="sm"
            variant="primary"
            onClick={() =>
              void controller.executeHud(
                selectionRect,
                hoveredWin ? { id: hoveredWin.id, rect: hoveredWin.rect } : undefined,
              )
            }
          >
            {isRecordingMode(mode) ? t('Record') : t('Capture')}
          </Button>
        </Row>
      </Glass>
      {state.lastError && (
        <Stack style={{ layout: { margin: insets(6, 0, 0, 0), width: pct(100) } }}>
          <Text
            size={11.5}
            style={{ typography: { color: colorToken('warning'), align: 'center' } }}
          >
            {state.lastError}
          </Text>
        </Stack>
      )}
    </Box>
  );
});
