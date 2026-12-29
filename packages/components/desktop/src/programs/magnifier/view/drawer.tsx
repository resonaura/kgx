/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { colorToken, corners, insets, pct, px, rgba, SolidMaterial } from '@kgx/ir';
import { Box, Button, Pressable, ScrollView, Slider, Switch, Text, useKgxUi } from '@kgx/ui';
import { useTranslation, type Message } from '../../../locale/i18n.js';
import { column } from '../../tools.js';
import { isPlain, TINTS, type Filters, type Tint } from '../model/filters.js';
import { duoOf, sheetOf } from '../model/palette.js';
import { TINT_NAMES } from '../names.js';
import type { MagnifierSession } from '../session.js';
import { useKept, useOptics } from './hooks.js';

type Amount = 'brightness' | 'contrast' | 'saturation';
const AMOUNTS: readonly (readonly [Amount, Message])[] = [
  ['brightness', 'Brightness'],
  ['contrast', 'Contrast'],
  ['saturation', 'Saturation'],
];
type Way = 'gray' | 'invert';
const WAYS: readonly (readonly [Way, Message])[] = [
  ['invert', 'Invert Colors'],
  ['gray', 'Grayscale'],
];

/** Letters in the two colours, as they will look. */
function Swatch({
  tint,
  on,
  onPress,
}: {
  readonly tint: Tint;
  readonly on: boolean;
  readonly onPress: () => void;
}): React.ReactElement {
  const t = useTranslation();
  const { theme } = useKgxUi();
  const duo = duoOf(tint, theme);
  const plain = sheetOf('system', theme);
  const color = (of: 'dark' | 'light') => {
    const [r, g, b] = duo?.[of] ?? [0, 0, 0];
    return rgba(Math.round(r), Math.round(g), Math.round(b), 1);
  };
  const label = t(TINT_NAMES[tint]);
  return (
    <Pressable
      ariaLabel={label}
      title={label}
      ariaPressed={on}
      onActivate={onPress}
      style={{
        layout: {
          display: 'flex',
          direction: 'row',
          alignItems: 'center',
          justifyContent: 'center',
          width: px(62),
          height: px(40),
          flexShrink: 0,
        },
        corners: corners(10, 'superellipse', 1.4),
        material: new SolidMaterial(duo ? color('light') : plain.ground),
        border: { width: on ? 2 : 1, color: colorToken(on ? 'accent' : 'border') },
      }}
    >
      <Text
        size={17}
        weight={700}
        style={{ typography: { color: duo ? color('dark') : plain.ink } }}
      >
        A
      </Text>
    </Pressable>
  );
}

const line = {
  display: 'flex',
  direction: 'row',
  alignItems: 'center',
  justifyContent: 'between',
  gap: px(10),
  width: pct(100),
} as const;

/** How the picture is shown to eyes that need it otherwise. */
export function Drawer({
  session,
  width,
}: {
  readonly session: MagnifierSession;
  readonly width: number;
}): React.ReactElement {
  const t = useTranslation();
  const { filters } = useKept(session);
  useOptics(session);
  const change = (patch: Partial<Filters>) => session.filter(patch);
  return (
    <Box
      style={{
        layout: { ...column.layout, width: px(width), height: pct(100), flexShrink: 0 },
        material: new SolidMaterial(colorToken('surface')),
        border: { width: 0, color: colorToken('separator'), sides: { left: { width: 1 } } },
      }}
    >
      <ScrollView style={{ layout: { height: pct(100), width: pct(100) } }}>
        <Box
          style={{
            layout: { ...column.layout, gap: px(16), padding: insets(14, 16), width: pct(100) },
          }}
        >
          {AMOUNTS.map(([name, label]) => (
            <Box key={name} style={{ layout: { flexShrink: 0, width: pct(100) } }}>
              <Slider
                label={t(label)}
                valueLabel={`${filters[name] > 0 ? '+' : ''}${Math.round(filters[name] * 100)}`}
                size="sm"
                min={-1}
                max={1}
                step={0.01}
                value={filters[name]}
                disabled={name === 'saturation' && (filters.gray || filters.tint !== 'none')}
                onChange={(value) => change({ [name]: Math.abs(value) < 0.025 ? 0 : value })}
              />
            </Box>
          ))}
          <Box
            style={{ layout: { ...column.layout, gap: px(10), width: pct(100), flexShrink: 0 } }}
          >
            {WAYS.map(([name, label]) => (
              <Box key={name} style={{ layout: line }}>
                <Text size={13}>{t(label)}</Text>
                <Switch
                  size="sm"
                  aria-label={t(label)}
                  checked={filters[name]}
                  onChange={(on) => change({ [name]: on })}
                />
              </Box>
            ))}
            <Box style={{ layout: line }}>
              <Text size={13}>{t('Light')}</Text>
              <Switch
                size="sm"
                aria-label={t('Light')}
                checked={session.lit}
                onChange={session.light}
              />
            </Box>
          </Box>
          <Box style={{ layout: { ...column.layout, gap: px(8), width: pct(100), flexShrink: 0 } }}>
            <Text size={12} weight={600} tone="secondary">
              {t('Color Filter')}
            </Text>
            <Box
              role="group"
              ariaLabel={t('Color Filter')}
              style={{
                layout: {
                  display: 'flex',
                  direction: 'row',
                  wrap: 'wrap',
                  gap: px(8),
                  width: pct(100),
                },
              }}
            >
              {TINTS.map((tint) => (
                <Swatch
                  key={tint}
                  tint={tint}
                  on={filters.tint === tint}
                  onPress={() => change({ tint })}
                />
              ))}
            </Box>
            <Text size={12} tone="muted">
              {t(TINT_NAMES[filters.tint])}
            </Text>
          </Box>
          <Box style={{ layout: { display: 'flex', direction: 'row', flexShrink: 0 } }}>
            <Button size="sm" isDisabled={isPlain(filters)} onPress={session.plain}>
              {t('Reset')}
            </Button>
          </Box>
        </Box>
      </ScrollView>
    </Box>
  );
}
