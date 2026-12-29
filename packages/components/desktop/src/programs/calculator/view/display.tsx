/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type * as React from 'react';
import { colorToken, insets, px, SolidMaterial } from '@kgx/ir';
import { Box, ContextMenu, Text } from '@kgx/ui';
import type { CalculatorSession } from '../session.js';
import { Key } from './key.js';
import { LABELS, NAMES, STACK } from './layout.js';
import { Written } from './signs.js';
import { useLocalize, useTranslation } from '../../../locale/i18n.js';

/** As large as fits; what is still too long loses its beginning, for the end is what is typed. */
export function fit(
  text: string,
  width: number,
  most: number,
): { readonly text: string; readonly size: number } {
  const size = Math.max(14, Math.min(most, Math.floor(width / (text.length * 0.62))));
  const room = Math.floor(width / (size * 0.62));
  return { size, text: text.length > room ? `…${text.slice(1 - room)}` : text };
}

const INK = colorToken('textPrimary');
const MUTED = colorToken('textSecondary');
export const Rule = () => (
  <Box
    ariaHidden
    style={{
      layout: { height: px(1), flexShrink: 0 },
      material: new SolidMaterial(colorToken('borderSubtle')),
    }}
  />
);

const line = {
  display: 'flex',
  direction: 'row',
  alignItems: 'end',
  justifyContent: 'end',
  flexShrink: 0,
} as const;

/** From the highest one to the one that is typed. */
const PLACES = ['t', 'z', 'y', 'x'];

/** Four numbers one above the other, and what turns them. */
function Stacked({
  session,
  width,
}: {
  readonly session: CalculatorSession;
  readonly width: number;
}) {
  const localize = useLocalize();
  const { above, text } = session;
  const room = width - 58;
  const base = session.way === 'code' ? `_{${session.work.state().code.base}}` : '';
  const shown = [above.at(-3) ?? '', above.at(-2) ?? '', above.at(-1) ?? '', localize(text.large)];
  return (
    <Box
      style={{
        layout: { display: 'flex', direction: 'row', gap: px(8), height: px(STACK - 8) },
      }}
    >
      <Box
        style={{
          layout: {
            display: 'flex',
            direction: 'column',
            flexGrow: 1,
            width: px(0),
            minWidth: px(0),
          },
        }}
      >
        {shown.map((number, index) => {
          const last = index === 3;
          const { text: written, size } = fit(number, room - (base ? 22 : 0), last ? 26 : 18);
          return (
            <Box
              key={PLACES[index]}
              {...(last ? { role: 'status', ariaLabel: number } : {})}
              style={{ layout: { display: 'flex', direction: 'column' } }}
            >
              <Box style={{ layout: { ...line, height: px(33), alignItems: 'center' } }}>
                <Written
                  text={number === '' ? '' : `${written}${last ? base : ''}`}
                  size={size}
                  weight={400}
                  color={last ? INK : MUTED}
                />
              </Box>
              {!last && <Rule />}
            </Box>
          );
        })}
      </Box>
      <Box
        style={{
          layout: {
            display: 'flex',
            direction: 'column',
            gap: px(6),
            width: px(50),
            flexShrink: 0,
          },
        }}
      >
        {['swap', 'down', 'up', 'drop'].map((key) => (
          <Key
            key={key}
            label={LABELS[key] ?? key}
            name={NAMES[key] ?? key}
            look="more"
            size={{ height: 28, text: 12 }}
            action={() => session.press(key)}
          />
        ))}
      </Box>
    </Box>
  );
}

function Number({
  session,
  width,
}: {
  readonly session: CalculatorSession;
  readonly width: number;
}) {
  const localize = useLocalize();
  const { text, letter } = session;
  const code = session.way === 'code';
  const base = code ? `_{${session.work.state().code.base}}` : '';
  const large = fit(localize(text.large), width - 4 - (code ? 24 : 0), 34);
  const small = fit(text.small, width - 4, 14);
  return (
    <Box style={{ layout: { display: 'flex', direction: 'column', padding: insets(0, 2, 8, 2) } }}>
      <Box style={{ layout: { ...line, height: px(18) } }}>
        <Written text={small.text} size={small.size} weight={400} color={MUTED} />
      </Box>
      <Box
        role="status"
        ariaLabel={localize(text.large)}
        style={{ layout: { ...line, height: px(44), alignItems: 'center' } }}
      >
        {code && letter !== '' && (
          <Box style={{ layout: { flexGrow: 1 } }}>
            <Text size={20} tone="secondary">
              {letter}
            </Text>
          </Box>
        )}
        <Written text={`${large.text}${base}`} size={large.size} weight={400} color={INK} />
      </Box>
    </Box>
  );
}

export function Display({
  session,
  width,
  children,
}: {
  readonly session: CalculatorSession;
  readonly width: number;
  /** Two units, in the place of the number. */
  readonly children?: React.ReactNode;
}) {
  const t = useTranslation();
  const { mode, stacked, rad, memory } = session.state;
  const marks = [
    ...(mode === 'scientific' && rad ? ['Rad'] : []),
    ...(mode !== 'programmer' && memory !== null ? ['M'] : []),
  ];
  return (
    <ContextMenu
      aria-label={t('Number')}
      items={[
        { label: t('Copy'), shortcut: '⌘C', onSelect: session.copy },
        { label: t('Paste'), shortcut: '⌘V', onSelect: () => void session.paste() },
      ]}
      style={{
        layout: {
          position: 'relative',
          display: 'flex',
          direction: 'column',
          justifyContent: 'end',
          flexGrow: 1,
          minHeight: px(0),
        },
      }}
    >
      {stacked ? (
        <Stacked session={session} width={width} />
      ) : children ? null : (
        <Number session={session} width={width} />
      )}
      {children}
      {marks.length > 0 && !children && (
        <Box style={{ layout: { position: 'absolute', inset: { left: px(4), bottom: px(8) } } }}>
          <Text size={11} weight={600} tone="secondary">
            {marks.join('  ')}
          </Text>
        </Box>
      )}
    </ContextMenu>
  );
}
