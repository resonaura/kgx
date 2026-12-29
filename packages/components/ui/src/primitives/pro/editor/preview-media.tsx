/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { colorToken, corners, insets, pct, px, SolidMaterial } from '@kgx/ir';
import { Box, Text } from '../../elements.js';
import { KgxIcon } from '../../icons/lucide.js';
import { Input } from '../../kit/input.js';
import { Image, TextArea } from '../../media.js';
import { DOC_ACCENT, DOC_CLEAR } from './look.js';
import { serializeImage, serializeTable } from './markdown-patch.js';
import { MicroButton } from './preview-inline.js';
import type { ColumnAlign, MdImageBlock, MdRuleBlock, MdTableBlock } from './types.js';
import { useSay } from '../../provider/language.js';

const canFocus = (value: unknown): value is { focus: () => void } =>
  typeof value === 'object' &&
  value !== null &&
  'focus' in value &&
  typeof value.focus === 'function';

/** Inline editable GFM table with Tab cell navigation, column alignment, and row/column controls. */
export function EditableMarkdownTable({
  block,
  size,
  readOnly,
  onPatch,
  onDelete,
  onActivate,
}: {
  readonly block: MdTableBlock;
  readonly size: number;
  readonly readOnly: boolean;
  readonly onPatch: (lines: readonly string[], typing: boolean) => void;
  readonly onDelete: () => void;
  readonly onActivate: () => void;
}): React.ReactElement {
  const t = useSay();
  const [cellPos, setCellPos] = React.useState<readonly [number, number] | null>(null);
  const refs = React.useRef<Map<string, unknown>>(new Map());
  const { rows, alignments } = block;
  const width = Math.max(1, rows[0]?.length ?? 1);

  const focusCell = (r: number, c: number): void => {
    setCellPos([r, c]);
    setTimeout(() => {
      const node = refs.current.get(`${r}:${c}`);
      if (canFocus(node)) node.focus();
    }, 0);
  };

  const commit = (
    nextRows: readonly (readonly string[])[],
    nextAligns = alignments,
    typing = false,
  ): void => {
    onPatch(serializeTable(nextRows, nextAligns), typing);
  };

  const setCell = (rIdx: number, cIdx: number, val: string): void => {
    commit(
      rows.map((row, r) => (r === rIdx ? row.map((c, idx) => (idx === cIdx ? val : c)) : row)),
      alignments,
      true,
    );
  };

  const addRow = (): void => {
    commit([...rows, Array.from({ length: width }, () => '')]);
    focusCell(rows.length, 0);
  };

  const removeRow = (): void => {
    if (rows.length <= 1) {
      onDelete();
      return;
    }
    const target = cellPos ? cellPos[0] : rows.length - 1;
    commit(rows.filter((_, idx) => idx !== target));
  };

  const addCol = (): void => {
    commit(
      rows.map((row, r) => [...row, r === 0 ? `Column ${width + 1}` : '']),
      [...alignments, 'left'],
    );
  };

  const removeCol = (): void => {
    if (width <= 1) {
      onDelete();
      return;
    }
    const target = cellPos ? cellPos[1] : width - 1;
    commit(
      rows.map((row) => row.filter((_, idx) => idx !== target)),
      alignments.filter((_, idx) => idx !== target),
    );
  };

  const cycleAlign = (col: number): void => {
    const order: readonly ColumnAlign[] = ['left', 'center', 'right'];
    const cur = alignments[col] ?? 'left';
    const next = order[(order.indexOf(cur) + 1) % order.length]!;
    commit(
      rows,
      alignments.map((a, idx) => (idx === col ? next : a)),
    );
  };

  return (
    <Box
      dataKind="editor-markdown-table"
      style={{
        layout: {
          display: 'flex',
          direction: 'column',
          gap: px(6),
          width: pct(100),
          margin: insets(8, 0),
        },
      }}
    >
      <Box
        style={{
          layout: { display: 'flex', direction: 'column', width: pct(100), overflow: 'hidden' },
          corners: corners(8, 'superellipse', 1.4),
          border: {
            width: cellPos ? 1.5 : 1,
            style: 'solid',
            color: cellPos ? DOC_ACCENT : colorToken('border'),
          },
          material: new SolidMaterial(colorToken('surface')),
        }}
      >
        {rows.map((row, rIdx) => (
          <Box
            key={rIdx}
            style={{
              layout: { display: 'flex', direction: 'row', width: pct(100) },
              ...(rIdx === 0
                ? { material: new SolidMaterial(colorToken('textPrimary', 0.04)) }
                : {}),
              ...(rIdx > 0
                ? {
                    border: {
                      width: 0,
                      style: 'solid',
                      color: DOC_CLEAR,
                      sides: { top: { width: 1, color: colorToken('borderSubtle') } },
                    },
                  }
                : {}),
            }}
          >
            {row.map((cell, cIdx) => {
              const colAlign = alignments[cIdx] ?? 'left';
              return (
                <Box
                  key={cIdx}
                  style={{
                    layout: {
                      width: pct(100 / row.length),
                      flexShrink: 1,
                      minWidth: px(56),
                      padding: insets(6, 9),
                    },
                    ...(cIdx > 0
                      ? {
                          border: {
                            width: 0,
                            style: 'solid',
                            color: DOC_CLEAR,
                            sides: { left: { width: 1, color: colorToken('borderSubtle') } },
                          },
                        }
                      : {}),
                  }}
                >
                  <TextArea
                    textAreaRef={(node: unknown) => {
                      const k = `${rIdx}:${cIdx}`;
                      if (node) refs.current.set(k, node);
                      else refs.current.delete(k);
                    }}
                    ariaLabel={t('Markdown table row {row} column {column}', {
                      row: rIdx + 1,
                      column: cIdx + 1,
                    })}
                    value={cell}
                    rows={1}
                    readOnly={readOnly}
                    onFocus={() => {
                      setCellPos([rIdx, cIdx]);
                      onActivate();
                    }}
                    onChange={(val) => setCell(rIdx, cIdx, val)}
                    onKeyDown={(event) => {
                      if (event.key === 'Tab') {
                        event.preventDefault();
                        event.stopPropagation();
                        const step = event.shiftKey ? -1 : 1;
                        const flat = rIdx * width + cIdx + step;
                        if (flat >= rows.length * width && !readOnly) addRow();
                        else if (flat >= 0 && flat < rows.length * width) {
                          focusCell(Math.floor(flat / width), flat % width);
                        }
                      } else if (event.key === 'Escape') {
                        event.preventDefault();
                        setCellPos(null);
                      }
                    }}
                    style={{
                      layout: { width: pct(100), padding: insets(0) },
                      material: new SolidMaterial(DOC_CLEAR),
                      border: { width: 0, style: 'none', color: DOC_CLEAR },
                      typography: {
                        size: Math.max(11, size - 1),
                        weight: rIdx === 0 ? 600 : 400,
                        align: colAlign,
                        color: colorToken('textPrimary'),
                      },
                    }}
                  />
                </Box>
              );
            })}
          </Box>
        ))}
      </Box>
      {cellPos !== null && !readOnly && (
        <Box
          motion={{
            initial: { opacity: 0, y: -4 },
            animate: { opacity: 1, y: 0 },
            durationMs: 140,
            ease: [0.22, 1, 0.36, 1],
          }}
          style={{
            layout: {
              display: 'flex',
              direction: 'row',
              alignItems: 'center',
              gap: px(4),
              wrap: 'wrap',
            },
          }}
        >
          <MicroButton
            label={t('Align: {alignments}', { alignments: alignments[cellPos[1]] ?? 'left' })}
            onClick={() => cycleAlign(cellPos[1])}
          />
          <MicroButton label={t('Row')} icon="plus" onClick={addRow} />
          <MicroButton label={t('Row')} icon="minus" onClick={removeRow} />
          <MicroButton label={t('Column')} icon="plus" onClick={addCol} />
          <MicroButton label={t('Column')} icon="minus" onClick={removeCol} />
          <MicroButton label={t('Delete table')} icon="trash" onClick={onDelete} />
          <MicroButton label={t('Done')} icon="check" onClick={() => setCellPos(null)} />
        </Box>
      )}
    </Box>
  );
}

