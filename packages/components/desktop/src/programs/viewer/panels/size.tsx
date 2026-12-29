/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { px } from '@kgx/ir';
import {
  AlertDialog,
  Button,
  formatFileSize,
  Input,
  Row,
  Select,
  Stack,
  Text,
  Toggle,
  useUiLanguage,
} from '@kgx/ui';
import { useLocalize, useTranslation } from '../../../locale/i18n.js';
import type { ViewerSession, ViewerState } from '../session.js';
import { baseSize, fitting, fromUnit, guessBytes, toUnit, type SizeUnit } from './units.js';

const UNITS: readonly (readonly [SizeUnit, string])[] = [
  ['px', 'pixels'],
  ['percent', 'percent'],
  ['in', 'inches'],
  ['cm', 'cm'],
  ['mm', 'mm'],
  ['pt', 'points'],
];
const FITS = ['320 × 240', '640 × 480', '1024 × 768', '1920 × 1080', '3840 × 2160'] as const;

/** A number as people write it, with a comma or a point. Null while it is not one. */
function numberIn(text: string): number | null {
  const value = Number(text.trim().replace(',', '.'));
  return text.trim() !== '' && Number.isFinite(value) && value > 0 ? value : null;
}

/** Another size for the picture, in pixels or on paper. */
export function SizeSheet({
  session,
  state,
}: {
  readonly session: ViewerSession;
  readonly state: ViewerState;
}): React.ReactElement | null {
  const t = useTranslation();
  const localize = useLocalize();
  const language = useUiLanguage();
  const base = baseSize(state);
  const { size } = state.photoEdit;
  const [unit, setUnit] = React.useState<SizeUnit>('px');
  const [locked, setLocked] = React.useState(true);
  const [resample, setResample] = React.useState(true);
  const [dpi, setDpi] = React.useState(size.dpi);
  const [next, setNext] = React.useState({
    width: (base?.width ?? 1) * size.x,
    height: (base?.height ?? 1) * size.y,
  });
  /** What is being written, until it is a number that fits. */
  const [typed, setTyped] = React.useState<{ readonly field: string; readonly text: string }>();
  if (!base) return null;
  const units = resample ? UNITS : UNITS.filter(([id]) => id !== 'px' && id !== 'percent');
  const close = (): void => session.set({ sizeSheet: false });

  const write = (field: 'width' | 'height' | 'dpi', text: string): void => {
    setTyped({ field, text });
    const value = numberIn(text);
    if (value === null) return;
    if (field === 'dpi') {
      const wanted = Math.max(1, Math.min(4800, value));
      // On paper it stays as large as it is, so more points on an inch are more pixels.
      if (resample && unit !== 'px' && unit !== 'percent')
        setNext({ width: (next.width / dpi) * wanted, height: (next.height / dpi) * wanted });
      setDpi(wanted);
      return;
    }
    if (!resample) {
      // The pixels stay, and lie closer or further apart.
      setDpi(next[field] / fromUnit(value, unit, base[field], 1));
      return;
    }
    const pixels = fromUnit(value, unit, base[field], dpi);
    const other = field === 'width' ? 'height' : 'width';
    const paired = locked ? (pixels / next[field]) * next[other] : next[other];
    setNext({ width: 0, height: 0, [field]: pixels, [other]: paired });
  };
  const shown = (field: 'width' | 'height' | 'dpi'): string => {
    if (typed?.field === field) return typed.text;
    return field === 'dpi'
      ? String(Math.round(dpi * 100) / 100)
      : String(toUnit(next[field], unit, base[field], dpi));
  };
  const result = { width: fitting(next.width), height: fitting(next.height) };
  const box = (field: 'width' | 'height' | 'dpi', label: string) => (
    <Row align="center" justify="between" gapPx={10}>
      <Text size={12}>{localize(label)}</Text>
      <Input
        aria-label={localize(label)}
        value={shown(field)}
        onChange={(text) => write(field, text)}
        onBlur={() => setTyped(undefined)}
        style={{ layout: { width: px(118) } }}
      />
    </Row>
  );
  return (
    <AlertDialog
      open
      dismissible
      onOpenChange={(open) => {
        if (!open) close();
      }}
      title={t('Image Dimensions')}
      style={{ layout: { maxWidth: px(372) } }}
      actions={
        <Row justify="end" gapPx={8}>
          <Button onClick={close}>{t('Cancel')}</Button>
          <Button
            variant="primary"
            onClick={() =>
              session.resizeTo({
                x: result.width / base.width,
                y: result.height / base.height,
                dpi: Math.round(dpi * 100) / 100,
              })
            }
          >
            {t('OK')}
          </Button>
        </Row>
      }
    >
      <Stack gapPx={10}>
        <Row align="center" justify="between" gapPx={10}>
          <Text size={12}>{t('Fit into')}</Text>
          <Select
            size="sm"
            aria-label={t('Fit into')}
            disabled={!resample}
            items={[
              { value: 'own', label: t('Custom') },
              ...FITS.map((value) => ({ value, label: value })),
            ]}
            value="own"
            onChange={(value) => {
              const [wide, high] = value.split(' × ').map(Number);
              if (!wide || !high) return;
              const share = Math.min(wide / next.width, high / next.height);
              setTyped(undefined);
              setNext({ width: next.width * share, height: next.height * share });
            }}
          />
        </Row>
        {box('width', 'Width')}
        {box('height', 'Height')}
        {box('dpi', 'Resolution (pixels/inch)')}
        <Row align="center" justify="between" gapPx={10}>
          <Text size={12}>{t('Units')}</Text>
          <Select<SizeUnit>
            size="sm"
            aria-label={t('Units')}
            items={units.map(([value, label]) => ({ value, label: localize(label) }))}
            value={unit}
            onChange={(value) => {
              setTyped(undefined);
              setUnit(value);
            }}
          />
        </Row>
        {resample && (
          <Toggle label={t('Scale proportionally')} isOn={locked} onIsOnChange={setLocked} />
        )}
        <Toggle
          label={t('Resample image')}
          isOn={resample}
          onIsOnChange={(on) => {
            setTyped(undefined);
            setResample(on);
            if (on) return;
            setNext({ width: base.width * size.x, height: base.height * size.y });
            if (unit === 'px' || unit === 'percent') setUnit('in');
          }}
        />
        <Text size={11} tone="secondary">
          {t('Resulting size: {size} px, about {bytes}', {
            size: `${result.width} × ${result.height}`,
            bytes: formatFileSize(guessBytes(state, result), language),
          })}
        </Text>
      </Stack>
    </AlertDialog>
  );
}
