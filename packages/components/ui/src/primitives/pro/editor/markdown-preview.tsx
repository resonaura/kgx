/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { colorToken, corners, insets, pct, px, SolidMaterial } from '@kgx/ir';
import { Box, Pressable, Text } from '../../elements.js';
import { KgxIcon } from '../../icons/lucide.js';
import type { SemanticIconName } from '../../icons/types.js';
import { ScrollView } from '../../media.js';
import { markdownListNumbers, parseMarkdownDocument } from './markdown-parse.js';
import {
  deleteSourceLines,
  insertSourceBlockAfter,
  patchSourceLines,
  toggleSourceTaskLine,
} from './markdown-patch.js';
import { EditableCodeBlock } from './preview-code.js';
import { EditableImageBlock, EditableMarkdownTable, EditableRuleBlock } from './preview-media.js';
import { EditableTextBlock } from './preview-text.js';
import type { ScrollSyncController } from './scroll-sync.js';
import type { MarkdownBlock } from './types.js';
import { useSay } from '../../provider/language.js';

const QUICK_INSERTS: readonly (readonly [string, SemanticIconName, readonly string[]])[] = [
  ['Text', 'compose', ['']],
  ['Heading', 'highlighter', ['## Heading']],
  ['Task', 'checklist', ['- [ ] New task']],
  ['Callout', 'info', ['> [!NOTE]', '> Write a note…']],
  ['Code', 'terminal', ['```ts', '// code', '```']],
  ['Table', 'table', ['| Column 1 | Column 2 |', '| --- | --- |', '| Value 1 | Value 2 |']],
  [
    'Diagram',
    'sparkles',
    ['```mermaid', 'flowchart LR', '  A["Start"] --> B["Process"] --> C["Done"]', '```'],
  ],
  ['Rule', 'minus', ['---']],
];

export interface MarkdownPreviewProps {
  readonly source: string;
  readonly size?: number;
  readonly readOnly?: boolean;
  readonly activeSourceLine?: number;
  readonly scrollSync?: ScrollSyncController;
  /** Called whenever a block is edited in place (receives updated full Markdown string). */
  readonly onChange?: (nextSource: string, typing: boolean) => void;
  /** Optional lower-level surgical callbacks used by EditorWriter-backed hosts. */
  readonly onPatchLines?: (
    startLine: number,
    endLine: number,
    lines: readonly string[],
    typing: boolean,
  ) => void;
  readonly onToggleTask?: (line: number) => void;
  readonly onInsertAfter?: (afterLine: number, lines: readonly string[]) => number | void;
  readonly onDeleteLines?: (startLine: number, endLine: number) => void;
  readonly onCopy?: (text: string) => void;
  readonly onLink?: (url: string) => void;
  readonly onSelectSourceLine?: (line: number) => void;
}

/**
 * Reusable Notes-styled live editable Markdown Preview supporting GitHub Alerts, interactive
 * circular checklists, aligned GFM tables, theme-backed CodeHighlight, ASCII/Mermaid diagrams,
 * footnotes, wikilinks, emoji shortcodes, and WASM + DOM bidirectional scroll sync.
 */
