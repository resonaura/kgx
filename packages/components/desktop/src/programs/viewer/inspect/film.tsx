/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { colorToken, corners, insets, pct, px, rgba, SolidMaterial } from '@kgx/ir';
import {
  Box,
  Button,
  CanvasSurface,
  Image,
  Pressable,
  Row,
  Slider,
  Stack,
  Text,
  Toggle,
} from '@kgx/ui';
import { encodePng } from '../../media/png.js';
import { asCanvasLike, bytesToDataUrl, presentCanvas } from '../../media/types.js';
import { makeTinyBitmap } from '../decode.js';
import { gradeImagePixels } from '../image-ops.js';
import { DEFAULT_PHOTO_EDIT, FILTER_PRESETS } from '../presets.js';
import type { ViewerSession, ViewerState } from '../session.js';
import type { RgbHistogram } from '../types.js';
import { useTranslation, useLocalize } from '../../../locale/i18n.js';

const HIST_W = 240;
const HIST_H = 74;

/** Live RGB + Luminance histogram drawn cleanly onto CanvasSurface (works in WASM and DOM). */
export function HistogramView({
  histogram,
}: {
  readonly histogram: RgbHistogram | null;
}): React.ReactElement {
  const t = useTranslation();
  const canvasRef = React.useRef<unknown>(null);

  const paint = React.useCallback(
    (node: unknown) => {
      const canvas = asCanvasLike(node);
      if (!canvas) return;
      if (canvas.width !== HIST_W) canvas.width = HIST_W;
      if (canvas.height !== HIST_H) canvas.height = HIST_H;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      ctx.clearRect(0, 0, HIST_W, HIST_H);
      ctx.fillStyle = 'rgba(12, 14, 20, 0.72)';
      ctx.fillRect(0, 0, HIST_W, HIST_H);
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.08)';
      ctx.lineWidth = 1;
      for (let q = 1; q <= 3; q += 1) {
        const x = (HIST_W * q) / 4;
        ctx.beginPath();
        ctx.moveTo(x, 0);
        ctx.lineTo(x, HIST_H);
        ctx.stroke();
      }
      if (!histogram) {
        presentCanvas(canvas);
        return;
      }
      const drawChannel = (bins: Uint32Array, fill: string, stroke: string): void => {
        ctx.beginPath();
        ctx.moveTo(0, HIST_H);
        for (let i = 0; i < 64; i += 1) {
          const x = (i / 63) * HIST_W;
          const h = Math.min(1, (bins[i] ?? 0) / histogram.peak) * (HIST_H - 8);
          ctx.lineTo(x, HIST_H - h);
        }
        ctx.lineTo(HIST_W, HIST_H);
        ctx.closePath();
        ctx.fillStyle = fill;
        ctx.fill();
        ctx.strokeStyle = stroke;
        ctx.lineWidth = 1.1;
        ctx.stroke();
      };
      ctx.globalCompositeOperation = 'screen';
      drawChannel(histogram.r, 'rgba(255, 76, 84, 0.34)', 'rgba(255, 102, 108, 0.72)');
      drawChannel(histogram.g, 'rgba(64, 214, 118, 0.34)', 'rgba(92, 232, 142, 0.72)');
      drawChannel(histogram.b, 'rgba(72, 146, 255, 0.36)', 'rgba(110, 174, 255, 0.75)');
      ctx.globalCompositeOperation = 'source-over';
      drawChannel(histogram.luma, 'rgba(255, 255, 255, 0.14)', 'rgba(255, 255, 255, 0.45)');
      presentCanvas(canvas);
    },
    [histogram],
  );

  React.useLayoutEffect(() => {
    paint(canvasRef.current);
  }, [paint]);

  return (
    <Box
      style={{
        layout: { width: px(HIST_W), height: px(HIST_H), overflow: 'hidden' },
        corners: corners(8, 'round'),
        border: { width: 1, style: 'solid', color: colorToken('separator') },
      }}
    >
      <CanvasSurface
        canvasRef={canvasRef}
        onCanvasReady={paint}
        width={HIST_W}
        height={HIST_H}
        ariaLabel={t('RGB Histogram')}
        style={{ layout: { width: px(HIST_W), height: px(HIST_H) } }}
      />
    </Box>
  );
}

