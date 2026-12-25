/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { colorToken, insets, pct, px, SolidMaterial } from '@kgx/ir';
import { Box, ScrollView } from '@kgx/ui';
import { readInlineMarkdown } from '../formats/markdown.js';
import { PageItems, type PageItem } from './page.js';

/** Parses Markdown source preserving fenced code block language hints for CodeHighlight. */
export function parseMarkdownForPreview(source: string): readonly PageItem[] {
  const lines = source.replaceAll('\r\n', '\n').split('\n');
  const items: PageItem[] = [];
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
  const items = React.useMemo(() => parseMarkdownForPreview(source), [source]);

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
        <PageItems items={items} size={size} onLink={onLink} />
      </Box>
    </ScrollView>
  );
}
