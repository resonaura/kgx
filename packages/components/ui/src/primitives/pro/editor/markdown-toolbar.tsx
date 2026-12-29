/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { colorToken, corners, insets, px, SolidMaterial } from '@kgx/ir';
import { Box, Pressable, Text } from '../../elements.js';
import { KgxIcon } from '../../icons/lucide.js';
import type { SemanticIconName } from '../../icons/types.js';
import { DOC_ACCENT, DOC_CLEAR } from './look.js';
import type { MarkdownEditorMode } from './types.js';
import { useSay } from '../../provider/language.js';

const MODES: readonly (readonly [MarkdownEditorMode, string, SemanticIconName])[] = [
  ['edit', 'Edit', 'compose'],
  ['split', 'Split', 'panel-left'],
  ['preview', 'Preview', 'eye'],
];

const QUICK_BLOCKS: readonly (readonly [string, SemanticIconName, readonly string[]])[] = [
  ['Heading', 'highlighter', ['## Section Heading']],
  ['Checklist', 'checklist', ['- [ ] Action item']],
  ['Callout', 'info', ['> [!TIP]', '> Helpful note here']],
  ['Code', 'terminal', ['```ts', 'export const ok = true;', '```']],
  ['Table', 'table', ['| Feature | Status |', '| --- | :---: |', '| Sync Scroll | Active |']],
  [
    'Diagram',
    'sparkles',
    ['```mermaid', 'flowchart LR', '  A["Write"] --> B["Sync"] --> C["Preview"]', '```'],
  ],
];

export interface MarkdownToolbarProps {
  readonly mode: MarkdownEditorMode;
  readonly syncScroll: boolean;
  readonly editable: boolean;
  readonly onMode: (mode: MarkdownEditorMode) => void;
  readonly onToggleSync: () => void;
  readonly onWrap: (before: string, after?: string) => void;
  readonly onInsertBlock: (lines: readonly string[]) => void;
}

/** Formatting and view-mode ribbon for the reusable `@kgx/ui` `<MarkdownEditor />`. */
export function MarkdownToolbar({
  mode,
  syncScroll,
  editable,
  onMode,
  onToggleSync,
  onWrap,
  onInsertBlock,
}: MarkdownToolbarProps): React.ReactElement {
  const t = useSay();
  return (
    <Box
      style={{
        layout: {
          display: 'flex',
          direction: 'row',
          alignItems: 'center',
          justifyContent: 'between',
          gap: px(8),
          padding: insets(6, 10),
          flexShrink: 0,
          wrap: 'wrap',
        },
        material: new SolidMaterial(colorToken('surfaceSecondary', 0.6)),
        border: {
          width: 0,
          style: 'solid',
          color: DOC_CLEAR,
          sides: { bottom: { width: 1, color: colorToken('border', 0.6) } },
        },
      }}
    >
      <Box
        style={{
          layout: {
            display: 'flex',
            direction: 'row',
            alignItems: 'center',
            gap: px(3),
            padding: insets(2),
          },
          corners: corners(7, 'superellipse', 1.4),
          material: new SolidMaterial(colorToken('textPrimary', 0.06)),
        }}
      >
        {MODES.map(([id, label, icon]) => {
          const active = mode === id;
          return (
            <Pressable
              key={id}
              ariaLabel={t('{label} view', { label: t(label) })}
              onActivate={() => onMode(id)}
              style={{
                layout: {
                  display: 'flex',
                  direction: 'row',
                  alignItems: 'center',
                  gap: px(4),
                  height: px(22),
                  padding: insets(0, 8),
                },
                corners: corners(5, 'superellipse', 1.4),
                material: new SolidMaterial(
                  active ? colorToken('surface') : colorToken('surface', 0),
                ),
              }}
            >
              <KgxIcon
                name={icon}
                size={11}
                color={active ? DOC_ACCENT : colorToken('textSecondary')}
              />
              <Text size={11} weight={active ? 600 : 500} tone={active ? 'primary' : 'secondary'}>
                {t(label)}
              </Text>
            </Pressable>
          );
        })}
      </Box>

      <Box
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
        {editable && (
          <>
            <Pressable
              ariaLabel={t('Insert bold')}
              onActivate={() => onWrap('**')}
              style={{
                layout: {
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  width: px(24),
                  height: px(22),
                },
                corners: corners(5, 'superellipse', 1.4),
                material: new SolidMaterial(colorToken('textPrimary', 0.05)),
              }}
            >
              <Text size={11} weight={700} tone="primary">
                B
              </Text>
            </Pressable>
            <Pressable
              ariaLabel={t('Insert italic')}
              onActivate={() => onWrap('*')}
              style={{
                layout: {
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  width: px(24),
                  height: px(22),
                },
                corners: corners(5, 'superellipse', 1.4),
                material: new SolidMaterial(colorToken('textPrimary', 0.05)),
              }}
            >
              <Text size={11} weight={500} tone="primary" style={{ typography: { italic: true } }}>
                I
              </Text>
            </Pressable>
            {QUICK_BLOCKS.map(([label, icon, snippet]) => (
              <Pressable
                key={label}
                ariaLabel={t('Insert {label}', { label: t(label) })}
                onActivate={() => onInsertBlock(snippet)}
                style={{
                  layout: {
                    display: 'flex',
                    direction: 'row',
                    alignItems: 'center',
                    gap: px(4),
                    height: px(22),
                    padding: insets(0, 7),
                  },
                  corners: corners(5, 'superellipse', 1.4),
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
          </>
        )}

        {mode === 'split' && (
          <Pressable
            ariaLabel={t('Toggle synchronized scrolling')}
            onActivate={onToggleSync}
            style={{
              layout: {
                display: 'flex',
                direction: 'row',
                alignItems: 'center',
                gap: px(4),
                height: px(22),
                padding: insets(0, 8),
              },
              corners: corners(5, 'superellipse', 1.4),
              material: new SolidMaterial(
                syncScroll ? colorToken('accent', 0.16) : colorToken('textPrimary', 0.05),
              ),
            }}
          >
            <KgxIcon
              name="link"
              size={11}
              color={syncScroll ? DOC_ACCENT : colorToken('textSecondary')}
            />
            <Text
              size={11}
              weight={syncScroll ? 600 : 500}
              tone={syncScroll ? 'accent' : 'secondary'}
            >
              {t('Sync')}
            </Text>
          </Pressable>
        )}
      </Box>
    </Box>
  );
}
