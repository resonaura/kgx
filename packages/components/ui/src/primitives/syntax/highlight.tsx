/*
 * KazumiGX.
 * Licensed under the Apache License, Version 2.0; see LICENSE.
 * SPDX-License-Identifier: Apache-2.0.
 */

import * as React from 'react';
import { colorToken, insets, pct, px, type UiStyleSpec } from '@kgx/ir';
import { composeStyles } from '../../styles/sheet.js';
import { Box, Row, Stack, Text } from '../elements.js';
import { ScrollView } from '../media.js';
import { highlightCode } from './engine.js';
import { DEFAULT_SYNTAX_THEME, syntaxTokenStyle } from './theme.js';
import type { SyntaxTheme } from './types.js';

const SyntaxThemeContext = React.createContext<SyntaxTheme>(DEFAULT_SYNTAX_THEME);

/** Overrides the syntax highlighting token palette within a subtree (defaults to global theme tokens). */
export function SyntaxThemeProvider({
  theme,
  children,
}: {
  readonly theme: SyntaxTheme;
  readonly children: React.ReactNode;
}): React.ReactElement {
  return <SyntaxThemeContext.Provider value={theme}>{children}</SyntaxThemeContext.Provider>;
}

/** Returns the active `SyntaxTheme` from context (using KGX global `colorToken(...)` by default). */
export function useSyntaxTheme(): SyntaxTheme {
  return React.useContext(SyntaxThemeContext);
}

export interface CodeHighlightProps {
  readonly code: string;
  readonly language?: string;
  readonly fileName?: string;
  readonly showLineNumbers?: boolean;
  readonly syntaxTheme?: SyntaxTheme;
  readonly fontSize?: number;
  readonly lineHeight?: number;
  readonly style?: UiStyleSpec;
}

/**
 * Pure KGX-primitive syntax highlighter rendering tokenized code strictly with `ScrollView`,
 * `Stack`, `Row`, `Text`, and global theme `colorToken(...)` colors—identical across DOM, WASM,
 * native desktop, and mobile renderers.
 */
export function CodeHighlight({
  code,
  language,
  fileName,
  showLineNumbers = false,
  syntaxTheme: themeOverride,
  fontSize = 12.5,
  lineHeight = 1.55,
  style,
}: CodeHighlightProps): React.ReactElement {
  const contextTheme = useSyntaxTheme();
  const activeTheme = themeOverride ?? contextTheme;

  const result = React.useMemo(
    () => highlightCode(code, { language, fileName }),
    [code, fileName, language],
  );

  const lineDigits = String(result.lines.length).length;
  const gutterWidth = Math.max(24, lineDigits * 8 + 14);
  const rowHeight = Math.round(fontSize * lineHeight);

  return (
    <Box
      dataKind="code-highlight"
      // Code is read from left to right in every language.
      style={composeStyles(
        { layout: { width: pct(100), minWidth: px(0), writingDirection: 'ltr' } },
        style,
      )}
    >
      <ScrollView orientation="horizontal" style={{ layout: { width: pct(100), minWidth: px(0) } }}>
        <Stack gapPx={1} style={{ layout: { minWidth: pct(100), padding: insets(12, 14) } }}>
          {result.lines.map((tokens, lineIdx) => (
            <Row
              key={lineIdx}
              gapPx={0}
              align="center"
              style={{ layout: { minWidth: pct(100), minHeight: px(rowHeight) } }}
            >
              {showLineNumbers && (
                <Text
                  mono
                  size={fontSize - 0.5}
                  style={{
                    layout: {
                      width: px(gutterWidth),
                      flexShrink: 0,
                      padding: insets(0, 14, 0, 0),
                    },
                    typography: {
                      color: colorToken('textMuted'),
                      align: 'right',
                      tabularNums: true,
                      lineHeight,
                      whiteSpace: 'pre',
                    },
                  }}
                >
                  {String(lineIdx + 1)}
                </Text>
              )}
              {tokens.length === 0 ? (
                <Text
                  mono
                  size={fontSize}
                  style={{
                    layout: { flexShrink: 0 },
                    typography: {
                      color: activeTheme.plain.color,
                      lineHeight,
                      whiteSpace: 'pre',
                    },
                  }}
                >
                  {' '}
                </Text>
              ) : (
                tokens.map((tok, tokIdx) => (
                  <Text
                    key={tokIdx}
                    mono
                    size={fontSize}
                    style={syntaxTokenStyle(tok.role, activeTheme, fontSize, lineHeight)}
                  >
                    {tok.text}
                  </Text>
                ))
              )}
            </Row>
          ))}
        </Stack>
      </ScrollView>
    </Box>
  );
}
