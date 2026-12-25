/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { colorToken, corners, insets, pct, px, SolidMaterial } from '@kgx/ir';
import {
  Box,
  CodeHighlight,
  KgxIcon,
  Pressable,
  resolveWindowColors,
  ScrollView,
  Text,
  useKgxUi,
} from '@kgx/ui';
import { numberedMap, readInlineMarkdown } from '../formats/markdown.js';
import type { Block, Run } from '../model/types.js';
import {
  ACCENT,
  baseTypography,
  CLEAR,
  highlightColor,
  richPieceTypography,
} from '../surface/look.js';

interface PreviewCodeBlock {
  readonly type: 'code';
  readonly language?: string;
  readonly code: string;
}

type PreviewItem = Block | PreviewCodeBlock;

/** Parses Markdown source preserving fenced code block language hints for CodeHighlight. */
function parseMarkdownForPreview(source: string): readonly PreviewItem[] {
  const lines = source.replaceAll('\r\n', '\n').split('\n');
  const items: PreviewItem[] = [];
  let inFence = false;
  let fenceLang: string | undefined;
  let fenceLines: string[] = [];
  let tableRows: string[][] = [];

  const flushTable = (): void => {
    if (tableRows.length === 0) return;
    const width = Math.max(1, ...tableRows.map((r) => r.length));
    items.push({
      id: `tbl-${items.length}`,
      type: 'table',
      rows: tableRows.map((r) => Array.from({ length: width }, (_, i) => r[i] ?? '')),
      headerRow: true,
    });
    tableRows = [];
  };

  for (const line of lines) {
    const fence = /^\s*```([\w+-]*)\s*$/.exec(line);
    if (fence) {
      flushTable();
      if (!inFence) {
        inFence = true;
        fenceLang = fence[1] || undefined;
        fenceLines = [];
      } else {
        items.push({ type: 'code', language: fenceLang, code: fenceLines.join('\n') });
        inFence = false;
        fenceLang = undefined;
        fenceLines = [];
      }
      continue;
    }
    if (inFence) {
      fenceLines.push(line);
      continue;
    }
    if (/^\s*\|.*\|\s*$/.test(line)) {
      if (!/^[\s|:-]+$/.test(line)) {
        tableRows.push(
          line
            .trim()
            .replace(/^\||\|$/g, '')
            .split(/(?<!\\)\|/)
            .map((cell) => cell.trim().replaceAll('\\|', '|')),
        );
      }
      continue;
    }
    flushTable();
    if (/^\s*(?:---+|\*\*\*+|___+)\s*$/.test(line)) {
      items.push({ id: `hr-${items.length}`, type: 'rule' });
      continue;
    }
    const quote = /^\s*>\s?/.test(line);
    const text = quote ? line.replace(/^\s*>\s?/, '') : line;
    const heading = /^(#{1,6})\s+(.*)$/.exec(text);
    const list = /^(\s*)(?:([-*+])\s+\[([ xX])\]|([-*+])|(\d+)[.)])\s+(.*)$/.exec(text);
    if (heading?.[1]) {
      const lvl = heading[1].length;
      const kind = lvl === 1 ? 'title' : lvl === 2 ? 'heading' : lvl === 3 ? 'subheading' : 'h3';
      items.push({
        id: `h-${items.length}`,
        type: 'text',
        kind,
        runs: readInlineMarkdown(heading[2] ?? ''),
        indent: 0,
        checked: false,
        quote,
        align: 'left',
      });
    } else if (list) {
      const kind = list[2] ? 'check' : list[5] ? 'number' : list[4] === '-' ? 'dash' : 'bullet';
      const indent = Math.min(6, Math.floor((list[1] ?? '').replaceAll('\t', '  ').length / 2));
      items.push({
        id: `li-${items.length}`,
        type: 'text',
        kind,
        runs: readInlineMarkdown(list[6] ?? ''),
        indent,
        checked: list[3] !== undefined && list[3] !== ' ',
        quote,
        align: 'left',
      });
    } else if (text.trim() !== '') {
      items.push({
        id: `p-${items.length}`,
        type: 'text',
        kind: 'body',
        runs: readInlineMarkdown(text),
        indent: 0,
        checked: false,
        quote,
        align: 'left',
      });
    }
  }
  if (inFence && fenceLines.length > 0) {
    items.push({ type: 'code', language: fenceLang, code: fenceLines.join('\n') });
  }
  flushTable();
  return items;
}

function InlineRuns({
  runs,
  size,
  kind,
  dark,
  linkColor,
  onLink,
}: {
  readonly runs: readonly Run[];
  readonly size: number;
  readonly kind:
    | 'title'
    | 'heading'
    | 'subheading'
    | 'h3'
    | 'body'
    | 'mono'
    | 'bullet'
    | 'dash'
    | 'number'
    | 'check';
  readonly dark: boolean;
  readonly linkColor: ReturnType<typeof resolveWindowColors>['link'];
  readonly onLink: (url: string) => void;
}) {
  const base = baseTypography(kind, 'sans', size, 1.4);
  return (
    <Box
      style={{
        layout: {
          display: 'flex',
          direction: 'row',
          wrap: 'wrap',
          alignItems: 'center',
          flexGrow: 1,
          minWidth: px(0),
        },
      }}
    >
      {runs.map((run, idx) => {
        const typo = richPieceTypography(base, run.marks, linkColor);
        const content = (
          <Text
            key={idx}
            style={{
              typography: typo,
              ...(run.marks.highlight
                ? {
                    material: new SolidMaterial(
                      highlightColor(run.marks.highlight, dark ? 0.38 : 0.3),
                    ),
                    corners: corners(3, 'round'),
                    layout: { padding: insets(0, 2) },
                  }
                : run.marks.code
                  ? {
                      material: new SolidMaterial(colorToken('textPrimary', dark ? 0.12 : 0.07)),
                      corners: corners(4, 'round'),
                      layout: { padding: insets(0, 4) },
                    }
                  : {}),
            }}
          >
            {run.text}
          </Text>
        );
        if (run.marks.link) {
          const href = run.marks.link;
          return (
            <Pressable
              key={idx}
              ariaLabel={run.text}
              onActivate={() => onLink(href)}
              style={{ layout: { padding: insets(0) }, material: new SolidMaterial(CLEAR) }}
            >
              {content}
            </Pressable>
          );
        }
        return content;
      })}
    </Box>
  );
}

/** Live Markdown rendered preview built strictly with KGX primitives and theme-backed CodeHighlight. */
export function MarkdownPreview({
  source,
  size,
  onLink,
}: {
  readonly source: string;
  readonly size: number;
  readonly onLink: (url: string) => void;
}) {
  const { theme } = useKgxUi();
  const dark = theme.mode === 'dark';
  const linkColor = resolveWindowColors(theme).link;
  const items = React.useMemo(() => parseMarkdownForPreview(source), [source]);
  const blockList = React.useMemo(
    () => items.filter((item): item is Block => item.type !== 'code'),
    [items],
  );
  const numbers = React.useMemo(() => numberedMap(blockList), [blockList]);

  return (
    <ScrollView
      ariaLabel="Markdown Preview"
      style={{
        layout: { flexGrow: 1, minHeight: px(0), width: pct(100) },
        material: new SolidMaterial(colorToken('surface')),
      }}
    >
      <Box
        dataKind="editor-markdown-preview"
        style={{
          layout: {
            display: 'flex',
            direction: 'column',
            gap: px(6),
            padding: insets(20, 28, 56, 28),
            width: pct(100),
          },
        }}
      >
        {items.map((item, idx) => {
          if (item.type === 'code') {
            return (
              <Box
                key={`code-${idx}`}
                style={{
                  layout: { width: pct(100), margin: insets(4, 0), overflow: 'hidden' },
                  corners: corners(8, 'superellipse', 1.4),
                  material: new SolidMaterial(colorToken('surfaceSecondary')),
                  border: { width: 1, style: 'solid', color: colorToken('borderSubtle') },
                }}
              >
                <CodeHighlight
                  code={item.code}
                  {...(item.language ? { language: item.language } : {})}
                  fontSize={Math.max(11, size - 1)}
                />
              </Box>
            );
          }
          if (item.type === 'rule') {
            return (
              <Box
                key={item.id}
                style={{
                  layout: { width: pct(100), height: px(1), margin: insets(10, 0) },
                  material: new SolidMaterial(colorToken('border')),
                }}
              />
            );
          }
          if (item.type === 'table') {
            return (
              <Box
                key={item.id}
                style={{
                  layout: {
                    display: 'flex',
                    direction: 'column',
                    width: pct(100),
                    margin: insets(6, 0),
                    overflow: 'hidden',
                  },
                  corners: corners(8, 'superellipse', 1.4),
                  border: { width: 1, style: 'solid', color: colorToken('border') },
                }}
              >
                {item.rows.map((row, rIdx) => (
                  <Box
                    key={rIdx}
                    style={{
                      layout: { display: 'flex', direction: 'row', width: pct(100) },
                      ...(rIdx === 0
                        ? { material: new SolidMaterial(colorToken('textPrimary', 0.05)) }
                        : {}),
                      ...(rIdx > 0
                        ? {
                            border: {
                              width: 0,
                              style: 'solid',
                              color: CLEAR,
                              sides: { top: { width: 1, color: colorToken('borderSubtle') } },
                            },
                          }
                        : {}),
                    }}
                  >
                    {row.map((cell, cIdx) => (
                      <Box
                        key={cIdx}
                        style={{
                          layout: { flexGrow: 1, minWidth: px(0), padding: insets(6, 10) },
                          ...(cIdx > 0
                            ? {
                                border: {
                                  width: 0,
                                  style: 'solid',
                                  color: CLEAR,
                                  sides: { left: { width: 1, color: colorToken('borderSubtle') } },
                                },
                              }
                            : {}),
                        }}
                      >
                        <Text
                          size={Math.max(11, size - 1)}
                          weight={rIdx === 0 ? 600 : 400}
                          tone="primary"
                        >
                          {cell}
                        </Text>
                      </Box>
                    ))}
                  </Box>
                ))}
              </Box>
            );
          }

          const marker =
            item.kind === 'bullet'
              ? '•'
              : item.kind === 'dash'
                ? '–'
                : item.kind === 'number'
                  ? `${numbers.get(item.id) ?? 1}.`
                  : '';

          return (
            <Box
              key={item.id}
              style={{
                layout: {
                  display: 'flex',
                  direction: 'row',
                  alignItems: 'start',
                  gap: px(6),
                  width: pct(100),
                  padding: insets(
                    item.kind === 'title' ? 4 : item.kind === 'heading' ? 8 : 0,
                    0,
                    item.kind === 'title' ? 4 : 0,
                    item.indent * 20,
                  ),
                },
              }}
            >
              {item.quote && (
                <Box
                  ariaHidden
                  style={{
                    layout: { width: px(3), alignSelf: 'stretch', margin: insets(0, 8, 0, 0) },
                    corners: corners(2, 'round'),
                    material: new SolidMaterial(colorToken('accent', 0.55)),
                  }}
                />
              )}
              {item.kind === 'check' && (
                <Box
                  style={{
                    layout: {
                      width: px(15),
                      height: px(15),
                      margin: insets(3, 2, 0, 0),
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      flexShrink: 0,
                    },
                    corners: corners(4, 'round'),
                    material: new SolidMaterial(item.checked ? ACCENT : CLEAR),
                    border: {
                      width: 1.5,
                      style: 'solid',
                      color: item.checked ? ACCENT : colorToken('textMuted'),
                    },
                  }}
                >
                  {item.checked && (
                    <KgxIcon
                      name="check"
                      size={10}
                      strokeWidth={3}
                      color={colorToken('accentForeground')}
                    />
                  )}
                </Box>
              )}
              {marker !== '' && (
                <Text
                  size={size}
                  tone="secondary"
                  style={{ layout: { width: px(18), flexShrink: 0 } }}
                >
                  {marker}
                </Text>
              )}
              <InlineRuns
                runs={item.runs}
                size={size}
                kind={item.kind}
                dark={dark}
                linkColor={linkColor}
                onLink={onLink}
              />
            </Box>
          );
        })}
      </Box>
    </ScrollView>
  );
}
