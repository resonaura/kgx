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
import { resolveWindowColors } from '../../../tokens/window.js';
import { useKgxUi } from '../../context.js';
import { Box, Pressable, Text } from '../../elements.js';
import { KgxIcon } from '../../icons/lucide.js';
import type { SemanticIconName } from '../../icons/types.js';
import {
  DOC_ACCENT,
  DOC_CLEAR,
  DOC_LINE_HEIGHT,
  docBaseTypography,
  docHighlightColor,
  docRunTypography,
} from './look.js';
import {
  serializeAlert,
  serializeBlockquote,
  serializeFootnote,
  serializeHeading,
  serializeListItem,
} from './markdown-patch.js';
import {
  ALERT_KINDS,
  type AlertKind,
  type DocBlockKind,
  type DocRun,
  type MdAlertBlock,
  type MdBlockquoteBlock,
  type MdFootnoteBlock,
  type MdHeadingBlock,
  type MdListItemBlock,
  type MdParagraphBlock,
} from './types.js';
import { docWordsOfRuns, type DocPiece } from './words.js';
import { useSay } from '../../provider/language.js';

export type EditableTextualBlock =
  | MdHeadingBlock
  | MdParagraphBlock
  | MdListItemBlock
  | MdBlockquoteBlock
  | MdAlertBlock
  | MdFootnoteBlock;

export const ALERT_META: Readonly<
  Record<
    AlertKind,
    { readonly label: string; readonly icon: SemanticIconName; readonly color: ColorValue }
  >
> = {
  note: { label: 'Note', icon: 'info', color: colorToken('hueBlue') },
  tip: { label: 'Tip', icon: 'sparkles', color: colorToken('hueGreen') },
  important: { label: 'Important', icon: 'shield-alert', color: colorToken('hueViolet') },
  warning: { label: 'Warning', icon: 'warning', color: colorToken('hueAmber') },
  caution: { label: 'Caution', icon: 'flame', color: colorToken('hueRed') },
};

export const headingKindOf = (level: number): DocBlockKind =>
  level === 1 ? 'title' : level === 2 ? 'heading' : level === 3 ? 'subheading' : 'h3';

/** Renders styled inline document pieces with Notes-grade typography and theme-backed highlights. */
export function DocumentPieces({
  pieces,
  base,
  dark,
  link,
  hidden,
}: {
  readonly pieces: readonly DocPiece[];
  readonly base: TypographyStyle;
  readonly dark: boolean;
  readonly link: ColorValue;
  readonly hidden?: boolean;
}): React.ReactElement {
  return (
    <>
      {pieces.map((piece, index) => (
        <Text
          key={index}
          ariaHidden={hidden}
          style={{
            typography: docRunTypography(base, piece.marks, link, hidden),
            layout: {
              flexShrink: 0,
              ...(hidden ? {} : { position: 'relative' }),
              ...(piece.marks.code && !hidden ? { padding: insets(0, 4) } : {}),
            },
            ...(piece.marks.highlight && !hidden
              ? {
                  material: new SolidMaterial(
                    docHighlightColor(piece.marks.highlight, dark ? 0.36 : 0.28),
                  ),
                  corners: corners(3, 'round'),
                }
              : piece.marks.code && !hidden
                ? {
                    material: new SolidMaterial(colorToken('textPrimary', dark ? 0.1 : 0.06)),
                    corners: corners(4, 'round'),
                  }
                : {}),
          }}
        >
          {piece.display ?? piece.text}
        </Text>
      ))}
    </>
  );
}

export function MicroButton({
  label,
  active,
  icon,
  onClick,
  children,
}: {
  readonly label: string;
  readonly active?: boolean;
  readonly icon?: SemanticIconName;
  readonly onClick: () => void;
  readonly children?: React.ReactNode;
}): React.ReactElement {
  return (
    <Pressable
      ariaLabel={label}
      title={label}
      stopPropagation
      onActivate={onClick}
      style={{
        layout: {
          display: 'flex',
          direction: 'row',
          alignItems: 'center',
          gap: px(3),
          height: px(22),
          padding: insets(0, 6),
        },
        corners: corners(5, 'superellipse', 1.4),
        material: new SolidMaterial(active ? DOC_ACCENT : colorToken('textPrimary', 0.06)),
        states: {
          hover: {
            material: new SolidMaterial(active ? DOC_ACCENT : colorToken('textPrimary', 0.13)),
          },
        },
      }}
    >
      {icon && (
        <KgxIcon
          name={icon}
          size={11}
          strokeWidth={2}
          color={active ? colorToken('accentForeground') : colorToken('textSecondary')}
        />
      )}
      {children ?? (
        <Text
          size={11}
          weight={active ? 600 : 500}
          style={{
            typography: { color: colorToken(active ? 'accentForeground' : 'textSecondary') },
          }}
        >
          {label}
        </Text>
      )}
    </Pressable>
  );
}