/** Film & color preset gallery with live miniature previews plus organic 35mm/16mm grain controls. */
export function FiltersAndGrainTab({
  session,
  state,
}: {
  readonly session: ViewerSession;
  readonly state: ViewerState;
}): React.ReactElement {
  const localize = useLocalize();
  const t = useTranslation();
  const { photoEdit, bitmap } = state;
  const previews = React.useMemo(() => {
    if (!bitmap) return null;
    const tiny = makeTinyBitmap(bitmap, 76);
    const map: Record<string, string> = {};
    for (const preset of FILTER_PRESETS) {
      const graded = gradeImagePixels(tiny.pixels, tiny.width, tiny.height, {
        ...DEFAULT_PHOTO_EDIT,
        preset: preset.id,
        presetIntensity: 1,
        grain: { ...DEFAULT_PHOTO_EDIT.grain, amount: preset.suggestedGrain ?? 0 },
      });
      const raw = new Uint8Array(
        graded.pixels.buffer,
        graded.pixels.byteOffset,
        graded.pixels.byteLength,
      );
      map[preset.id] = bytesToDataUrl(encodePng(raw, tiny.width, tiny.height), 'image/png');
    }
    return map;
  }, [bitmap]);

  return (
    <Stack gapPx={14}>
      <Stack gapPx={6}>
        <Text size={11} weight={600} tone="secondary">
          {t('FILM & COLOR PRESETS')}
        </Text>
        <Row wrap gapPx={6}>
          {FILTER_PRESETS.map((preset) => {
            const active = photoEdit.preset === preset.id;
            const thumb = previews?.[preset.id];
            return (
              <Pressable
                key={preset.id}
                ariaLabel={t('Preset {name}', { name: localize(preset.label) })}
                ariaPressed={active}
                onActivate={() => session.selectPreset(preset.id)}
                style={{
                  layout: {
                    display: 'flex',
                    direction: 'column',
                    alignItems: 'center',
                    gap: px(4),
                    width: px(76),
                    padding: insets(3),
                  },
                  corners: corners(9, 'round'),
                  material: new SolidMaterial(
                    active ? colorToken('selectionHighlight') : colorToken('textPrimary', 0.04),
                  ),
                  border: {
                    width: active ? 1.5 : 0.75,
                    style: 'solid',
                    color: active ? colorToken('accent') : colorToken('separator'),
                  },
                }}
              >
                <Box
                  style={{
                    layout: { width: px(68), height: px(46), overflow: 'hidden' },
                    corners: corners(6, 'round'),
                    material: new SolidMaterial(rgba(28, 32, 44)),
                  }}
                >
                  {thumb && (
                    <Image
                      src={thumb}
                      alt={preset.label}
                      objectFit="cover"
                      style={{ layout: { width: pct(100), height: pct(100) } }}
                    />
                  )}
                </Box>
                <Text size={10} weight={active ? 700 : 500} tone={active ? 'primary' : 'secondary'}>
                  {localize(preset.label)}
                </Text>
              </Pressable>
            );
          })}
        </Row>
        {photoEdit.preset !== 'original' && (
          <Slider
            label={t('Filter Intensity')}
            valueLabel={`${Math.round(photoEdit.presetIntensity * 100)}%`}
            min={0}
            max={1}
            step={0.02}
            value={photoEdit.presetIntensity}
            onChange={(presetIntensity) =>
              session.updatePhotoEdit((prev) => ({ ...prev, presetIntensity }), 'intensity')
            }
            onChangeEnd={() => session.settle()}
          />
        )}
      </Stack>

      <Stack
        gapPx={8}
        style={{
          layout: { padding: insets(10) },
          corners: corners(10, 'round'),
          material: new SolidMaterial(colorToken('textPrimary', 0.045)),
          border: { width: 1, style: 'solid', color: colorToken('separator') },
        }}
      >
        <Row justify="between" align="center">
          <Text size={11} weight={700}>
            {t('FILM GRAIN & OPTICS')}
          </Text>
          {photoEdit.grain.amount > 0 && (
            <Button size="sm" variant="plain" onClick={() => session.setGrain({ amount: 0 }, true)}>
              {t('Clear')}
            </Button>
          )}
        </Row>
        <Slider
          label={t('Grain')}
          valueLabel={`${Math.round(photoEdit.grain.amount)}`}
          min={0}
          max={100}
          step={1}
          value={photoEdit.grain.amount}
          onChange={(amount) => session.setGrain({ amount })}
          onChangeEnd={(amount) => session.setGrain({ amount }, true)}
        />
        <Slider
          label={t('Grain Size')}
          valueLabel={
            photoEdit.grain.size < 1.5
              ? '35mm Fine'
              : photoEdit.grain.size < 2.3
                ? 'Medium'
                : '16mm Coarse'
          }
          min={1}
          max={3}
          step={0.1}
          value={photoEdit.grain.size}
          onChange={(size) => session.setGrain({ size })}
          onChangeEnd={() => session.settle()}
        />
        <Toggle
          label={t('Color dye grain')}
          isOn={photoEdit.grain.colored}
          onIsOnChange={(colored) => session.setGrain({ colored }, true)}
        />
        <Slider
          label={t('Halation')}
          valueLabel={`${Math.round(photoEdit.adjustments.halation)}`}
          min={0}
          max={100}
          step={1}
          value={photoEdit.adjustments.halation}
          onChange={(v) => session.setAdjustment('halation', v, false)}
        />
        <Slider
          label={t('Matte Fade')}
          valueLabel={`${Math.round(photoEdit.adjustments.fade)}`}
          min={0}
          max={100}
          step={1}
          value={photoEdit.adjustments.fade}
          onChange={(v) => session.setAdjustment('fade', v, false)}
        />
        <Slider
          label={t('Vignette')}
          valueLabel={`${Math.round(photoEdit.adjustments.vignette)}`}
          min={-100}
          max={100}
          step={1}
          neutralValue={0}
          value={photoEdit.adjustments.vignette}
          onChange={(v) => session.setAdjustment('vignette', v, false)}
        />
      </Stack>
    </Stack>
  );
}
