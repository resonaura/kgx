/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { colorToken, corners, insets, px, rgba, SolidMaterial } from '@kgx/ir';
import { Box, Button, Pressable, SegmentedControl, Text } from '@kgx/ui';
import type { CalculatorSession } from '../session.js';
import { Rule } from './display.js';
import { BITS, TOOLS } from './layout.js';
import { useTranslation, useLocalize, localizeItems } from '../../../locale/i18n.js';

const BASE = [
  { value: '8', label: '8', base: 8 },
  { value: '10', label: '10', base: 10 },
  { value: '16', label: '16', base: 16 },
] as const;
const LETTERS = [
  { value: 'plain', label: 'ASCII' },
  { value: 'all', label: 'Unicode' },
] as const;

/** Which letter the number is, whether its bits are seen, and in which figures it is written. */
export function CodeTools({ session }: { readonly session: CalculatorSession }) {
  const localize = useLocalize();
  const t = useTranslation();
  const { base } = session.work.state().code;
  const { plain, bits } = session.state;
  return (
    <Box style={{ layout: { flexShrink: 0, height: px(TOOLS) } }}>
      <Rule />
      <Box
        style={{
          layout: {
            display: 'flex',
            direction: 'row',
            alignItems: 'center',
            justifyContent: 'between',
            height: px(TOOLS - 1),
          },
        }}
      >
        <SegmentedControl
          aria-label={t('Letters')}
          size="sm"
          items={localizeItems(LETTERS, localize)}
          value={plain ? 'plain' : 'all'}
          onChange={(value) => session.set({ plain: value === 'plain' })}
        />
        <Button size="sm" onPress={() => session.set({ bits: !bits })}>
          {bits ? t('Hide Binary') : t('Show Binary')}
        </Button>
        <SegmentedControl
          aria-label={t('Base')}
          size="sm"
          items={localizeItems(BASE, localize)}
          value={BASE.find((one) => one.base === base)?.value ?? '10'}
          onChange={(value) => session.setBase(BASE.find((one) => one.value === value)?.base ?? 10)}
        />
      </Box>
    </Box>
  );
}

const NIBBLES = Array.from({ length: 16 }, (_, index) => 15 - index);
const IN_NIBBLE = [3, 2, 1, 0];

/** All 64 bits. A press turns one. */
export function Bits({ session }: { readonly session: CalculatorSession }) {
  const t = useTranslation();
  const { value } = session.work.state().code;
  const row = (nibbles: readonly number[]) => (
    <Box style={{ layout: { display: 'flex', direction: 'row', justifyContent: 'between' } }}>
      {nibbles.map((nibble) => (
        <Box
          key={nibble}
          style={{
            layout: {
              display: 'flex',
              direction: 'column',
              alignItems: nibble % 8 === 0 ? 'end' : 'start',
            },
          }}
        >
          <Box style={{ layout: { display: 'flex', direction: 'row' } }}>
            {IN_NIBBLE.map((at) => {
              const bit = nibble * 4 + at;
              const on = ((value >> BigInt(bit)) & 1n) === 1n;
              return (
                <Pressable
                  key={at}
                  ariaLabel={t('Bit {bit}', { bit })}
                  ariaPressed={on}
                  tabIndex={-1}
                  onActivate={() => session.turnBit(bit)}
                  style={{
                    layout: {
                      width: px(11),
                      height: px(18),
                      padding: insets(0),
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                    },
                    corners: corners(4),
                    material: new SolidMaterial(rgba(0, 0, 0, 0)),
                    cursor: 'default',
                    states: {
                      hover: { material: new SolidMaterial(colorToken('selectionHighlight')) },
                    },
                  }}
                >
                  <Text
                    size={13.5}
                    weight={on ? 600 : 400}
                    tone={on ? 'primary' : 'muted'}
                    style={{ typography: { tabularNums: true } }}
                  >
                    {on ? '1' : '0'}
                  </Text>
                </Pressable>
              );
            })}
          </Box>
          <Text size={10} tone="secondary" style={{ layout: { height: px(12) } }}>
            {nibble % 8 === 0 ? nibble * 4 : nibble % 4 === 3 ? nibble * 4 + 3 : ''}
          </Text>
        </Box>
      ))}
    </Box>
  );
  return (
    <Box
      role="group"
      ariaLabel={t('Bits')}
      style={{
        layout: {
          display: 'flex',
          direction: 'column',
          gap: px(6),
          height: px(BITS),
          padding: insets(4, 0, 6, 0),
          flexShrink: 0,
        },
      }}
    >
      {row(NIBBLES.slice(0, 8))}
      {row(NIBBLES.slice(8))}
    </Box>
  );
}
