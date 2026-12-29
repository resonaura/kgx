/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { colorToken, corners, insets, pct, px, SolidMaterial } from '@kgx/ir';
import { Box, KgxIcon, KgxPopover, Pressable, Text } from '@kgx/ui';
import { setHighlight, setTextColor } from '../model/style.js';
import { HIGHLIGHTS, TEXT_COLORS, type Marks } from '../model/types.js';
import type { EditorSession } from '../session.js';
import { ACCENT, CLEAR, highlightColor, textColorValue } from '../surface/look.js';
import { useEditorState } from './parts.js';
import { useTranslation, useLocalize } from '../../../locale/i18n.js';

export function FormatButton({
  label,
  active,
  onClick,
  children,
  width,
}: {
  readonly label: string;
  readonly active?: boolean;
  readonly onClick: () => void;
  readonly children: React.ReactNode;
  readonly width?: number;
}) {
  const localize = useLocalize();
  return (
    <Pressable
      ariaLabel={localize(label)}
      title={localize(label)}
      ariaPressed={active}
      onActivate={onClick}
      style={{
        layout: {
          display: 'flex',
          direction: 'row',
          alignItems: 'center',
          justifyContent: 'center',
          gap: px(4),
          height: px(24),
          minWidth: px(width ?? 26),
          padding: insets(0, 6),
          flexShrink: 0,
        },
        corners: corners(6, 'superellipse', 1.4),
        material: new SolidMaterial(active ? ACCENT : CLEAR),
        states: {
          hover: {
            material: new SolidMaterial(active ? ACCENT : colorToken('textPrimary', 0.08)),
          },
        },
      }}
    >
      {children}
    </Pressable>
  );
}

/** Theme-backed Text Color and Highlight Color popover pickers. */
export function ColorTools({
  session,
  marks,
}: {
  readonly session: EditorSession;
  readonly marks: Marks;
}) {
  const localize = useLocalize();
  const t = useTranslation();
  const [colorOpen, setColorOpen] = React.useState(false);
  const [highlightOpen, setHighlightOpen] = React.useState(false);

  return (
    <>
      <KgxPopover
        viewportLayer
        open={colorOpen}
        onOpenChange={setColorOpen}
        placement="bottom"
        align="center"
        trigger={
          <FormatButton label={t('Text Color')} onClick={() => setColorOpen(!colorOpen)}>
            <Box
              style={{
                layout: { display: 'flex', direction: 'column', alignItems: 'center', gap: px(1) },
              }}
            >
              <Text size={12} weight={700} tone="primary">
                A
              </Text>
              <Box
                style={{
                  layout: { width: px(12), height: px(2.5) },
                  corners: corners(1, 'round'),
                  material: new SolidMaterial(textColorValue(marks.color, marks.customColor)),
                }}
              />
            </Box>
          </FormatButton>
        }
      >
        <Box
          style={{
            layout: {
              display: 'flex',
              direction: 'row',
              wrap: 'wrap',
              gap: px(6),
              width: px(164),
              padding: insets(8),
            },
          }}
        >
          {TEXT_COLORS.map((name) => {
            const active = (marks.color ?? 'default') === name && !marks.customColor;
            return (
              <Pressable
                key={name}
                ariaLabel={t('Text color: {name}', { name: localize(name) })}
                ariaPressed={active}
                onActivate={() => {
                  session.act((d) => setTextColor(d, name));
                  setColorOpen(false);
                }}
                style={{
                  layout: { width: px(22), height: px(22), padding: insets(0) },
                  corners: corners(11, 'round'),
                  material: new SolidMaterial(textColorValue(name)),
                  border: {
                    width: 2,
                    style: 'solid',
                    color: active ? ACCENT : colorToken('border'),
                  },
                }}
              />
            );
          })}
        </Box>
      </KgxPopover>

      <KgxPopover
        viewportLayer
        open={highlightOpen}
        onOpenChange={setHighlightOpen}
        placement="bottom"
        align="center"
        trigger={
          <FormatButton
            label={t('Highlight Color')}
            active={marks.highlight !== undefined}
            onClick={() => setHighlightOpen(!highlightOpen)}
          >
            <KgxIcon
              name="highlighter"
              size={14}
              color={colorToken(marks.highlight ? 'accentForeground' : 'textPrimary')}
            />
          </FormatButton>
        }
      >
        <Box
          style={{
            layout: {
              display: 'flex',
              direction: 'row',
              alignItems: 'center',
              gap: px(6),
              padding: insets(8),
            },
          }}
        >
          <Pressable
            ariaLabel={t('No highlight')}
            onActivate={() => {
              session.act((d) => setHighlight(d, undefined));
              setHighlightOpen(false);
            }}
            style={{
              layout: {
                width: px(22),
                height: px(22),
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                padding: insets(0),
              },
              corners: corners(11, 'round'),
              material: new SolidMaterial(colorToken('surface')),
              border: { width: 1.5, style: 'solid', color: colorToken('border') },
            }}
          >
            <KgxIcon name="close" size={11} color={colorToken('textMuted')} />
          </Pressable>
          {HIGHLIGHTS.map((name) => {
            const active = marks.highlight === name;
            return (
              <Pressable
                key={name}
                ariaLabel={t('Highlight in {name}', { name: localize(name) })}
                ariaPressed={active}
                onActivate={() => {
                  session.act((d) => setHighlight(d, active ? undefined : name));
                  setHighlightOpen(false);
                }}
                style={{
                  layout: { width: px(22), height: px(22), padding: insets(0) },
                  corners: corners(11, 'round'),
                  material: new SolidMaterial(highlightColor(name, 0.85)),
                  border: {
                    width: 2,
                    style: 'solid',
                    color: active ? colorToken('textPrimary') : CLEAR,
                  },
                }}
              />
            );
          })}
        </Box>
      </KgxPopover>
    </>
  );
}

