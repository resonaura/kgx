/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { colorToken, corners, insets, pct, px, SolidMaterial } from '@kgx/ir';
import { Box, KgxIcon, Row, Text } from '@kgx/ui';
import type { Printer, Supply } from '../../../core/printing.js';
import { useLocalize, useTranslation } from '../../../locale/i18n.js';
import { phraseWords } from '../../../locale/phrase.js';
import { INKS, PRINTER_STATES } from '../names.js';
import { printerSign } from '../signs.js';

/** Below this the person should think of a new one. */
const LOW = 15;
const BAR = 44;

function Level({ supply }: { readonly supply: Supply }): React.ReactElement {
  const localize = useLocalize();
  const { name, hue, level } = supply;
  const known = level === undefined ? '—' : `${Math.round(level)} %`;
  return (
    <Box
      role="img"
      ariaLabel={`${localize(name)}: ${known}`}
      style={{
        layout: { display: 'flex', direction: 'column', alignItems: 'center', gap: px(5) },
      }}
    >
      <Box
        style={{
          layout: {
            display: 'flex',
            direction: 'column',
            justifyContent: 'end',
            width: px(16),
            height: px(BAR),
            overflow: 'hidden',
          },
          corners: corners(5, 'superellipse', 1.4),
          material: new SolidMaterial(colorToken('textPrimary', 0.1)),
        }}
      >
        <Box
          style={{
            layout: { width: pct(100), height: px((BAR * (level ?? 0)) / 100), flexShrink: 0 },
            material: new SolidMaterial(colorToken(INKS[hue])),
          }}
        />
      </Box>
      <Text
        size={10}
        tone={level !== undefined && level < LOW ? 'critical' : 'muted'}
        style={{ typography: { tabularNums: true } }}
      >
        {known}
      </Text>
    </Box>
  );
}

/** The printer that is chosen: what it is, how it is, and how much ink it has. */
export function PrinterCard({
  printer,
  waiting,
}: {
  readonly printer: Printer;
  readonly waiting: number;
}): React.ReactElement {
  const t = useTranslation();
  const { name, model, place, state, supplies, trouble, virtual } = printer;
  const low = supplies.some(({ level }) => level !== undefined && level < LOW);
  const lamp =
    state === 'offline' || trouble ? 'critical' : state === 'paused' ? 'hueAmber' : 'success';
  const words = [
    t(PRINTER_STATES[state]),
    ...(trouble ? [phraseWords(trouble, t)] : low ? [t('The ink is running low.')] : []),
    ...(waiting > 0 ? [t('Jobs: {count}', { count: waiting })] : []),
    ...(virtual ? [t('Virtual printer: nothing comes out on paper.')] : []),
  ];
  return (
    <Box
      style={{
        layout: { margin: insets(4, 16, 12, 16), padding: insets(14, 18), flexShrink: 0 },
        corners: corners(18, 'superellipse', 1.4),
        material: new SolidMaterial(colorToken('textPrimary', 0.05)),
      }}
    >
      <Row align="center" gapPx={16}>
        <KgxIcon icon={printerSign(printer)} size={46} color={colorToken('accent')} />
        <Box style={{ layout: { flexGrow: 1, width: px(0) } }}>
          <Text size={17} weight={600} style={{ typography: { truncate: true } }}>
            {name}
          </Text>
          <Text size={12} tone="secondary" style={{ typography: { truncate: true } }}>
            {[model, place].filter((one) => one !== '' && one !== name).join(' — ')}
          </Text>
          <Row align="start" gapPx={7} style={{ layout: { padding: insets(7, 0, 0, 0) } }}>
            <Box
              style={{
                layout: {
                  width: px(8),
                  height: px(8),
                  flexShrink: 0,
                  margin: insets(3.5, 0, 0, 0),
                },
                corners: corners(4, 'round'),
                material: new SolidMaterial(colorToken(lamp)),
              }}
            />
            <Box role="status" style={{ layout: { flexGrow: 1, width: px(0) } }}>
              <Text size={11.5} tone="muted">
                {words.join(' · ')}
              </Text>
            </Box>
          </Row>
        </Box>
        {supplies.length > 0 && (
          <Row
            gapPx={12}
            align="end"
            role="group"
            ariaLabel={t('Supply Levels')}
            style={{ layout: { flexShrink: 0 } }}
          >
            {supplies.map((supply) => (
              <Level key={supply.name} supply={supply} />
            ))}
          </Row>
        )}
      </Row>
    </Box>
  );
}
