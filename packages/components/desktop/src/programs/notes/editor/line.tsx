/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { corners, insets, px, SolidMaterial, type ColorValue, type TypographyStyle } from '@kgx/ir';
import { Box, Text, TextCaret } from '@kgx/ui';
import { highlightColor, letters, LINE } from './look.js';
import type { Places } from './places.js';
import { headOf, middleOf, type Piece, type Word } from './words.js';

export interface Found {
  readonly from: number;
  readonly to: number;
  readonly current: boolean;
}

/** What lies on the letters of a line. */
export interface Over {
  /** What is chosen, by its first and last place. */
  readonly chosen: readonly [number, number] | null;
  /** Where the caret is, if it is in this line. */
  readonly caret: number | null;
  readonly found: readonly Found[];
}

export function Pieces({
  pieces,
  base,
  dark,
  link,
  hidden,
}: {
  readonly pieces: readonly Piece[];
  readonly base: TypographyStyle;
  readonly dark: boolean;
  readonly link: ColorValue;
  readonly hidden?: boolean;
}) {
  return pieces.map((piece, index) => (
    <Text
      key={index}
      ariaHidden={hidden}
      style={{
        typography: letters(base, piece.marks, link, hidden),
        // Above what is chosen or found, which lies behind the letters.
        layout: { flexShrink: 0, ...(hidden ? {} : { position: 'relative' }) },
        ...(piece.marks.highlight && !hidden
          ? {
              material: new SolidMaterial(highlightColor(piece.marks.highlight, dark ? 0.38 : 0.3)),
              corners: corners(3, 'round'),
            }
          : {}),
      }}
    >
      {piece.text}
    </Text>
  ));
}

const row = { display: 'flex', direction: 'row', alignItems: 'center', flexShrink: 0 } as const;

/** A colour behind some letters. The same letters without a colour give it its place. */
function Behind({
  pieces,
  from,
  to,
  color,
  ...rest
}: {
  readonly pieces: readonly Piece[];
  readonly from: number;
  readonly to: number;
  readonly color: ColorValue;
  readonly base: TypographyStyle;
  readonly dark: boolean;
  readonly link: ColorValue;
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
      <Box style={{ layout: row, material: new SolidMaterial(color) }}>
        <Pieces {...rest} hidden pieces={middleOf(pieces, from, to)} />
      </Box>
    </Box>
  );
}

/** The caret of the app. Where it is not to be seen its place is still known. */
function Caret({
  size,
  shown,
  beat,
  caretRef,
}: {
  readonly size: number;
  readonly shown: boolean;
  readonly beat: number;
  readonly caretRef: (node: unknown) => void;
}) {
  const height = size * LINE;
  return shown ? (
    <TextCaret fontSize={size} lineHeight={height} beat={beat} caretRef={caretRef} />
  ) : (
    <Box
      boxRef={caretRef}
      style={{ layout: { width: px(0), height: px(height), flexShrink: 0 } }}
    />
  );
}

interface WordProps extends Omit<Over, 'found'> {
  readonly word: Word;
  readonly index: number;
  readonly block: string;
  readonly places: Places;
  readonly base: TypographyStyle;
  readonly dark: boolean;
  readonly found: readonly Found[];
  readonly colors: LineColors;
  readonly caretRef: (node: unknown) => void;
  /** Another number after every change, so that the caret is seen at once. */
  readonly beat: number;
}

export interface LineColors {
  readonly chosen: ColorValue;
  readonly found: ColorValue;
  readonly current: ColorValue;
  /** Of what can be pressed. */
  readonly link: ColorValue;
  readonly caret: boolean;
}

const NONE: readonly Found[] = [];

const LineWord = React.memo(function LineWord({
  word,
  index,
  block,
  places,
  base,
  dark,
  chosen,
  caret,
  found,
  colors,
  caretRef,
  beat,
}: WordProps) {
  const node = React.useRef<unknown>(null);
  React.useLayoutEffect(() => {
    places.word(block, index, { word, node: node.current });
  }, [places, block, index, word]);
  React.useLayoutEffect(() => () => places.word(block, index, null), [places, block, index]);
  const { pieces } = word;
  const looks = { pieces, base, dark, link: colors.link };
  return (
    <Box boxRef={node} style={{ layout: { ...row, position: 'relative' } }}>
      {found.map((hit) => (
        <Behind
          key={hit.from}
          {...looks}
          from={hit.from}
          to={hit.to}
          color={hit.current ? colors.current : colors.found}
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
          <Pieces {...looks} hidden pieces={headOf(pieces, caret)} />
          <Caret size={base.size ?? 14} shown={colors.caret} beat={beat} caretRef={caretRef} />
        </Box>
      )}
    </Box>
  );
});

const cut = (
  part: readonly [number, number] | null,
  { from, to }: Word,
): readonly [number, number] | null => {
  if (!part) return null;
  const [start, end] = [Math.max(part[0], from), Math.min(part[1], to)];
  return start < end ? [start - from, end - from] : null;
};

/** Words of a line that flow like those of any text; the host breaks the lines. */
export function LineWords({
  words,
  chosen,
  caret,
  found,
  align,
  after,
  ...rest
}: Omit<WordProps, 'word' | 'index' | 'caret' | 'chosen' | 'found'> &
  Over & {
    readonly words: readonly Word[];
    readonly align: 'left' | 'center' | 'right';
    readonly after?: React.ReactNode;
  }) {
  const last = words.at(-1);
  // Between two words the caret belongs to the second one, but for the end of the line.
  const holder =
    caret === null
      ? undefined
      : (words.find(({ from, to }) => caret >= from && caret < to) ??
        (last?.to === caret ? last : undefined));
  const { base, colors, caretRef, beat } = rest;
  return (
    <Box
      style={{
        layout: {
          display: 'flex',
          direction: 'row',
          wrap: 'wrap',
          alignItems: 'center',
          justifyContent: align === 'left' ? 'start' : align === 'right' ? 'end' : 'center',
          flexGrow: 1,
          minWidth: px(0),
          minHeight: px((base.size ?? 14) * 1.4),
          padding: insets(0),
        },
      }}
    >
      {words.map((word, index) => {
        const part = cut(chosen, word);
        const hits = found.flatMap((hit): Found[] => {
          const inside = cut([hit.from, hit.to], word);
          return inside ? [{ from: inside[0], to: inside[1], current: hit.current }] : [];
        });
        return (
          <LineWord
            key={index}
            {...rest}
            beat={word === holder ? beat : 0}
            word={word}
            index={index}
            chosen={part}
            caret={word === holder && caret !== null ? caret - word.from : null}
            found={hits.length > 0 ? hits : NONE}
          />
        );
      })}
      {words.length === 0 && caret !== null && (
        <Caret size={base.size ?? 14} shown={colors.caret} beat={beat} caretRef={caretRef} />
      )}
      {after}
    </Box>
  );
}