/** Editable standalone Markdown image block with inline Alt/URL editor. */
export function EditableImageBlock({
  block,
  editing,
  readOnly,
  onActivate,
  onDeactivate,
  onPatch,
  onDelete,
}: {
  readonly block: MdImageBlock;
  readonly editing: boolean;
  readonly readOnly: boolean;
  readonly onActivate: () => void;
  readonly onDeactivate: () => void;
  readonly onPatch: (lines: readonly string[], typing: boolean) => void;
  readonly onDelete: () => void;
}): React.ReactElement {
  const t = useSay();
  const validSrc = /^(?:https?:|data:image\/|\/)/i.test(block.url);
  return (
    <Box
      dataKind="editor-markdown-image"
      onPointerDownEvent={!editing && !readOnly ? () => onActivate() : undefined}
      style={{
        layout: {
          display: 'flex',
          direction: 'column',
          gap: px(8),
          width: pct(100),
          padding: insets(10),
          margin: insets(6, 0),
        },
        corners: corners(8, 'superellipse', 1.4),
        material: new SolidMaterial(colorToken('surfaceSecondary', 0.45)),
        border: {
          width: editing ? 1.5 : 1,
          style: 'solid',
          color: editing ? DOC_ACCENT : colorToken('borderSubtle'),
        },
        cursor: editing || readOnly ? 'default' : 'pointer',
      }}
    >
      {validSrc ? (
        <Image
          src={block.url}
          alt={block.alt || 'Markdown image'}
          objectFit="contain"
          style={{
            layout: { width: pct(100), maxHeight: px(320) },
            corners: corners(6, 'superellipse', 1.4),
          }}
        />
      ) : (
        <Box
          style={{
            layout: {
              display: 'flex',
              direction: 'row',
              alignItems: 'center',
              gap: px(8),
              padding: insets(10, 12),
            },
          }}
        >
          <KgxIcon name="image" size={16} color={colorToken('textMuted')} />
          <Text size={12.5} tone="secondary">
            {block.alt || block.url || t('Image placeholder (click to set URL)')}
          </Text>
        </Box>
      )}
      {block.alt !== '' && validSrc && (
        <Text size={11.5} tone="muted" style={{ typography: { align: 'center' } }}>
          {block.alt}
        </Text>
      )}
      {editing && !readOnly && (
        <Box
          style={{ layout: { display: 'flex', direction: 'column', gap: px(6), width: pct(100) } }}
        >
          <Input
            fullWidth
            aria-label={t('Image alt text')}
            placeholder={t('Alt text…')}
            value={block.alt}
            onChange={(alt) => onPatch(serializeImage(alt, block.url, block.title), true)}
          />
          <Input
            fullWidth
            aria-label={t('Image URL')}
            placeholder="https://example.com/image.png"
            value={block.url}
            onChange={(url) => onPatch(serializeImage(block.alt, url, block.title), true)}
          />
          <Box style={{ layout: { display: 'flex', direction: 'row', gap: px(4) } }}>
            <MicroButton label={t('Delete image')} icon="trash" onClick={onDelete} />
            <MicroButton label={t('Done')} icon="check" onClick={onDeactivate} />
          </Box>
        </Box>
      )}
    </Box>
  );
}

