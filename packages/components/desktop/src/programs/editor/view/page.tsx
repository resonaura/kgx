/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { colorToken, corners, insets, pct, px, SolidMaterial } from '@kgx/ir';
import {
  Box,
  CodeHighlight,
  KgxIcon,
  Pressable,
  resolveWindowColors,
  Text,
  useKgxUi,
} from '@kgx/ui';
import { numberedMap, readInlineMarkdown } from '../formats/markdown.js';
import type { Block, FontFamily, Run, TextBlock } from '../model/types.js';
import { Pieces } from '../surface/line.js';
import { ACCENT, baseTypography, CLEAR } from '../surface/look.js';
import { wordsOfRuns } from '../surface/words.js';

/** Code with colours, which only a page that is read has. */
export interface CodeItem {
  readonly type: 'code';
  readonly language?: string;
  readonly code: string;
}
export type PageItem = Block | CodeItem;

const cellRuns = (text: string, head: boolean): readonly Run[] =>
  readInlineMarkdown(text).map((run) =>
    head ? { ...run, marks: { ...run.marks, bold: true } } : run,
  );

const SIDE = { left: 'start', center: 'center', right: 'end' } as const;

/** Words of one paragraph. They wrap one by one, whatever marks they have. */
function Words({
  block,
  font,
  size,
  onLink,
}: {
  readonly block: Pick<TextBlock, 'kind' | 'runs' | 'align' | 'spacing'>;
  readonly font: FontFamily;
  readonly size: number;
  readonly onLink: ((url: string) => void) | undefined;
}) {
  const { theme } = useKgxUi();
  const words = React.useMemo(() => wordsOfRuns(block.runs), [block.runs]);
  const base = baseTypography(block.kind, font, size, block.spacing ?? 1.4);
  const look = { base, dark: theme.mode === 'dark', link: resolveWindowColors(theme).link };
  return (
    <Box
      style={{
        layout: {
          display: 'flex',
          direction: 'row',
          wrap: 'wrap',
          alignItems: 'center',
          justifyContent: SIDE[block.align],
          flexGrow: 1,
          flexShrink: 1,
          minWidth: px(0),
          minHeight: px((base.size ?? size) * (base.lineHeight ?? 1.4)),
        },
      }}
    >
      {words.map(({ from, pieces }) => {
        const url = pieces.find(({ marks }) => marks.link !== undefined)?.marks.link;
        const word = <Pieces pieces={pieces} {...look} />;
        const layout = { display: 'flex', direction: 'row', flexShrink: 0 } as const;
        if (url === undefined || !onLink)
          return (
            <Box key={from} style={{ layout }}>
              {word}
            </Box>
          );
        return (
          <Pressable
            key={from}
            role="link"
            ariaLabel={pieces.map(({ text }) => text).join('')}
            title={url}
            onActivate={() => onLink(url)}
            style={{
              layout: { ...layout, padding: insets(0) },
              material: new SolidMaterial(CLEAR),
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

/** Paragraphs, lists, tables and code of a document, to be read. */
export function PageItems({
  items,
  size,
  font = 'sans',
  onLink,
}: {
  readonly items: readonly PageItem[];
  readonly size: number;
  readonly font?: FontFamily;
  readonly onLink?: (url: string) => void;
}): React.ReactElement {
  const numbers = React.useMemo(
    () => numberedMap(items.filter((item): item is Block => item.type !== 'code')),
    [items],
  );
  return (
    <>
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
                    ...(rIdx === 0 && item.headerRow === true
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
                        layout: {
                          width: pct(100 / row.length),
                          flexShrink: 1,
                          minWidth: px(0),
                          padding: insets(6, 10),
                        },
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
                      <Words
                        block={{
                          kind: 'body',
                          align: 'left',
                          runs: cellRuns(cell, rIdx === 0 && item.headerRow === true),
                        }}
                        font={font}
                        size={Math.max(11, size - 1)}
                        onLink={onLink}
                      />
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
            <Words block={item} font={font} size={size} onLink={onLink} />
          </Box>
        );
      })}
    </>
  );
}
