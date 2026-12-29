/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { colorToken, insets, pct, px, rgba, SolidMaterial } from '@kgx/ir';
import { Box, resolveWindowColors, Text, useKgxUi } from '@kgx/ui';
import type { Frame, Part } from '../html/paper.js';
import { Lines } from './lines.js';
import {
  BULLET,
  frameStyle,
  lettersOf,
  QUOTES,
  value,
  type Inside,
  type PageLook,
} from './paper.js';

/** A line above or below, where a box has only that one. */
function Edge({
  frame,
  side,
  page,
}: {
  readonly frame: Frame;
  readonly side: 0 | 2;
  readonly page: Inside;
}) {
  const edge = frame.edges[side];
  if (!edge || frame.edges.every(Boolean)) return null;
  const color = edge.color
    ? value(edge.color)
    : page.own
      ? rgba(210, 210, 214)
      : colorToken('borderSubtle');
  return (
    <Box
      ariaHidden
      style={{
        layout: {
          position: 'absolute',
          height: px(edge.width),
          inset:
            side === 0
              ? { left: px(0), right: px(0), top: px(0) }
              : { left: px(0), right: px(0), bottom: px(0) },
        },
        material: new SolidMaterial(color),
      }}
    />
  );
}

/** How wide what is in a frame can be. */
const insideOf = (page: Inside, { width, most, padding }: Frame): number => {
  const own = typeof width === 'number' ? width * page.zoom : page.width;
  const free = Math.min(page.width, own, most === null ? Infinity : most * page.zoom);
  return Math.max(24, free - (padding[1] + padding[3]) * page.zoom);
};

function Parts({ parts, page }: { readonly parts: readonly Part[]; readonly page: Inside }) {
  return parts.map((part, at) => <Block key={at} part={part} page={page} />);
}

