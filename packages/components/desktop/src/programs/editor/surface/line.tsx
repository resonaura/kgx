/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import {
  colorToken,
  corners,
  insets,
  px,
  SolidMaterial,
  type ColorValue,
  type TypographyStyle,
} from '@kgx/ir';
import { Box, Text, TextCaret, type SyntaxTheme } from '@kgx/ui';
import { highlightColor, richPieceTypography, syntaxPieceTypography } from './look.js';
import type { Places } from './places.js';
import { headOf, middleOf, type Piece, type Word } from './words.js';

export interface FoundRange {
  readonly from: number;
  readonly to: number;
  readonly current: boolean;
}

export interface LineColors {
  readonly chosen: ColorValue;
  readonly found: ColorValue;
  readonly current: ColorValue;
  readonly bracket: ColorValue;
  readonly link: ColorValue;
  readonly caret: boolean;
}

export interface LineOverlay {
  readonly chosen: readonly [number, number] | null;
  readonly caret: number | null;
  readonly found: readonly FoundRange[];
  readonly brackets?: readonly number[];
}

export function Pieces({
  pieces,
  base,
  dark,
  link,
  code,
  syntaxTheme,
  hidden,
}: {
  readonly pieces: readonly Piece[];
  readonly base: TypographyStyle;
  readonly dark: boolean;
  readonly link: ColorValue;
  readonly code?: boolean;
  readonly syntaxTheme?: SyntaxTheme;
  readonly hidden?: boolean;
}) {
  return pieces.map((piece, index) => {
    const typography = code
      ? syntaxPieceTypography(base, piece.syntax, syntaxTheme, hidden, piece.invisible)
      : richPieceTypography(base, piece.marks, link, hidden);
    const hasHighlight = !code && !hidden && piece.marks.highlight !== undefined;
    const hasInlineCode = !code && !hidden && piece.marks.code === true;
    return (
      <Text
        key={index}
        ariaHidden={hidden}
        style={{
          typography,
          layout: {
            flexShrink: 0,
            ...(hidden ? {} : { position: 'relative' }),
            ...(hasInlineCode ? { padding: insets(0, 3) } : {}),
          },
          ...(hasHighlight && piece.marks.highlight
            ? {
                material: new SolidMaterial(
                  highlightColor(piece.marks.highlight, dark ? 0.38 : 0.3),
                ),
                corners: corners(3, 'round'),
              }
            : hasInlineCode
              ? {
                  material: new SolidMaterial(colorToken('textPrimary', dark ? 0.12 : 0.07)),
                  corners: corners(4, 'round'),
                }
              : {}),
        }}
      >
        {piece.display ?? piece.text}
      </Text>
    );
  });
}

const row = { display: 'flex', direction: 'row', alignItems: 'center', flexShrink: 0 } as const;

function Behind({
  pieces,
  from,
  to,
  color,
  rounded,
  ...rest
}: {
  readonly pieces: readonly Piece[];
  readonly from: number;
  readonly to: number;
  readonly color: ColorValue;
  readonly rounded?: boolean;
  readonly base: TypographyStyle;
  readonly dark: boolean;
  readonly link: ColorValue;
  readonly code?: boolean;
  readonly syntaxTheme?: SyntaxTheme;
}) {
  return (
    <Box
      ariaHidden
      style={{
        layout: { ...row, position: 'absolute', inset: { left: px(0), top: px(0), bottom: px(0) } },
        pointerEvents: 'none',
      }}
    >
      <Pieces {...rest} hidden pieces={headOf(pieces, from)} />
      <Box
        style={{
          layout: row,
          material: new SolidMaterial(color),
          ...(rounded ? { corners: corners(3, 'round') } : {}),
        }}
      >
        <Pieces {...rest} hidden pieces={middleOf(pieces, from, to)} />
      </Box>
    </Box>
  );
}

