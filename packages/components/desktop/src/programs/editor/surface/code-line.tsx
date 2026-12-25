/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { colorToken, insets, pct, px, SolidMaterial } from '@kgx/ir';
import { Box, Text, type SyntaxTheme, type SyntaxToken } from '@kgx/ui';
import { blockText } from '../model/runs.js';
import type { TextBlock } from '../model/types.js';
import { LineWords, type FoundRange, type LineColors } from './line.js';
import { codeTypography } from './look.js';
import type { Places } from './places.js';
import { splitCodeLine } from './words.js';

export interface CodeLineProps {
  readonly block: TextBlock;
  readonly lineNumber: number;
  readonly gutterWidth: number;
  readonly showLineNumbers: boolean;
  readonly active: boolean;
  readonly tokens: readonly SyntaxToken[];
  readonly size: number;
  readonly tabWidth: number;
  readonly wordWrap: boolean;
  readonly hangingIndent: boolean;
  readonly showGuides: boolean;
  readonly showInvisibles: boolean;
  readonly dark: boolean;
  readonly syntaxTheme: SyntaxTheme;
  readonly places: Places;
  readonly chosenFrom: number;
  readonly chosenTo: number;
  readonly caret: number | null;
  readonly found: readonly FoundRange[];
  readonly brackets: readonly number[];
  readonly colors: LineColors;
  readonly caretRef: (node: unknown) => void;
  readonly beat: number;
}

/** Single syntax-highlighted code line with line number gutter, indent guides, and hanging-indent wrap. */
export const CodeLine = React.memo(function CodeLine({
  block,
  lineNumber,
  gutterWidth,
  showLineNumbers,
  active,
  tokens,
  size,
  tabWidth,
  wordWrap,
  hangingIndent,
  showGuides,
  showInvisibles,
  dark,
  syntaxTheme,
  places,
  chosenFrom,
  chosenTo,
  caret: caretAt,
  found,
  brackets,
  colors,
  caretRef,
  beat,
}: CodeLineProps) {
  const raw = blockText(block);
  const base = React.useMemo(() => codeTypography(size), [size]);
  const split = React.useMemo(
    () => splitCodeLine(raw, tokens, tabWidth, showInvisibles, wordWrap && hangingIndent),
    [raw, tokens, tabWidth, showInvisibles, wordWrap, hangingIndent],
  );
  const node = React.useRef<unknown>(null);
  const look = Math.round(size * 100);
  React.useLayoutEffect(() => {
    places.block(block.id, node.current, look);
  }, [places, block.id, look]);
  React.useLayoutEffect(() => () => places.block(block.id, null), [places, block.id]);

  return (
    <Box
      boxRef={node}
      dataKind="editor-code-line"
      style={{
        layout: {
          display: 'flex',
          direction: 'row',
          alignItems: 'start',
          width: wordWrap ? pct(100) : undefined,
          minWidth: pct(100),
          padding: insets(1, 16, 1, showLineNumbers ? 0 : 16),
        },
        ...(active
          ? { material: new SolidMaterial(colorToken('textPrimary', dark ? 0.055 : 0.038)) }
          : {}),
      }}
    >
      {showLineNumbers && (
        <Box
          ariaHidden
          style={{
            layout: {
              width: px(gutterWidth),
              flexShrink: 0,
              padding: insets(0, 12, 0, 8),
              display: 'flex',
              direction: 'row',
              justifyContent: 'end',
            },
          }}
        >
          <Text
            style={{
              typography: {
                fontFamily: 'mono',
                size: Math.max(10, size - 1.5),
                lineHeight: 1.55,
                tabularNums: true,
                color: colorToken(active ? 'textPrimary' : 'textMuted', active ? 0.9 : 0.65),
              },
            }}
          >
            {String(lineNumber)}
          </Text>
        </Box>
      )}
      <LineWords
        code
        syntaxTheme={syntaxTheme}
        indentWord={split.indentWord}
        words={split.contentWords}
        chosen={chosenFrom < 0 ? null : [chosenFrom, chosenTo]}
        caret={caretAt}
        found={found}
        brackets={brackets}
        wrap={wordWrap}
        indentGuides={showGuides ? split.indentGuides : 0}
        tabWidth={tabWidth}
        block={block.id}
        places={places}
        base={base}
        dark={dark}
        colors={colors}
        caretRef={caretRef}
        beat={beat}
      />
    </Box>
  );
});
