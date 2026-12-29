/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { colorToken, corners, insets, pct, px, SolidMaterial } from '@kgx/ir';
import { Box, KgxIcon, KgxPopover, Pressable, Text } from '@kgx/ui';
import { baseOf, CLEAR, ACCENT, highlightColor } from '../editor/look.js';
import type { NotesSession } from '../session.js';
import { withMark } from '../text/runs.js';
import { chosenKind, chosenMarks, restyle, setKind, toggle, toggleQuote } from '../text/style.js';
import { textBlocksIn } from '../text/choice.js';
import { HIGHLIGHTS, TOGGLES, type Draft, type Kind } from '../text/types.js';
import type { Writer } from '../text/writer.js';
import { Tool } from './parts.js';
import { useTranslation, useLocalize } from '../../../locale/i18n.js';

const LETTERS = {
  bold: ['B', 'Bold', 'Meta+B'],
  italic: ['I', 'Italic', 'Meta+I'],
  underline: ['U', 'Underline', 'Meta+U'],
  strike: ['S', 'Strikethrough', 'Meta+Shift+X'],
} as const;

const KINDS: readonly (readonly [Kind, string])[] = [
  ['title', 'Title'],
  ['heading', 'Heading'],
  ['subheading', 'Subheading'],
  ['body', 'Body'],
  ['mono', 'Monostyled'],
  ['bullet', '•  Bulleted List'],
  ['dash', '–  Dashed List'],
  ['number', '1.  Numbered List'],
];

function Choices({
  writer,
  onAct,
}: {
  readonly writer: Writer;
  readonly onAct: (change: (draft: Draft) => Draft) => void;
}) {
  const localize = useLocalize();
  const t = useTranslation();
  const { draft } = React.useSyncExternalStore(writer.subscribe, writer.state, writer.state);
  const marks = chosenMarks(draft);
  const kind = chosenKind(draft);
  const lines = textBlocksIn(draft);
  const quote = lines.length > 0 && lines.every((line) => line.quote);
  const row = (label: string, on: boolean, change: (now: Draft) => Draft, of: Kind) => (
    <Pressable
      key={label}
      role="menuitemradio"
      ariaChecked={on}
      ariaLabel={label.replace(/^\S{1,2} {2}/, '')}
      onActivate={() => onAct(change)}
      style={{
        layout: {
          display: 'flex',
          direction: 'row',
          alignItems: 'center',
          gap: px(6),
          width: pct(100),
          padding: insets(4, 10),
        },
        corners: corners(8, 'superellipse', 1.4),
        material: new SolidMaterial(CLEAR),
        states: { hover: { material: new SolidMaterial(colorToken('selectionHighlight')) } },
      }}
    >
      <Box style={{ layout: { width: px(14), flexShrink: 0 } }}>
        {on && <KgxIcon name="check" size={13} strokeWidth={2.6} color={ACCENT} />}
      </Box>
      <Text style={{ typography: { ...baseOf(of, 13), color: colorToken('textPrimary') } }}>
        {localize(label)}
      </Text>
    </Pressable>
  );
  return (
    <Box
      role="menu"
      ariaLabel={t('Format')}
      style={{ layout: { width: px(214), padding: insets(8), gap: px(2) } }}
    >
      <Box
        role="group"
        ariaLabel={t('Letters')}
        style={{
          layout: { display: 'flex', direction: 'row', gap: px(3), padding: insets(0, 0, 4, 0) },
        }}
      >
        {TOGGLES.map((key) => {
          const [sign, label, keys] = LETTERS[key];
          const on = marks[key] === true;
          return (
            <Pressable
              key={key}
              ariaLabel={localize(label)}
              title={localize(label)}
              ariaPressed={on}
              ariaKeyShortcuts={keys}
              onActivate={() => onAct((now) => toggle(now, key))}
              style={{
                layout: {
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  flexGrow: 1,
                  height: px(28),
                  padding: insets(0),
                },
                corners: corners(8, 'superellipse', 1.4),
                material: new SolidMaterial(on ? ACCENT : colorToken('textPrimary', 0.09)),
              }}
            >
              <Text
                size={14}
                weight={key === 'bold' ? 700 : 500}
                style={{
                  typography: {
                    color: colorToken(on ? 'accentForeground' : 'textPrimary'),
                    ...(key === 'italic' ? { italic: true } : {}),
                    ...(key === 'underline' ? { decoration: 'underline' } : {}),
                    ...(key === 'strike' ? { decoration: 'line-through' } : {}),
                  },
                }}
              >
                {sign}
              </Text>
            </Pressable>
          );
        })}
      </Box>
      <Box
        role="group"
        ariaLabel={t('Highlight')}
        style={{
          layout: {
            display: 'flex',
            direction: 'row',
            alignItems: 'center',
            justifyContent: 'between',
            padding: insets(2, 8, 6, 8),
          },
        }}
      >
        <KgxIcon name="highlighter" size={15} color={colorToken('textSecondary')} />
        {HIGHLIGHTS.map((name) => {
          const on = marks.highlight === name;
          return (
            <Pressable
              key={name}
              ariaLabel={t('Highlight in {name}', { name: localize(name) })}
              ariaPressed={on}
              onActivate={() =>
                onAct((now) =>
                  restyle(now, (before) => withMark(before, 'highlight', on ? undefined : name)),
                )
              }
              style={{
                layout: { width: px(20), height: px(20), padding: insets(0) },
                corners: corners(10, 'round'),
                material: new SolidMaterial(highlightColor(name, 0.9)),
                border: { width: 2, style: 'solid', color: on ? colorToken('textPrimary') : CLEAR },
              }}
            />
          );
        })}
      </Box>
      {KINDS.map(([id, label]) =>
        row(
          label,
          kind === id,
          (now) => setKind(now, id),
          id === 'bullet' || id === 'dash' || id === 'number' ? 'body' : id,
        ),
      )}
      {row('Block Quote', quote, toggleQuote, 'body')}
    </Box>
  );
}

/** Letters, highlights and kinds of lines. It stays open while several are chosen. */
export function FormatTool({ session }: { readonly session: NotesSession }) {
  const t = useTranslation();
  const [open, setOpen] = React.useState(false);
  const writer = session.writer();
  const usable = writer !== null && session.note()?.deleted === undefined;
  return (
    <KgxPopover
      viewportLayer
      open={open && usable}
      onOpenChange={setOpen}
      placement="bottom"
      align="center"
      trigger={
        <Tool label={t('Format')} on={open} action={usable ? () => setOpen(!open) : undefined}>
          <Text size={15} weight={600} tone="primary">
            {'Aa'}
          </Text>
        </Tool>
      }
    >
      {writer && <Choices writer={writer} onAct={(change) => writer.act(change)} />}
    </KgxPopover>
  );
}