function Caret({
  size,
  lineHeight,
  shown,
  beat,
  caretRef,
}: {
  readonly size: number;
  readonly lineHeight: number;
  readonly shown: boolean;
  readonly beat: number;
  readonly caretRef: (node: unknown) => void;
}) {
  const height = size * lineHeight;
  return shown ? (
    <TextCaret fontSize={size} lineHeight={height} beat={beat} caretRef={caretRef} />
  ) : (
    <Box
      boxRef={caretRef}
      style={{ layout: { width: px(0), height: px(height), flexShrink: 0 } }}
    />
  );
}

interface WordProps {
  readonly word: Word;
  readonly index: number;
  readonly block: string;
  readonly places: Places;
  readonly base: TypographyStyle;
  readonly dark: boolean;
  readonly code?: boolean;
  readonly syntaxTheme?: SyntaxTheme;
  readonly chosen: readonly [number, number] | null;
  readonly caret: number | null;
  readonly found: readonly FoundRange[];
  readonly brackets: readonly number[];
  readonly colors: LineColors;
  readonly caretRef: (node: unknown) => void;
  readonly beat: number;
}

const NO_FOUND: readonly FoundRange[] = [];
const NO_BRACKETS: readonly number[] = [];

const LineWord = React.memo(function LineWord({
  word,
  index,
  block,
  places,
  base,
  dark,
  code,
  syntaxTheme,
  chosen,
  caret,
  found,
  brackets,
  colors,
  caretRef,
  beat,
}: WordProps) {
  const node = React.useRef<unknown>(null);
  React.useLayoutEffect(() => {
    places.word(block, index, { word, node: node.current });
  }, [places, block, index, word]);
  React.useLayoutEffect(() => () => places.word(block, index, null), [places, block, index]);

  const looks = { pieces: word.pieces, base, dark, code, syntaxTheme, link: colors.link };
  return (
    <Box boxRef={node} style={{ layout: { ...row, position: 'relative' } }}>
      {brackets.map((at) => (
        <Behind key={`br-${at}`} {...looks} from={at} to={at + 1} color={colors.bracket} rounded />
      ))}
      {found.map((hit) => (
        <Behind
          key={`hit-${hit.from}`}
          {...looks}
          from={hit.from}
          to={hit.to}
          color={hit.current ? colors.current : colors.found}
          rounded
        />
      ))}
      {chosen && <Behind {...looks} from={chosen[0]} to={chosen[1]} color={colors.chosen} />}
      <Pieces {...looks} />
      {caret !== null && (
        <Box
          style={{
            layout: {
              ...row,
              position: 'absolute',
              inset: { left: px(0), top: px(0), bottom: px(0) },
            },
            pointerEvents: 'none',
          }}
        >
          <Pieces {...looks} hidden pieces={headOf(word.pieces, caret)} />
          <Caret
            size={base.size ?? 14}
            lineHeight={base.lineHeight ?? 1.4}
            shown={colors.caret}
            beat={beat}
            caretRef={caretRef}
          />
        </Box>
      )}
    </Box>
  );
});

const clipRange = (
  part: readonly [number, number] | null,
  { from, to }: Word,
): readonly [number, number] | null => {
  if (!part) return null;
  const start = Math.max(part[0], from);
  const end = Math.min(part[1], to);
  return start < end ? [start - from, end - from] : null;
};

/**
 * Renders a line of words with optional hanging-indent soft wrapping:
 * When `indentWord` is present and `wrap` is true, `indentWord` sits in a non-wrapping left slot
 * so every wrapped continuation row stays cleanly aligned to the line's indentation column.
 */
