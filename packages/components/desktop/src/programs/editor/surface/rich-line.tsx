/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { colorToken, corners, insets, pct, px, SolidMaterial } from '@kgx/ir';
import { Box, KgxIcon, Pressable, Text } from '@kgx/ui';
import { blockText } from '../model/runs.js';
import type { EditorPreferences, FontFamily, TextBlock } from '../model/types.js';
import { LineWords, type FoundRange, type LineColors } from './line.js';
import { ACCENT, baseTypography, CLEAR, lookKeyOf } from './look.js';
import type { Places } from './places.js';
import { wordsOfRuns } from './words.js';
import { useTranslation } from '../../../locale/i18n.js';

export const RICH_INDENT_STEP = 24;

function Marker({
  block,
  number,
  size,
  readOnly,
  onCheck,
}: {
  readonly block: TextBlock;
  readonly number: number;
  readonly size: number;
  readonly readOnly: boolean;
  readonly onCheck: (id: string) => void;
}) {
  const t = useTranslation();
  if (block.kind === 'check') {
    const round = Math.round(size * 1.14);
    return (
      <Pressable
        role="checkbox"
        ariaLabel={blockText(block) || t('Checklist item')}
        ariaChecked={block.checked}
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
          material: new SolidMaterial(block.checked ? ACCENT : CLEAR),
          border: {
            width: 1.5,
            style: 'solid',
            color: block.checked ? ACCENT : colorToken('textMuted'),
          },
        }}
      >
        {block.checked && (
          <KgxIcon
            name="check"
            size={size * 0.8}
            strokeWidth={3}
            color={colorToken('accentForeground')}
          />
        )}
      </Pressable>
    );
  }
  const sign =
    block.kind === 'bullet'
      ? '•'
      : block.kind === 'dash'
        ? '–'
        : block.kind === 'number'
          ? `${number}.`
          : '';
  return (
    <Text ariaHidden size={size} tone="primary" style={{ typography: { tabularNums: true } }}>
      {sign}
    </Text>
  );
}

export interface RichLineProps {
  readonly block: TextBlock;
  readonly number: number;
  readonly fontFamily: FontFamily;
  readonly size: number;
  readonly defaultSpacing: EditorPreferences['lineSpacing'];
  readonly dark: boolean;
  readonly places: Places;
  readonly chosenFrom: number;
  readonly chosenTo: number;
  readonly caret: number | null;
  readonly found: readonly FoundRange[];
  readonly colors: LineColors;
  readonly caretRef: (node: unknown) => void;
  readonly beat: number;
  readonly placeholder: string | undefined;
  readonly readOnly: boolean;
  readonly onCheck: (id: string) => void;
}

/** Single rich-text paragraph block supporting styles, lists, quotes, alignment and highlights. */
export const RichLine = React.memo(function RichLine({
  block,
  number,
  fontFamily,
  size,
  defaultSpacing,
  dark,
  places,
  chosenFrom,
  chosenTo,
  caret: caretAt,
  found,
  colors,
  caretRef,
  beat,
  placeholder,
  readOnly,
  onCheck,
}: RichLineProps) {
  const words = React.useMemo(() => wordsOfRuns(block.runs), [block.runs]);
  const spacing = block.spacing ?? defaultSpacing;
  const base = React.useMemo(
    () => baseTypography(block.kind, fontFamily, size, spacing),
    [block.kind, fontFamily, size, spacing],
  );
  const node = React.useRef<unknown>(null);
  const look = lookKeyOf(block.kind, fontFamily, size);
  React.useLayoutEffect(() => {
    places.block(block.id, node.current, look);
  }, [places, block.id, look]);
  React.useLayoutEffect(() => () => places.block(block.id, null), [places, block.id]);

  const marked = ['bullet', 'dash', 'number', 'check'].includes(block.kind);
  const letters = base.size ?? size;
  const topGap =
    block.kind === 'title'
      ? 8
      : block.kind === 'heading'
        ? 12
        : block.kind === 'subheading'
          ? 8
          : 2;
  const bottomGap = block.kind === 'title' ? 6 : 2;

  return (
    <Box
      boxRef={node}
      dataKind="editor-rich-line"
      dataAttrs={{ 'data-kind': block.kind }}
      style={{
        layout: {
          display: 'flex',
          direction: 'row',
          alignItems: 'start',
          width: pct(100),
          position: 'relative',
          padding: insets(
            topGap,
            block.kind === 'mono' ? 8 : 0,
            bottomGap,
            block.indent * RICH_INDENT_STEP + (block.kind === 'mono' ? 8 : 0),
          ),
        },
        ...(block.kind === 'mono'
          ? {
              material: new SolidMaterial(colorToken('textPrimary', 0.05)),
              corners: corners(4, 'round'),
            }
          : {}),
      }}
    >
      {block.quote && (
        <Box
          ariaHidden
          style={{
            layout: { width: px(3), alignSelf: 'stretch', margin: insets(0, 12, 0, 2) },
            corners: corners(1.5, 'round'),
            material: new SolidMaterial(colorToken('accent', 0.55)),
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
              width: px(RICH_INDENT_STEP),
              height: px(letters * spacing),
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
            layout: { position: 'absolute', inset: { left: px(0), top: px(topGap) } },
            pointerEvents: 'none',
          }}
        >
          <Text style={{ typography: { ...base, color: colorToken('placeholder') } }}>
            {placeholder}
          </Text>
        </Box>
      )}
      <LineWords
        chosen={chosenFrom < 0 ? null : [chosenFrom, chosenTo]}
        caret={caretAt}
        found={found}
        block={block.id}
        places={places}
        words={words}
        base={base}
        dark={dark}
        align={block.align}
        colors={colors}
        caretRef={caretRef}
        beat={beat}
      />
    </Box>
  );
});
