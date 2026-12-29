/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { colorToken, corners, insets, pct, px, SolidMaterial } from '@kgx/ir';
import type { HostKeyEvent } from '@kgx/host';
import { Box, Pressable, Text } from '../../elements.js';
import { KgxIcon } from '../../icons/lucide.js';
import { TextArea } from '../../media.js';
import { DOC_ACCENT, DOC_CLEAR, DOC_LINE_HEIGHT, docBaseTypography } from './look.js';
import { serializeListItem, toggleInlineWrap } from './markdown-patch.js';
import {
  ALERT_META,
  BlockMicroToolbar,
  editableTextOf,
  headingKindOf,
  InlineRuns,
  isSelectionField,
  serializeTextual,
  type EditableTextualBlock,
} from './preview-inline.js';
import type { DocBlockKind } from './types.js';
import { useSay } from '../../provider/language.js';

export type { EditableTextualBlock };

const STEP = 24;

export interface EditableTextBlockProps {
  readonly block: EditableTextualBlock;
  readonly listNumber: number;
  readonly size: number;
  readonly editing: boolean;
  readonly highlighted: boolean;
  readonly readOnly: boolean;
  readonly onActivate: () => void;
  readonly onDeactivate: () => void;
  readonly onPatch: (lines: readonly string[], typing: boolean) => void;
  readonly onToggleCheck: () => void;
  readonly onInsertAfter: (lines: readonly string[]) => void;
  readonly onDelete: () => void;
  readonly onStepBlock: (by: -1 | 1) => void;
  readonly onLink: (url: string) => void;
  readonly onFootnote: (label: string) => void;
}

/**
 * Notes-styled in-place Markdown block editor for headings, paragraphs, circular checklists,
 * lists, quotes, GitHub alerts, and footnotes.
 */