export function LineWords({
  indentWord = null,
  words,
  chosen,
  caret,
  found,
  brackets = NO_BRACKETS,
  align = 'left',
  wrap = true,
  indentGuides = 0,
  tabWidth = 2,
  after,
  ...rest
}: Omit<WordProps, 'word' | 'index' | 'caret' | 'chosen' | 'found' | 'brackets'> &
  LineOverlay & {
    readonly indentWord?: Word | null;
    readonly words: readonly Word[];
    readonly align?: 'left' | 'center' | 'right';
    readonly wrap?: boolean;
    readonly indentGuides?: number;
    readonly tabWidth?: number;
    readonly after?: React.ReactNode;
  }) {
  const allWords = indentWord ? [indentWord, ...words] : words;
  const last = allWords.at(-1);
  const holder =
    caret === null
      ? undefined
      : (allWords.find(({ from, to }) => caret >= from && caret < to) ??
        (last?.to === caret ? last : undefined));

  const { base, colors, caretRef, beat } = rest;
  const lineH = base.lineHeight ?? 1.4;
  const fontSize = base.size ?? 14;
  const charPx = fontSize * 0.6;

  const renderWord = (word: Word, index: number) => {
    const part = clipRange(chosen, word);
    const hits =
      found.length === 0
        ? NO_FOUND
        : found.flatMap((hit): FoundRange[] => {
            const inside = clipRange([hit.from, hit.to], word);
            return inside ? [{ from: inside[0], to: inside[1], current: hit.current }] : [];
          });
    const localBrackets =
      brackets.length === 0
        ? NO_BRACKETS
        : brackets.filter((b) => b >= word.from && b < word.to).map((b) => b - word.from);

    return (
      <LineWord
        key={index}
        {...rest}
        word={word}
        index={index}
        chosen={part}
        caret={holder === word && caret !== null ? caret - word.from : null}
        found={hits.length > 0 ? hits : NO_FOUND}
        brackets={localBrackets.length > 0 ? localBrackets : NO_BRACKETS}
      />
    );
  };

  const guides =
    indentGuides > 0 ? (
      <Box
        ariaHidden
        style={{
          layout: {
            position: 'absolute',
            inset: { left: px(0), top: px(0), bottom: px(0) },
          },
          pointerEvents: 'none',
        }}
      >
        {Array.from({ length: indentGuides }, (_, i) => (
          <Box
            key={i}
            style={{
              layout: {
                position: 'absolute',
                inset: { left: px(Math.round(i * tabWidth * charPx)), top: px(0), bottom: px(0) },
                width: px(1),
              },
              material: new SolidMaterial(colorToken('borderSubtle', 0.55)),
            }}
          />
        ))}
      </Box>
    ) : null;

  if (indentWord) {
    return (
      <Box
        style={{
          layout: {
            display: 'flex',
            direction: 'row',
            alignItems: 'start',
            flexGrow: 1,
            minWidth: px(0),
            minHeight: px(fontSize * lineH),
            position: 'relative',
          },
        }}
      >
        {guides}
        <Box style={{ layout: { display: 'flex', direction: 'row', flexShrink: 0 } }}>
          {renderWord(indentWord, 0)}
        </Box>
        <Box
          style={{
            layout: {
              display: 'flex',
              direction: 'row',
              wrap: wrap ? 'wrap' : 'nowrap',
              alignItems: 'center',
              flexGrow: 1,
              minWidth: px(0),
            },
          }}
        >
          {words.map((word, idx) => renderWord(word, idx + 1))}
          {after}
        </Box>
      </Box>
    );
  }

  return (
    <Box
      style={{
        layout: {
          display: 'flex',
          direction: 'row',
          wrap: wrap ? 'wrap' : 'nowrap',
          alignItems: 'center',
          justifyContent: align === 'left' ? 'start' : align === 'right' ? 'end' : 'center',
          flexGrow: 1,
          minWidth: px(0),
          minHeight: px(fontSize * lineH),
          padding: insets(0),
          position: 'relative',
        },
      }}
    >
      {guides}
      {words.map((word, index) => renderWord(word, index))}
      {words.length === 0 && caret !== null && (
        <Caret
          size={fontSize}
          lineHeight={lineH}
          shown={colors.caret}
          beat={beat}
          caretRef={caretRef}
        />
      )}
      {after}
    </Box>
  );
}