/** Toggleable typographic Ruler showing scale marks and active paragraph indent. */
export function RulerBar({ session }: { readonly session: EditorSession }) {
  const { preferences } = useEditorState(session);
  const tab = session.activeTab();
  const { draft } = React.useSyncExternalStore(
    tab.writer.subscribe,
    tab.writer.state,
    tab.writer.state,
  );
  if (tab.mode !== 'rich' || !preferences.showRuler) return null;

  const headBlock = draft.blocks.find((b) => b.id === draft.choice.head.block);
  const indentLevel = headBlock?.type === 'text' ? headBlock.indent : 0;

  return (
    <Box
      ariaHidden
      dataKind="editor-ruler"
      style={{
        layout: {
          display: 'flex',
          direction: 'row',
          alignItems: 'end',
          height: px(22),
          width: pct(100),
          padding: insets(0, 32),
          flexShrink: 0,
          position: 'relative',
          overflow: 'hidden',
        },
        material: new SolidMaterial(colorToken('surfaceSecondary', 0.72)),
        border: {
          width: 0,
          style: 'solid',
          color: CLEAR,
          sides: { bottom: { width: 1, color: colorToken('borderSubtle') } },
        },
      }}
    >
      <Box
        style={{
          layout: {
            position: 'absolute',
            inset: { left: px(32 + indentLevel * 24), top: px(3) },
            width: px(8),
            height: px(6),
          },
          corners: corners(2, 'round'),
          material: new SolidMaterial(ACCENT),
        }}
      />
      {Array.from({ length: 16 }, (_, inch) => (
        <Box
          key={inch}
          style={{
            layout: {
              display: 'flex',
              direction: 'row',
              alignItems: 'end',
              width: px(72),
              flexShrink: 0,
              justifyContent: 'between',
            },
          }}
        >
          <Box
            style={{
              layout: { display: 'flex', direction: 'row', alignItems: 'end', gap: px(3) },
            }}
          >
            <Box
              style={{
                layout: { width: px(1), height: px(10) },
                material: new SolidMaterial(colorToken('textMuted', 0.65)),
              }}
            />
            <Text size={9.5} tone="muted" style={{ typography: { tabularNums: true } }}>
              {String(inch + 1)}
            </Text>
          </Box>
          <Box
            style={{
              layout: { width: px(1), height: px(5) },
              material: new SolidMaterial(colorToken('textMuted', 0.35)),
            }}
          />
          <Box
            style={{
              layout: { width: px(1), height: px(7) },
              material: new SolidMaterial(colorToken('textMuted', 0.5)),
            }}
          />
          <Box
            style={{
              layout: { width: px(1), height: px(5) },
              material: new SolidMaterial(colorToken('textMuted', 0.35)),
            }}
          />
        </Box>
      ))}
    </Box>
  );
}