/** Renders rich inline Markdown runs with Notes-grade spacing, links, wikilinks, and footnotes. */
export function InlineRuns({
  runs,
  kind,
  size,
  onLink,
  onFootnote,
}: {
  readonly runs: readonly DocRun[];
  readonly kind: DocBlockKind;
  readonly size: number;
  readonly onLink?: (url: string) => void;
  readonly onFootnote?: (label: string) => void;
}): React.ReactElement {
  const t = useSay();
  const { theme } = useKgxUi();
  const words = React.useMemo(() => docWordsOfRuns(runs), [runs]);
  const base = docBaseTypography(kind, 'sans', size, DOC_LINE_HEIGHT);
  const look = { base, dark: theme.mode === 'dark', link: resolveWindowColors(theme).link };

  if (words.length === 0) {
    return (
      <Text size={base.size ?? size} tone="muted">
        {' '}
      </Text>
    );
  }

  return (
    <Box
      style={{
        layout: {
          display: 'flex',
          direction: 'row',
          wrap: 'wrap',
          alignItems: 'center',
          flexGrow: 1,
          flexShrink: 1,
          minWidth: px(0),
          minHeight: px((base.size ?? size) * DOC_LINE_HEIGHT),
        },
      }}
    >
      {words.map(({ from, pieces }) => {
        const url = pieces.find(({ marks }) => marks.link !== undefined)?.marks.link;
        const word = <DocumentPieces pieces={pieces} {...look} />;
        const layout = { display: 'flex', direction: 'row', flexShrink: 0 } as const;
        if (url === undefined) {
          return (
            <Box key={from} style={{ layout }}>
              {word}
            </Box>
          );
        }
        const isFootnote = url.startsWith('#fn-');
        return (
          <Pressable
            key={from}
            role="link"
            ariaLabel={pieces.map(({ text }) => text).join('')}
            title={isFootnote ? t('Jump to footnote {url}', { url: url.slice(4) }) : url}
            stopPropagation
            onActivate={() => {
              if (isFootnote) onFootnote?.(url.slice(4));
              else onLink?.(url);
            }}
            style={{
              layout: { ...layout, padding: insets(0) },
              material: new SolidMaterial(DOC_CLEAR),
              cursor: 'pointer',
            }}
          >
            {word}
          </Pressable>
        );
      })}
    </Box>
  );
}

/** Smoothly animated compact inline toolbar shown on the currently edited Markdown block. */
export function BlockMicroToolbar({
  block,
  value,
  listNumber,
  onPatch,
  onInsertAfter,
  onDelete,
  onDeactivate,
}: {
  readonly block: EditableTextualBlock;
  readonly value: string;
  readonly listNumber: number;
  readonly onPatch: (lines: readonly string[], typing: boolean) => void;
  readonly onInsertAfter: (lines: readonly string[]) => void;
  readonly onDelete: () => void;
  readonly onDeactivate: () => void;
}): React.ReactElement {
  const t = useSay();
  return (
    <Box
      dataKind="editor-preview-block-bar"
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
          padding: insets(4, 0, 2, 0),
        },
      }}
    >
      {(block.type === 'heading' || block.type === 'paragraph') && (
        <>
          {([1, 2, 3] as const).map((lvl) => (
            <MicroButton
              key={lvl}
              label={`H${lvl}`}
              active={block.type === 'heading' && block.level === lvl}
              onClick={() => onPatch(serializeHeading(lvl, value), false)}
            />
          ))}
          <MicroButton
            label={t('Text')}
            active={block.type === 'paragraph'}
            onClick={() => onPatch([value], false)}
          />
        </>
      )}
      {block.type === 'list-item' && (
        <>
          <MicroButton
            label={t('Bullet')}
            active={block.listKind === 'bullet' || block.listKind === 'dash'}
            onClick={() =>
              onPatch(serializeListItem('dash', block.indent, '-', false, value), false)
            }
          />
          <MicroButton
            label={t('Number')}
            active={block.listKind === 'number'}
            onClick={() =>
              onPatch(
                serializeListItem('number', block.indent, `${listNumber}.`, false, value),
                false,
              )
            }
          />
          <MicroButton
            label={t('Task')}
            active={block.listKind === 'check'}
            onClick={() =>
              onPatch(serializeListItem('check', block.indent, '-', block.checked, value), false)
            }
          />
        </>
      )}
      {block.type === 'alert' &&
        ALERT_KINDS.map((kindId) => (
          <MicroButton
            key={kindId}
            label={t(ALERT_META[kindId].label)}
            active={block.kind === kindId}
            onClick={() => onPatch(serializeAlert(kindId, value.split('\n')), false)}
          />
        ))}
      <MicroButton label={t('Add below')} icon="plus" onClick={() => onInsertAfter([''])} />
      <MicroButton label={t('Delete block')} icon="trash" onClick={onDelete} />
      <MicroButton label={t('Done')} icon="check" onClick={onDeactivate} />
    </Box>
  );
}

export interface SelectionField {
  focus(): void;
  selectionStart?: number | null;
  selectionEnd?: number | null;
  setSelectionRange?: (start: number, end: number) => void;
}

export const isSelectionField = (value: unknown): value is SelectionField =>
  typeof value === 'object' &&
  value !== null &&
  'focus' in value &&
  typeof value.focus === 'function';

export function editableTextOf(block: EditableTextualBlock): string {
  switch (block.type) {
    case 'heading':
    case 'paragraph':
    case 'list-item':
    case 'footnote':
      return block.text;
    case 'blockquote':
    case 'alert':
      return block.lines.join('\n');
  }
}

export function serializeTextual(block: EditableTextualBlock, value: string): readonly string[] {
  switch (block.type) {
    case 'heading':
      return serializeHeading(block.level, value);
    case 'paragraph':
      return value === '' ? [''] : value.replaceAll('\r\n', '\n').split('\n');
    case 'list-item':
      return serializeListItem(block.listKind, block.indent, block.marker, block.checked, value);
    case 'blockquote':
      return serializeBlockquote(value.replaceAll('\r\n', '\n').split('\n'));
    case 'alert':
      return serializeAlert(block.kind, value.replaceAll('\r\n', '\n').split('\n'));
    case 'footnote':
      return serializeFootnote(block.label, value);
  }
}
