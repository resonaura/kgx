/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import type { HostSurfacePointerEvent } from '@kgx/host';
import { colorToken, corners, insets, px, rgba, SolidMaterial, transparentColor } from '@kgx/ir';
import { createGlassSurfaceMaterial } from '@kgx/theme-mizu';
import { Box, Button, KgxIcon, Pressable, Row, Slider, Stack, Text, useKgxUi } from '@kgx/ui';
import { useLocalize, useTranslation } from '../../../locale/i18n.js';
import { HistogramView } from '../inspector-film.js';
import type { ViewerSession, ViewerState } from '../session.js';
import type { ColorAdjustments } from '../types.js';

const SLIDERS: readonly (readonly [keyof ColorAdjustments, string, number])[] = [
  ['exposure', 'Exposure', -100],
  ['contrast', 'Contrast', -100],
  ['highlights', 'Highlights', -100],
  ['shadows', 'Shadows', -100],
  ['saturation', 'Saturation', -100],
  ['warmth', 'Temperature', -100],
  ['tint', 'Tint', -100],
  ['sepia', 'Sepia', 0],
  ['sharpness', 'Sharpness', 0],
];

const WIDTH = 276;
const EDGE = 12;

/** Colours of the picture in a panel of its own, that is put wherever it is not in the way. */
export function ColorPanel({
  session,
  state,
  room,
}: {
  readonly session: ViewerSession;
  readonly state: ViewerState;
  /** The size of the window that it stays in. */
  readonly room: { readonly width: number; readonly height: number };
}): React.ReactElement {
  const t = useTranslation();
  const localize = useLocalize();
  const { theme } = useKgxUi();
  const [place, setPlace] = React.useState({ x: room.width - WIDTH - 24, y: 112 });
  const grip = React.useRef<{ readonly x: number; readonly y: number } | null>(null);
  const x = Math.max(EDGE, Math.min(room.width - WIDTH - EDGE, place.x));
  const y = Math.max(EDGE, Math.min(room.height - 80, place.y));

  const drag = (event: HostSurfacePointerEvent): void => {
    if (grip.current)
      setPlace({ x: event.clientX - grip.current.x, y: event.clientY - grip.current.y });
  };
  const release = (): void => {
    grip.current = null;
  };
  return (
    <Box
      role="dialog"
      ariaLabel={t('Adjust Color')}
      dataKind="viewer-color"
      motion={{
        initial: { opacity: 0, scale: 0.96 },
        animate: { opacity: 1, scale: 1 },
        durationMs: 160,
      }}
      style={{
        layout: {
          position: 'absolute',
          inset: { left: px(x), top: px(y) },
          width: px(WIDTH),
          zIndex: 30,
          padding: insets(10, 14, 14, 14),
        },
        corners: corners(20, 'round'),
        material: createGlassSurfaceMaterial(theme),
        border: { width: 1, style: 'solid', color: colorToken('separator') },
        shadows: [{ offsetX: 0, offsetY: 12, blurRadius: 34, color: rgba(0, 0, 0, 0.28) }],
      }}
    >
      <Stack gapPx={9}>
        <Row align="center" justify="between">
          <Box
            style={{ layout: { flexGrow: 1, padding: insets(4, 0) }, cursor: 'grab' }}
            onPointerDownEvent={(event) => {
              grip.current = { x: event.clientX - x, y: event.clientY - y };
            }}
            onPointerMoveEvent={drag}
            onPointerUpEvent={release}
            onPointerCancel={release}
          >
            <Text size={13} weight={700}>
              {t('Adjust Color')}
            </Text>
          </Box>
          <Pressable
            ariaLabel={t('Close')}
            onActivate={() => session.set({ colorHud: false })}
            style={{
              layout: { padding: insets(4) },
              corners: corners(12, 'round'),
              material: new SolidMaterial(transparentColor),
              states: { hover: { material: new SolidMaterial(colorToken('selectionHighlight')) } },
            }}
          >
            <KgxIcon name="close" size={13} />
          </Pressable>
        </Row>
        <HistogramView histogram={state.histogram} />
        <Button size="sm" fullWidth onClick={() => session.autoLevels()}>
          {t('Auto Levels')}
        </Button>
        {SLIDERS.map(([key, label, min]) => (
          <Slider
            key={key}
            label={localize(label)}
            valueLabel={String(Math.round(state.photoEdit.adjustments[key]))}
            min={min}
            max={100}
            step={1}
            neutralValue={min < 0 ? 0 : undefined}
            value={state.photoEdit.adjustments[key]}
            onChange={(value) => session.setAdjustment(key, value, false)}
            onChangeEnd={(value) => session.setAdjustment(key, value, true)}
          />
        ))}
        <Button size="sm" fullWidth onClick={() => session.resetColors()}>
          {t('Reset All')}
        </Button>
      </Stack>
    </Box>
  );
}