/** Selectable horizontal rule block with quick delete or insert-below controls. */
export function EditableRuleBlock({
  editing,
  readOnly,
  onActivate,
  onInsertAfter,
  onDelete,
}: {
  readonly block: MdRuleBlock;
  readonly editing: boolean;
  readonly readOnly: boolean;
  readonly onActivate: () => void;
  readonly onInsertAfter: () => void;
  readonly onDelete: () => void;
}): React.ReactElement {
  const t = useSay();
  return (
    <Box
      dataKind="editor-markdown-rule"
      onPointerDownEvent={!readOnly ? () => onActivate() : undefined}
      style={{
        layout: {
          display: 'flex',
          direction: 'column',
          gap: px(6),
          width: pct(100),
          padding: insets(8, 4),
        },
        corners: corners(6, 'superellipse', 1.4),
        material: new SolidMaterial(editing ? colorToken('accent', 0.08) : DOC_CLEAR),
        cursor: readOnly ? 'default' : 'pointer',
      }}
    >
      <Box
        style={{
          layout: { width: pct(100), height: px(editing ? 2 : 1) },
          material: new SolidMaterial(editing ? DOC_ACCENT : colorToken('border')),
        }}
      />
      {editing && !readOnly && (
        <Box style={{ layout: { display: 'flex', direction: 'row', gap: px(4) } }}>
          <MicroButton label={t('Add paragraph')} icon="plus" onClick={onInsertAfter} />
          <MicroButton label={t('Remove rule')} icon="trash" onClick={onDelete} />
        </Box>
      )}
    </Box>
  );
}
