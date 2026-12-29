/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { colorToken, corners, insets, pct, px, rgba, SolidMaterial } from '@kgx/ir';
import { Box, KgxIcon, Pressable, Text } from '@kgx/ui';
import type { TextBlock } from '../text/types.js';
import { LineWords, type LineColors, type Over } from './line.js';
import { baseOf, CLEAR, ACCENT, lookOf } from './look.js';
import type { Places } from './places.js';
import { wordsOf } from './words.js';
import { useTranslation } from '../../../locale/i18n.js';

const STEP = 24;

export interface LineProps extends Omit<Over, 'chosen'> {
  /** What is chosen; -1 where nothing is. As numbers they keep an unchanged line at rest. */
  readonly chosenFrom: number;
  readonly chosenTo: number;
  readonly block: TextBlock;
  /** The number of an item of a numbered list. */
  readonly number: number;
  readonly size: number;
  readonly dark: boolean;
  readonly places: Places;
  readonly colors: LineColors;
  readonly caretRef: (node: unknown) => void;
  readonly beat: number;
  /** What a sum in this line comes to. */
  readonly result: string | undefined;
  readonly placeholder: string | undefined;
  readonly readOnly: boolean;
  readonly onCheck: (id: string) => void;
}

function Marker({
  block,
  number,
  size,
  readOnly,
  onCheck,
}: Pick<LineProps, 'block' | 'number' | 'size' | 'readOnly' | 'onCheck'>) {
  const t = useTranslation();
  const { kind, checked } = block;
  if (kind === 'check') {
    const round = Math.round(size * 1.14);
    return (
      <Pressable
        role="checkbox"
        ariaLabel={block.runs.map(({ text }) => text).join('') || t('Empty item')}
        ariaChecked={checked}
        disabled={readOnly}
        stopPropagation
        onActivate={() => onCheck(block.id)}
        style={{
          layout: {
            width: px(round),
            height: px(round),
            padding: insets(0),
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            flexShrink: 0,
          },
          corners: corners(round / 2, 'round'),
          material: new SolidMaterial(checked ? ACCENT : CLEAR),
          border: { width: 1.5, style: 'solid', color: checked ? ACCENT : colorToken('textMuted') },
        }}
      >
        {checked && (
          <KgxIcon name="check" size={size * 0.8} strokeWidth={3} color={rgba(255, 255, 255)} />
        )}
      </Pressable>
    );
  }
  const sign =
    kind === 'bullet' ? '•' : kind === 'dash' ? '–' : kind === 'number' ? `${number}.` : '';
  return (
    <Text ariaHidden size={size} tone="primary" style={{ typography: { tabularNums: true } }}>
      {sign}
    </Text>
  );
}

/** One line of a note: what stands before it, its words and what lies on them. */
export const Line = React.memo(function Line({
  block,
  number,
  size,
  dark,
  places,
  result,
  placeholder,
  readOnly,
  onCheck,
  chosenFrom,
  chosenTo,
  ...over
}: LineProps) {
  const t = useTranslation();
  const words = React.useMemo(() => wordsOf(block.runs), [block.runs]);
  const base = React.useMemo(() => baseOf(block.kind, size), [block.kind, size]);
  const node = React.useRef<unknown>(null);
  const look = lookOf(block.kind, size);
  React.useLayoutEffect(() => {
    places.block(block.id, node.current, look);
  }, [places, block.id, look]);
  React.useLayoutEffect(() => () => places.block(block.id, null), [places, block.id]);
  const marked = ['bullet', 'dash', 'number', 'check'].includes(block.kind);
  const letters = base.size ?? size;
  const gap = { title: 6, heading: 10, subheading: 8 }[block.kind as string] ?? 1;
  return (
    <Box
      boxRef={node}
      dataKind="notes-line"
      dataAttrs={{ 'data-kind': block.kind }}
      style={{
        layout: {
          display: 'flex',
          direction: 'row',
          alignItems: 'start',
          width: pct(100),
          position: 'relative',
          padding: insets(gap, 0, block.kind === 'title' ? 4 : 1, block.indent * STEP),
        },
        ...(block.kind === 'mono'
          ? { material: new SolidMaterial(colorToken('textPrimary', 0.05)) }
          : {}),
      }}
    >
      {block.quote && (
        <Box
          ariaHidden
          style={{
            layout: { width: px(3), alignSelf: 'stretch', margin: insets(0, 12, 0, 2) },
            corners: corners(1.5, 'round'),
            material: new SolidMaterial(colorToken('textMuted', 0.6)),
          }}
        />
      )}
      {marked && (
        <Box
          style={{
            layout: {
              display: 'flex',
              direction: 'row',
              alignItems: 'center',
              justifyContent: 'center',
              width: px(STEP),
              height: px(letters * 1.4),
              flexShrink: 0,
              padding: insets(0, 6, 0, 0),
            },
          }}
        >
          <Marker {...{ block, number, size, readOnly, onCheck }} />
        </Box>
      )}
      {words.length === 0 && placeholder !== undefined && (
        <Box
          ariaHidden
          style={{
            layout: { position: 'absolute', inset: { left: px(0), top: px(gap) } },
            pointerEvents: 'none',
          }}
        >
          <Text style={{ typography: { ...base, color: colorToken('placeholder') } }}>
            {placeholder}
          </Text>
        </Box>
      )}
      <LineWords
        {...over}
        chosen={chosenFrom < 0 ? null : [chosenFrom, chosenTo]}
        block={block.id}
        places={places}
        words={words}
        base={base}
        dark={dark}
        align={block.align}
        after={
          result !== undefined && (
            <Text
              ariaLabel={t('Result: {result}', { result })}
              style={{
                typography: { ...base, color: over.colors.link },
                layout: { margin: insets(0, 0, 0, 4) },
              }}
            >
              {result}
            </Text>
          )
        }
      />
    </Box>
  );
});