export function EditableTextBlock({
  block,
  listNumber,
  size,
  editing,
  highlighted,
  readOnly,
  onActivate,
  onDeactivate,
  onPatch,
  onToggleCheck,
  onInsertAfter,
  onDelete,
  onStepBlock,
  onLink,
  onFootnote,
}: EditableTextBlockProps): React.ReactElement {
  const t = useSay();
  const inputRef = React.useRef<unknown>(null);
  const value = editableTextOf(block);

  React.useEffect(() => {
    if (!editing) return;
    const timer = setTimeout(() => {
      if (isSelectionField(inputRef.current)) inputRef.current.focus();
    }, 0);
    return () => clearTimeout(timer);
  }, [editing]);

  const kind: DocBlockKind = block.type === 'heading' ? headingKindOf(block.level) : 'body';
  const typo = docBaseTypography(kind, 'sans', size, DOC_LINE_HEIGHT);
  const rows = Math.max(1, value.split('\n').length);

  const applyWrap = (before: string, after: string = before): void => {
    const field = isSelectionField(inputRef.current) ? inputRef.current : null;
    const start = field?.selectionStart ?? value.length;
    const end = field?.selectionEnd ?? value.length;
    const next = toggleInlineWrap(value, start, end, before, after);
    onPatch(serializeTextual(block, next.text), false);
    setTimeout(() => {
      field?.focus();
      field?.setSelectionRange?.(next.start, next.end);
    }, 0);
  };

  const handleKeyDown = (event: HostKeyEvent): void => {
    const mod = event.metaKey || event.ctrlKey;
    if (mod && !event.altKey) {
      const k = event.key.toLowerCase();
      if (k === 'b' || k === 'i' || k === 'e' || k === 'k' || (k === 'x' && event.shiftKey)) {
        event.preventDefault();
        event.stopPropagation();
        if (k === 'b') applyWrap('**');
        else if (k === 'i') applyWrap('*');
        else if (k === 'x') applyWrap('~~');
        else if (k === 'e') applyWrap(event.shiftKey ? '==' : '`');
        else applyWrap('[', '](https://)');
        return;
      }
    }
    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      onDeactivate();
      return;
    }
    if (event.key === 'Tab' && block.type === 'list-item') {
      event.preventDefault();
      event.stopPropagation();
      const nextIndent = Math.max(0, Math.min(6, block.indent + (event.shiftKey ? -1 : 1)));
      onPatch(
        serializeListItem(block.listKind, nextIndent, block.marker, block.checked, value),
        false,
      );
      return;
    }
    if (event.key === 'Enter' && !event.shiftKey && !mod) {
      if (block.type === 'blockquote' || block.type === 'alert') {
        if (!value.endsWith('\n')) return;
        event.preventDefault();
        event.stopPropagation();
        onPatch(serializeTextual(block, value.slice(0, -1)), false);
        onInsertAfter(['']);
        return;
      }
      event.preventDefault();
      event.stopPropagation();
      if (block.type === 'list-item') {
        if (value.trim() === '') {
          onPatch([''], false);
          return;
        }
        const nextMarker = block.listKind === 'number' ? `${listNumber + 1}.` : block.marker;
        onInsertAfter(serializeListItem(block.listKind, block.indent, nextMarker, false, ''));
        return;
      }
      onInsertAfter(['']);
      return;
    }
    if (event.key === 'Backspace' && value === '') {
      event.preventDefault();
      event.stopPropagation();
      if (block.type === 'heading' || block.type === 'list-item' || block.type === 'blockquote') {
        onPatch([''], false);
      } else {
        onDelete();
      }
      return;
    }
    if (event.key === 'ArrowUp' || event.key === 'ArrowDown') {
      const field = isSelectionField(inputRef.current) ? inputRef.current : null;
      if (event.key === 'ArrowUp' && (field?.selectionStart ?? 0) === 0) {
        event.preventDefault();
        onStepBlock(-1);
      } else if (
        event.key === 'ArrowDown' &&
        (field?.selectionEnd ?? value.length) === value.length
      ) {
        event.preventDefault();
        onStepBlock(1);
      }
    }
  };

  const editorControl = (
    <TextArea
      textAreaRef={inputRef}
      ariaLabel={t('Edit {type}', { type: block.type })}
      value={value}
      rows={rows}
      readOnly={readOnly}
      placeholder={block.type === 'heading' ? t('Heading…') : t('Write Markdown…')}
      onChange={(next) => onPatch(serializeTextual(block, next), true)}
      onKeyDown={handleKeyDown}
      style={{
        layout: { width: pct(100), padding: insets(0), flexGrow: 1, minWidth: px(0) },
        material: new SolidMaterial(DOC_CLEAR),
        border: { width: 0, style: 'none', color: DOC_CLEAR },
        typography: { ...typo, color: colorToken('textPrimary') },
      }}
    />
  );

  const toolbar = editing && !readOnly && (
    <BlockMicroToolbar
      block={block}
      value={value}
      listNumber={listNumber}
      onPatch={onPatch}
      onInsertAfter={onInsertAfter}
      onDelete={onDelete}
      onDeactivate={onDeactivate}
    />
  );

  if (block.type === 'alert') {
    const meta = ALERT_META[block.kind];
    return (
      <Box
        dataKind="editor-markdown-alert"
        dataAttrs={{ 'data-alert-kind': block.kind }}
        onPointerDownEvent={!editing && !readOnly ? () => onActivate() : undefined}
        style={{
          layout: {
            display: 'flex',
            direction: 'column',
            gap: px(4),
            width: pct(100),
            padding: insets(10, 14),
            margin: insets(4, 0),
          },
          corners: corners(8, 'superellipse', 1.4),
          material: new SolidMaterial(colorToken('surfaceSecondary', 0.55)),
          border: {
            width: 0,
            style: 'solid',
            color: DOC_CLEAR,
            sides: { left: { width: 3, color: meta.color } },
          },
          cursor: editing || readOnly ? 'default' : 'text',
        }}
      >
        <Box
          style={{
            layout: { display: 'flex', direction: 'row', alignItems: 'center', gap: px(6) },
          }}
        >
          <KgxIcon name={meta.icon} size={14} strokeWidth={2.2} color={meta.color} />
          <Text size={12.5} weight={700} style={{ typography: { color: meta.color } }}>
            {t(meta.label)}
          </Text>
        </Box>
        {editing ? (
          editorControl
        ) : (
          <InlineRuns
            runs={block.runs}
            kind="body"
            size={size}
            onLink={onLink}
            onFootnote={onFootnote}
          />
        )}
        {toolbar}
      </Box>
    );
  }

  if (block.type === 'footnote') {
    return (
      <Box
        dataKind="editor-markdown-footnote"
        dataAttrs={{ 'data-footnote': block.label }}
        onPointerDownEvent={!editing && !readOnly ? () => onActivate() : undefined}
        style={{
          layout: {
            display: 'flex',
            direction: 'column',
            gap: px(4),
            width: pct(100),
            padding: insets(5, 8),
            margin: insets(2, 0),
          },
          corners: corners(6, 'superellipse', 1.4),
          material: new SolidMaterial(
            editing || highlighted
              ? colorToken('accent', 0.08)
              : colorToken('surfaceSecondary', 0.35),
          ),
          cursor: editing || readOnly ? 'default' : 'text',
        }}
      >
        <Box
          style={{
            layout: {
              display: 'flex',
              direction: 'row',
              alignItems: 'start',
              gap: px(8),
              width: pct(100),
            },
          }}
        >
          <Text
            mono
            size={11.5}
            weight={600}
            style={{
              typography: { color: DOC_ACCENT },
              layout: { flexShrink: 0, padding: insets(2, 0, 0, 0) },
            }}
          >
            {`[${block.label}]`}
          </Text>
          {editing ? (
            editorControl
          ) : (
            <InlineRuns
              runs={block.runs}
              kind="body"
              size={Math.max(11, size - 1)}
              onLink={onLink}
              onFootnote={onFootnote}
            />
          )}
        </Box>
        {toolbar}
      </Box>
    );
  }

  const marker =
    block.type === 'list-item'
      ? block.listKind === 'bullet'
        ? '•'
        : block.listKind === 'dash'
          ? '–'
          : block.listKind === 'number'
            ? `${listNumber}.`
            : ''
      : '';
  const indentPx = block.type === 'list-item' ? block.indent * STEP : 0;
  // Exact Notes vertical rhythm: generous heading lead, tight clean prose flow.
  const topGap =
    block.type === 'heading' ? (block.level === 1 ? 6 : block.level === 2 ? 10 : 8) : 2;
  const bottomGap = block.type === 'heading' && block.level === 1 ? 4 : 2;
  const checkRound = Math.round(size * 1.14);

  return (
    <Box
      dataKind={`editor-preview-${block.type}`}
      onPointerDownEvent={!editing && !readOnly ? () => onActivate() : undefined}
      style={{
        layout: {
          display: 'flex',
          direction: 'column',
          width: pct(100),
          padding: insets(topGap, 6, bottomGap, 6 + indentPx),
        },
        corners: corners(6, 'superellipse', 1.4),
        material: new SolidMaterial(
          editing
            ? colorToken('accent', 0.07)
            : highlighted
              ? colorToken('textPrimary', 0.03)
              : DOC_CLEAR,
        ),
        border: {
          width: 0,
          style: 'solid',
          color: DOC_CLEAR,
          sides: {
            left: {
              width: highlighted && !editing ? 2 : 0,
              color: highlighted && !editing ? colorToken('accent', 0.5) : DOC_CLEAR,
            },
          },
        },
        states:
          !editing && !readOnly
            ? { hover: { material: new SolidMaterial(colorToken('textPrimary', 0.03)) } }
            : undefined,
        cursor: editing || readOnly ? 'default' : 'text',
      }}
    >
      <Box
        style={{
          layout: { display: 'flex', direction: 'row', alignItems: 'start', width: pct(100) },
        }}
      >
        {block.type === 'blockquote' && (
          <Box
            ariaHidden
            style={{
              layout: {
                width: px(3),
                flexShrink: 0,
                alignSelf: 'stretch',
                margin: insets(2, 12, 2, 2),
              },
              corners: corners(1.5, 'round'),
              material: new SolidMaterial(colorToken('textMuted', 0.6)),
            }}
          />
        )}
        {block.type === 'list-item' && (
          <Box
            style={{
              layout: {
                display: 'flex',
                direction: 'row',
                alignItems: 'center',
                justifyContent: 'center',
                width: px(STEP),
                height: px((typo.size ?? size) * DOC_LINE_HEIGHT),
                flexShrink: 0,
                padding: insets(0, 6, 0, 0),
              },
            }}
          >
            {block.listKind === 'check' ? (
              <Pressable
                role="checkbox"
                ariaLabel={block.text || t('Task item')}
                ariaChecked={block.checked}
                disabled={readOnly}
                stopPropagation
                onActivate={onToggleCheck}
                style={{
                  layout: {
                    width: px(checkRound),
                    height: px(checkRound),
                    padding: insets(0),
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    flexShrink: 0,
                  },
                  // Notes signature circular accent checklist marker
                  corners: corners(checkRound / 2, 'round'),
                  material: new SolidMaterial(block.checked ? DOC_ACCENT : DOC_CLEAR),
                  border: {
                    width: 1.5,
                    style: 'solid',
                    color: block.checked ? DOC_ACCENT : colorToken('textMuted'),
                  },
                  cursor: readOnly ? 'default' : 'pointer',
                }}
              >
                {block.checked && (
                  <KgxIcon
                    name="check"
                    size={size * 0.78}
                    strokeWidth={3}
                    color={colorToken('accentForeground')}
                  />
                )}
              </Pressable>
            ) : (
              <Text
                ariaHidden
                size={size}
                tone="primary"
                style={{ typography: { tabularNums: true } }}
              >
                {marker}
              </Text>
            )}
          </Box>
        )}
        {editing ? (
          editorControl
        ) : (
          <InlineRuns
            runs={block.runs}
            kind={kind}
            size={size}
            onLink={onLink}
            onFootnote={onFootnote}
          />
        )}
      </Box>
      {toolbar}
    </Box>
  );
}