export function MarkdownPreview({
  source,
  size = 14,
  readOnly = false,
  activeSourceLine,
  scrollSync,
  onChange,
  onPatchLines,
  onToggleTask,
  onInsertAfter,
  onDeleteLines,
  onCopy,
  onLink,
  onSelectSourceLine,
}: MarkdownPreviewProps): React.ReactElement {
  const t = useSay();
  const blocks = React.useMemo(() => parseMarkdownDocument(source), [source]);
  const listNumbers = React.useMemo(() => markdownListNumbers(blocks), [blocks]);
  const [editingLine, setEditingLine] = React.useState<number | null>(null);
  const canEdit = !readOnly && (onChange !== undefined || onPatchLines !== undefined);

  const patchBlock = React.useCallback(
    (block: MarkdownBlock, nextLines: readonly string[], typing: boolean) => {
      if (!canEdit) return;
      if (onPatchLines) {
        onPatchLines(block.startLine, block.endLine, nextLines, typing);
      } else {
        onChange?.(patchSourceLines(source, block.startLine, block.endLine, nextLines), typing);
      }
    },
    [canEdit, onPatchLines, onChange, source],
  );

  const insertAfter = React.useCallback(
    (afterLine: number, lines: readonly string[]) => {
      if (!canEdit) return;
      let insertedAt = afterLine + 1;
      if (onInsertAfter) {
        const res = onInsertAfter(afterLine, lines);
        if (typeof res === 'number') insertedAt = res;
      } else if (onChange) {
        const res = insertSourceBlockAfter(source, afterLine, lines);
        insertedAt = res.insertedStartLine;
        onChange(res.source, false);
      }
      setEditingLine(insertedAt);
      onSelectSourceLine?.(insertedAt);
    },
    [canEdit, onInsertAfter, onChange, source, onSelectSourceLine],
  );

  const deleteBlock = React.useCallback(
    (block: MarkdownBlock, idx: number) => {
      if (!canEdit) return;
      const prev = blocks[idx - 1];
      if (onDeleteLines) {
        onDeleteLines(block.startLine, block.endLine);
      } else if (onChange) {
        onChange(deleteSourceLines(source, block.startLine, block.endLine), false);
      }
      setEditingLine(prev ? prev.startLine : null);
    },
    [canEdit, blocks, onDeleteLines, onChange, source],
  );

  const toggleCheck = React.useCallback(
    (line: number) => {
      if (!canEdit) return;
      if (onToggleTask) onToggleTask(line);
      else onChange?.(toggleSourceTaskLine(source, line), false);
    },
    [canEdit, onToggleTask, onChange, source],
  );

  const activate = React.useCallback(
    (block: MarkdownBlock) => {
      if (canEdit) setEditingLine(block.startLine);
      onSelectSourceLine?.(block.startLine);
    },
    [canEdit, onSelectSourceLine],
  );

  const jumpToFootnote = React.useCallback(
    (label: string) => {
      const target = blocks.find((b) => b.type === 'footnote' && b.label === label);
      if (!target) return;
      onSelectSourceLine?.(target.startLine);
      scrollSync?.scrollPaneToLine(target.startLine, 'preview');
    },
    [blocks, onSelectSourceLine, scrollSync],
  );

  const scrollRefCallback = React.useCallback(
    (node: unknown) => scrollSync?.setPreviewViewport(node),
    [scrollSync],
  );
  const contentRefCallback = React.useCallback(
    (node: unknown) => scrollSync?.setPreviewContent(node),
    [scrollSync],
  );

  React.useEffect(() => {
    scrollSync?.measure();
  }, [blocks, scrollSync]);

  const lastLine = blocks.at(-1)?.endLine ?? 0;

  return (
    <ScrollView
      ariaLabel={t('Markdown Preview')}
      scrollRef={scrollRefCallback}
      onScroll={() => scrollSync?.onPreviewScroll()}
      style={{
        layout: { flexGrow: 1, minHeight: px(0), width: pct(100) },
        material: new SolidMaterial(colorToken('surface')),
      }}
    >
      <Box
        boxRef={contentRefCallback}
        onLayout={(dims) => scrollSync?.setPreviewContentHeight(dims.height)}
        style={{
          layout: {
            display: 'flex',
            direction: 'column',
            alignItems: 'center',
            width: pct(100),
            minHeight: pct(100),
          },
        }}
      >
        <Box
          dataKind="editor-markdown-preview"
          style={{
            layout: {
              display: 'flex',
              direction: 'column',
              gap: px(3),
              padding: insets(20, 28, 72, 28),
              width: pct(100),
              maxWidth: px(760),
            },
          }}
        >
          {blocks.length === 0 && canEdit && (
            <Pressable
              ariaLabel={t('Start writing Markdown')}
              onActivate={() => insertAfter(0, [''])}
              style={{
                layout: { display: 'flex', padding: insets(16, 12), width: pct(100) },
                corners: corners(8, 'superellipse', 1.4),
                material: new SolidMaterial(colorToken('surfaceSecondary', 0.35)),
              }}
            >
              <Text size={size} tone="muted">
                {t('Click anywhere to start writing Markdown…')}
              </Text>
            </Pressable>
          )}

          {blocks.map((block, index) => {
            const isEditing = editingLine === block.startLine;
            const isHighlighted =
              activeSourceLine !== undefined &&
              activeSourceLine >= block.startLine &&
              activeSourceLine <= block.endLine;

            const stepBlock = (by: -1 | 1): void => {
              const target = blocks[index + by];
              if (target) {
                setEditingLine(target.startLine);
                onSelectSourceLine?.(target.startLine);
              }
            };

            return (
              <Box
                key={block.id}
                boxRef={(node: unknown) =>
                  scrollSync?.registerPreviewBlock(block.id, block.startLine, block.endLine, node)
                }
                onLayout={(dims) =>
                  scrollSync?.reportBlockLayout(
                    block.id,
                    block.startLine,
                    block.endLine,
                    dims.height,
                  )
                }
                dataAttrs={{ 'data-source-line': String(block.startLine) }}
                style={{ layout: { width: pct(100) } }}
              >
                {block.type === 'code' ? (
                  <EditableCodeBlock
                    block={block}
                    size={size}
                    editing={isEditing}
                    readOnly={!canEdit}
                    onActivate={() => activate(block)}
                    onDeactivate={() => setEditingLine(null)}
                    onPatch={(lines, typing) => patchBlock(block, lines, typing)}
                    onCopy={(text) => onCopy?.(text)}
                    onDelete={() => deleteBlock(block, index)}
                  />
                ) : block.type === 'table' ? (
                  <EditableMarkdownTable
                    block={block}
                    size={size}
                    readOnly={!canEdit}
                    onActivate={() => onSelectSourceLine?.(block.startLine)}
                    onPatch={(lines, typing) => patchBlock(block, lines, typing)}
                    onDelete={() => deleteBlock(block, index)}
                  />
                ) : block.type === 'image' ? (
                  <EditableImageBlock
                    block={block}
                    editing={isEditing}
                    readOnly={!canEdit}
                    onActivate={() => activate(block)}
                    onDeactivate={() => setEditingLine(null)}
                    onPatch={(lines, typing) => patchBlock(block, lines, typing)}
                    onDelete={() => deleteBlock(block, index)}
                  />
                ) : block.type === 'rule' ? (
                  <EditableRuleBlock
                    block={block}
                    editing={isEditing}
                    readOnly={!canEdit}
                    onActivate={() => activate(block)}
                    onInsertAfter={() => insertAfter(block.endLine, [''])}
                    onDelete={() => deleteBlock(block, index)}
                  />
                ) : (
                  <EditableTextBlock
                    block={block}
                    listNumber={listNumbers.get(block.id) ?? 1}
                    size={size}
                    editing={isEditing}
                    highlighted={isHighlighted}
                    readOnly={!canEdit}
                    onActivate={() => activate(block)}
                    onDeactivate={() => setEditingLine(null)}
                    onPatch={(lines, typing) => patchBlock(block, lines, typing)}
                    onToggleCheck={() => toggleCheck(block.startLine)}
                    onInsertAfter={(lines) => insertAfter(block.endLine, lines)}
                    onDelete={() => deleteBlock(block, index)}
                    onStepBlock={stepBlock}
                    onLink={(url) => onLink?.(url)}
                    onFootnote={jumpToFootnote}
                  />
                )}
              </Box>
            );
          })}

          {canEdit && (
            <Box
              dataKind="editor-preview-quick-add"
              style={{
                layout: {
                  display: 'flex',
                  direction: 'row',
                  alignItems: 'center',
                  gap: px(5),
                  wrap: 'wrap',
                  padding: insets(16, 4, 0, 4),
                  width: pct(100),
                },
              }}
            >
              {QUICK_INSERTS.map(([label, icon, lines]) => (
                <Pressable
                  key={label}
                  ariaLabel={t('Add {label}', { label: t(label) })}
                  onActivate={() => insertAfter(lastLine, lines)}
                  style={{
                    layout: {
                      display: 'flex',
                      direction: 'row',
                      alignItems: 'center',
                      gap: px(4),
                      height: px(24),
                      padding: insets(0, 8),
                    },
                    corners: corners(6, 'superellipse', 1.4),
                    material: new SolidMaterial(colorToken('textPrimary', 0.05)),
                    states: {
                      hover: { material: new SolidMaterial(colorToken('textPrimary', 0.11)) },
                    },
                  }}
                >
                  <KgxIcon name={icon} size={11} color={colorToken('textSecondary')} />
                  <Text size={11} weight={500} tone="secondary">
                    {t(label)}
                  </Text>
                </Pressable>
              ))}
            </Box>
          )}
        </Box>
      </Box>
    </ScrollView>
  );
}