function Block({ part, page }: { readonly part: Part; readonly page: Inside }): React.ReactElement {
  const { zoom } = page;
  switch (part.kind) {
    case 'text': {
      const [above, below] = part.space;
      const lines = (
        <Lines inlines={part.inlines} align={part.align} line={part.line} page={page} />
      );
      if (above + below === 0) return lines;
      return (
        <Box
          style={{
            layout: {
              width: pct(100),
              padding: insets(above * 0.6 * zoom, 0, below * 0.6 * zoom, 0),
            },
          }}
        >
          {lines}
        </Box>
      );
    }
    case 'rule':
      return (
        <Box
          role="separator"
          style={{
            layout: { height: px(1), width: pct(100), margin: insets(10, 0), flexShrink: 0 },
            material: new SolidMaterial(
              part.color
                ? value(part.color)
                : page.own
                  ? rgba(210, 210, 214)
                  : colorToken('borderSubtle'),
            ),
          }}
        />
      );
    case 'box': {
      const { frame, align, space } = part;
      const style = frameStyle(frame, page);
      return (
        <Box
          style={{
            layout: {
              display: 'flex',
              direction: 'column',
              width: pct(100),
              alignItems: align === 'center' ? 'center' : align === 'right' ? 'end' : 'start',
              padding: insets(space[0] * zoom, 0, space[1] * zoom, 0),
            },
          }}
        >
          <Box style={{ ...style, layout: { ...style.layout, position: 'relative' } }}>
            <Edge frame={frame} side={0} page={page} />
            <Parts parts={part.parts} page={{ ...page, width: insideOf(page, frame) }} />
            <Edge frame={frame} side={2} page={page} />
          </Box>
        </Box>
      );
    }
    case 'row':
      return <Cells cells={part.cells} page={page} />;
    case 'item':
      return (
        <Box
          style={{
            layout: { display: 'flex', direction: 'row', width: pct(100), padding: insets(1, 0) },
          }}
        >
          <Box
            style={{ layout: { width: px(26 * zoom), flexShrink: 0, padding: insets(0, 8, 0, 0) } }}
          >
            <Text
              style={{
                typography: { ...lettersOf(BULLET, 1.45, page), align: 'right', tabularNums: true },
              }}
            >
              {part.sign}
            </Text>
          </Box>
          <Box style={{ layout: { flexGrow: 1, minWidth: px(0), width: px(0) } }}>
            <Parts
              parts={part.parts}
              page={{ ...page, width: Math.max(24, page.width - 26 * zoom) }}
            />
          </Box>
        </Box>
      );
    case 'quote': {
      const color = colorToken(
        page.quoteColors ? (QUOTES[page.deep % QUOTES.length] ?? 'hueBlue') : 'textMuted',
      );
      return (
        <Box
          role="blockquote"
          style={{
            layout: { display: 'flex', direction: 'row', width: pct(100), padding: insets(4, 0) },
          }}
        >
          <Box
            ariaHidden
            style={{
              layout: {
                width: px(2),
                alignSelf: 'stretch',
                flexShrink: 0,
                margin: insets(0, 12, 0, 0),
              },
              material: new SolidMaterial(color),
            }}
          />
          <Box style={{ layout: { flexGrow: 1, minWidth: px(0), width: px(0) } }}>
            <Parts
              parts={part.parts}
              page={{ ...page, deep: page.deep + 1, width: Math.max(24, page.width - 14) }}
            />
          </Box>
        </Box>
      );
    }
  }
}
function Cells({
  cells,
  page,
}: {
  readonly cells: Extract<Part, { kind: 'row' }>['cells'];
  readonly page: Inside;
}) {
  // On a narrow page cells keep their shares of it, whatever they ask for.
  const asked = cells.map(({ frame }) =>
    typeof frame.width === 'number'
      ? frame.width * page.zoom
      : frame.width === null
        ? null
        : (Number.parseFloat(frame.width) / 100) * page.width,
  );
  const known = asked.reduce<number>((sum, one) => sum + (one ?? 0), 0);
  const open = asked.filter((one) => one === null).length;
  const rest = Math.max(0, page.width - known);
  const squeeze =
    known + (open > 0 ? 40 * open : 0) > page.width ? page.width / (known + 40 * open) : 1;
  return (
    <Box
      style={{
        layout: { display: 'flex', direction: 'row', alignItems: 'stretch', width: pct(100) },
      }}
    >
      {cells.map((cell, at) => {
        const own = asked[at];
        const width =
          own === null || own === undefined
            ? squeeze < 1
              ? 40 * squeeze
              : rest / Math.max(1, open)
            : own * squeeze;
        const style = frameStyle({ ...cell.frame, width: null, most: null }, page);
        return (
          <Box
            key={at}
            style={{
              ...style,
              layout: {
                ...style.layout,
                position: 'relative',
                width: px(width),
                flexGrow: own === null ? 1 : 0,
                justifyContent: cell.upright,
                alignItems: cell.align === 'center' ? 'center' : 'stretch',
              },
            }}
          >
            <Edge frame={cell.frame} side={0} page={page} />
            <Parts
              parts={cell.parts}
              page={{
                ...page,
                width: insideOf({ ...page, width }, { ...cell.frame, width: null, most: null }),
              }}
            />
            <Edge frame={cell.frame} side={2} page={page} />
          </Box>
        );
      })}
    </Box>
  );
}

/** The text of a letter, drawn by KGX itself: nothing in it can run, and nothing is fetched by it. */
export const Page = React.memo(function Page({
  parts,
  ...look
}: PageLook & { readonly parts: readonly Part[] }): React.ReactElement {
  const { theme } = useKgxUi();
  const link = look.own ? rgba(26, 102, 217) : resolveWindowColors(theme).link;
  return (
    <Box
      dataKind="mail-page"
      style={{ layout: { display: 'flex', direction: 'column', width: pct(100), minWidth: px(0) } }}
    >
      <Parts parts={parts} page={{ ...look, link, deep: 0 }} />
    </Box>
  );
});
