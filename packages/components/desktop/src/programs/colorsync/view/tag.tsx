/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { colorToken, corners, insets, pct, px, SolidMaterial } from '@kgx/ir';
import { resolveColorToCss } from '@kgx/host';
import { Box, Canvas, Text, useKgxUi } from '@kgx/ui';
import { curveValue, type IccCurve, type TagValue } from '../../../core/icc/tags.js';
import { useTranslation } from '../../../locale/i18n.js';
import { formatMoment, useSystemTimeLocale } from '../../../locale/system.js';
import { Fact, PILE } from './parts.js';

const CHART = 150;

/** How much light a device gives for each number. */
function CurveChart({ curve }: { readonly curve: IccCurve }): React.ReactElement {
  const t = useTranslation();
  const { theme } = useKgxUi();
  const draw = React.useCallback(
    (ctx: CanvasRenderingContext2D) => {
      ctx.lineWidth = 1;
      ctx.strokeStyle = resolveColorToCss(colorToken('textPrimary', 0.12), theme, false);
      for (let at = 1; at < 4; at += 1) {
        const by = (at / 4) * CHART;
        ctx.beginPath();
        ctx.moveTo(by, 0);
        ctx.lineTo(by, CHART);
        ctx.moveTo(0, by);
        ctx.lineTo(CHART, by);
        ctx.stroke();
      }
      ctx.lineWidth = 2;
      ctx.strokeStyle = resolveColorToCss(colorToken('accent'), theme, false);
      ctx.beginPath();
      for (let at = 0; at <= CHART; at += 2) {
        const light = Math.min(1, Math.max(0, curveValue(curve, at / CHART)));
        if (at === 0) ctx.moveTo(at, CHART - light * CHART);
        else ctx.lineTo(at, CHART - light * CHART);
      }
      ctx.stroke();
    },
    [curve, theme],
  );
  return (
    <Box
      role="img"
      ariaLabel={t('Tone response curve')}
      style={{
        layout: { width: px(CHART), height: px(CHART), flexShrink: 0, overflow: 'hidden' },
        corners: corners(10, 'superellipse', 1.4),
        material: new SolidMaterial(colorToken('textPrimary', 0.05)),
      }}
    >
      <Canvas width={CHART} height={CHART} onDraw={draw} />
    </Box>
  );
}

/** What a formula of each type counts (ICC.1:2022, 10.18). */
const FORMULAS = [
  'f(x) = xᵞ',
  'f(x) = (ax+b)ᵞ, x ≥ −b/a; 0',
  'f(x) = (ax+b)ᵞ + c, x ≥ −b/a; c',
  'f(x) = (ax+b)ᵞ, x ≥ d; cx',
  'f(x) = (ax+b)ᵞ + e, x ≥ d; cx + f',
] as const;
const LETTERS = ['γ', 'a', 'b', 'c', 'd', 'e', 'f'] as const;
const number = (value: number): string => String(Number(value.toFixed(5)));

function Curve({ curve }: { readonly curve: IccCurve }): React.ReactElement {
  const t = useTranslation();
  return (
    <Box style={{ layout: { display: 'flex', direction: 'row', gap: px(16), width: pct(100) } }}>
      <CurveChart curve={curve} />
      <Box style={{ layout: { ...PILE, gap: px(4), flexGrow: 1, width: px(0) } }}>
        {curve.kind === 'points' ? (
          <Text size={12}>
            {curve.points.length === 0
              ? t('Linear')
              : t('Points: {count}', { count: curve.points.length })}
          </Text>
        ) : (
          <>
            <Text size={12}>{FORMULAS[curve.type] ?? ''}</Text>
            {curve.numbers.map((value, at) => (
              <Text key={LETTERS[at]} size={12} tone="secondary">
                {`${LETTERS[at] ?? ''} = ${number(value)}`}
              </Text>
            ))}
          </>
        )}
      </Box>
    </Box>
  );
}

/** What is in a tag. */
export function TagView({ value }: { readonly value: TagValue | undefined }): React.ReactElement {
  const t = useTranslation();
  const locale = useSystemTimeLocale();
  if (!value)
    return (
      <Text size={12} tone="critical">
        {t('This tag cannot be read.')}
      </Text>
    );
  if (value.kind === 'curve') return <Curve curve={value.curve} />;
  const facts: readonly (readonly [string, string])[] =
    value.kind === 'xyz'
      ? value.values.flatMap((xyz) =>
          (['X', 'Y', 'Z'] as const).map((name, at) => [name, number(xyz[at] ?? 0)] as const),
        )
      : value.kind === 'text'
        ? value.texts.map(({ language, text }) => [language || t('Text'), text] as const)
        : value.kind === 'numbers'
          ? [[t('Value'), value.numbers.map(number).join('   ')]]
          : value.kind === 'word'
            ? [[t('Value'), value.word]]
            : value.kind === 'date'
              ? [
                  [
                    t('Date'),
                    value.date
                      ? formatMoment(locale, value.date.getTime(), {
                          dateStyle: 'long',
                          timeStyle: 'short',
                        })
                      : '—',
                  ],
                ]
              : value.kind === 'table'
                ? [
                    [t('Input Channels'), String(value.into)],
                    [t('Output Channels'), String(value.out)],
                    ...value.stages.flatMap((stage): readonly (readonly [string, string])[] =>
                      stage.kind === 'grid' ? [[t('Grid'), stage.grid.points.join(' × ')]] : [],
                    ),
                  ]
                : [[t('Type'), value.type]];
  return (
    <Box style={{ layout: { ...PILE, gap: px(4), width: pct(100), padding: insets(0) } }}>
      {facts.map(([name, text], at) => (
        // The same letter may stand several times, and the lines never change places.
        <Fact key={`${at} ${name}`} name={name}>
          {text}
        </Fact>
      ))}
    </Box>
  );
}
