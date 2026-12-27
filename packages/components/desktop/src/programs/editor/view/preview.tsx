/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import {
  MarkdownPreview as SharedMarkdownPreview,
  parseMarkdownDocument,
  type ScrollSyncController,
} from '@kgx/ui';
import { readInlineMarkdown } from '../formats/markdown.js';
import type { EditorWriter } from '../model/writer.js';
import {
  deleteMarkdownLines,
  insertMarkdownBlockAfter,
  patchMarkdownLines,
  toggleTaskLine,
} from '../markdown/patch.js';
import type { PageItem } from './page.js';

/** Legacy helper kept for compatibility with external callers needing read-only `PageItem`s. */
export function parseMarkdownForPreview(source: string): readonly PageItem[] {
  const blocks = parseMarkdownDocument(source);
  const items: PageItem[] = [];
  for (const block of blocks) {
    if (block.type === 'code') {
      items.push({
        type: 'code',
        ...(block.language ? { language: block.language } : {}),
        code: block.code,
      });
    } else if (block.type === 'rule') {
      items.push({ id: block.id, type: 'rule' });
    } else if (block.type === 'table') {
      items.push({ id: block.id, type: 'table', rows: block.rows, headerRow: true });
    } else if (block.type === 'heading') {
      const kind =
        block.level === 1
          ? 'title'
          : block.level === 2
            ? 'heading'
            : block.level === 3
              ? 'subheading'
              : 'h3';
      items.push({
        id: block.id,
        type: 'text',
        kind,
        runs: block.runs,
        indent: 0,
        checked: false,
        quote: false,
        align: 'left',
      });
    } else if (block.type === 'list-item') {
      items.push({
        id: block.id,
        type: 'text',
        kind: block.listKind,
        runs: block.runs,
        indent: block.indent,
        checked: block.checked,
        quote: false,
        align: 'left',
      });
    } else if (block.type === 'blockquote' || block.type === 'alert') {
      items.push({
        id: block.id,
        type: 'text',
        kind: 'body',
        runs: block.runs,
        indent: 0,
        checked: false,
        quote: true,
        align: 'left',
      });
    } else if (block.type === 'paragraph' || block.type === 'footnote') {
      items.push({
        id: block.id,
        type: 'text',
        kind: 'body',
        runs: block.runs,
        indent: 0,
        checked: false,
        quote: false,
        align: 'left',
      });
    } else {
      items.push({
        id: block.id,
        type: 'text',
        kind: 'body',
        runs: readInlineMarkdown(block.alt || block.url),
        indent: 0,
        checked: false,
        quote: false,
        align: 'left',
      });
    }
  }
  return items;
}

export interface MarkdownPreviewProps {
  readonly source: string;
  readonly size: number;
  readonly writer?: EditorWriter;
  readonly readOnly?: boolean;
  readonly activeSourceLine?: number;
  readonly scrollSync?: ScrollSyncController;
  readonly onCopy?: (text: string) => void;
  readonly onLink: (url: string) => void;
  readonly onSelectSourceLine?: (line: number) => void;
}

/**
 * Editor host adapter over `@kgx/ui`'s unified Notes-styled editable `<MarkdownPreview />`,
 * bridging surgical block edits directly into `EditorWriter` with full undo/redo and WASM scroll sync.
 */
export function MarkdownPreview({
  source,
  size,
  writer,
  readOnly = false,
  activeSourceLine,
  scrollSync,
  onCopy,
  onLink,
  onSelectSourceLine,
}: MarkdownPreviewProps): React.ReactElement {
  const effectiveReadOnly = readOnly || writer === undefined;

  const handlePatchLines = React.useCallback(
    (startLine: number, endLine: number, lines: readonly string[], typing: boolean) => {
      if (!writer || effectiveReadOnly) return;
      writer.act((draft) => patchMarkdownLines(draft, startLine, endLine, lines), typing);
    },
    [writer, effectiveReadOnly],
  );

  const handleToggleTask = React.useCallback(
    (line: number) => {
      if (!writer || effectiveReadOnly) return;
      writer.act((draft) => toggleTaskLine(draft, line));
    },
    [writer, effectiveReadOnly],
  );

  const handleInsertAfter = React.useCallback(
    (afterLine: number, lines: readonly string[]): number => {
      if (!writer || effectiveReadOnly) return afterLine + 1;
      let insertedAt = afterLine + 1;
      writer.act((draft) => {
        const res = insertMarkdownBlockAfter(draft, afterLine, lines);
        insertedAt = res.insertedStartLine;
        return res.draft;
      });
      return insertedAt;
    },
    [writer, effectiveReadOnly],
  );

  const handleDeleteLines = React.useCallback(
    (startLine: number, endLine: number) => {
      if (!writer || effectiveReadOnly) return;
      writer.act((draft) => deleteMarkdownLines(draft, startLine, endLine));
    },
    [writer, effectiveReadOnly],
  );

  return (
    <SharedMarkdownPreview
      source={source}
      size={size}
      readOnly={effectiveReadOnly}
      {...(activeSourceLine !== undefined ? { activeSourceLine } : {})}
      {...(scrollSync ? { scrollSync } : {})}
      {...(writer ? { onPatchLines: handlePatchLines } : {})}
      onToggleTask={handleToggleTask}
      onInsertAfter={handleInsertAfter}
      onDeleteLines={handleDeleteLines}
      {...(onCopy ? { onCopy } : {})}
      onLink={onLink}
      {...(onSelectSourceLine ? { onSelectSourceLine } : {})}
    />
  );
}
