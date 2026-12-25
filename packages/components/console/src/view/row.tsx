/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { colorToken, parseColorInput, px, rgba, SolidMaterial } from '@kgx/ir';
import type { ColorValue, UiStyleSpec } from '@kgx/ir';
import { Box, Text } from '@kgx/ui';
import type { CellColor, Row, Run } from '../state/rows.js';
import type { Span } from '../state/screen.js';
import { isShape, shapesOf } from '../state/shapes.js';
import { resolvePaletteIndex, rgbIntToCss, type TerminalPalette } from '../theme.js';

/** The size of a cell; its width is seldom a whole number. */
export interface Cell {
  readonly width: number;
  readonly height: number;
  readonly size: number;
}

export const NOTHING = rgba(0, 0, 0, 0);
export const inked = (css: string): ColorValue => parseColorInput(css, NOTHING);

const faded = (color: ColorValue, by: number): ColorValue =>
  color.kind === 'rgba' ? { ...color, a: color.a * by } : color;

function colorOf(color: CellColor, usual: string, palette: TerminalPalette, bold = false): string {
  if (color === null) return usual;
  if (color < 0) return rgbIntToCss(-1 - color);
  return resolvePaletteIndex(bold && color < 8 ? color + 8 : color, palette);
}

/** Edges on whole pixels, so that two grounds beside each other have no gap. */
export const spanStyle = (
  from: number,
  to: number,
  { width, height }: Cell,
  color: ColorValue,
): UiStyleSpec => {
  const left = Math.round(from * width);
  return {
    layout: {
      position: 'absolute',
      inset: { left: px(left), top: px(0) },
      width: px(Math.round(to * width) - left),
      height: px(height),
    },
    material: new SolidMaterial(color),
    pointerEvents: 'none',
  };
};

export function Letters({
  run,
  cell,
  color,
}: {
  readonly run: Pick<Run, 'col' | 'width' | 'text'> & Partial<Run>;
  readonly cell: Cell;
  readonly color: ColorValue;
}): React.ReactElement {
  if (isShape(run.text[0] ?? '')) {
    const line = Math.max(1, Math.round(cell.size / 13));
    return (
      <>
        {shapesOf(run.text).map(({ x, y, width, height, alpha = 1, stroke }, index) => {
          const thick = line * (stroke ?? 0);
          const [left, top] = [
            Math.round((run.col + x) * cell.width - (width === 0 ? thick / 2 : 0)),
            Math.round(y * cell.height - (height === 0 ? thick / 2 : 0)),
          ];
          const right = Math.round((run.col + x + width) * cell.width);
          // A line goes on through the corner where it meets another.
          const more = stroke === undefined ? 0 : Math.floor(thick / 2);
          return (
            <Box
              key={index}
              style={{
                layout: {
                  position: 'absolute',
                  inset: { left: px(left), top: px(top) },
                  width: px(width === 0 ? thick : right - left + more),
                  height: px(
                    height === 0 ? thick : Math.round((y + height) * cell.height) - top + more,
                  ),
                },
                material: new SolidMaterial(faded(color, alpha)),
              }}
            />
          );
        })}
      </>
    );
  }
  const under = run.underline === true;
  const through = run.strike === true;
  return (
    <Box
      style={{
        layout: {
          position: 'absolute',
          inset: { left: px(run.col * cell.width), top: px(0) },
          // Room for a font that draws a little wider, so that no letter goes to the next line.
          width: px((run.width + 2) * cell.width),
          height: px(cell.height),
        },
      }}
    >
      <Text
        mono
        size={cell.size}
        weight={run.bold ? 700 : 400}
        style={{
          typography: {
            color,
            lineHeight: cell.height / cell.size,
            whiteSpace: 'pre',
            ...(run.italic ? { italic: true } : {}),
            ...(under || through
              ? {
                  decoration:
                    under && through
                      ? 'underline line-through'
                      : under
                        ? 'underline'
                        : 'line-through',
                }
              : {}),
          },
        }}
      >
        {run.text}
      </Text>
    </Box>
  );
}

/** One line of the screen. It is drawn anew only when something in it changed. */
export const RowView = React.memo(
  function RowView({
    row,
    top,
    cell,
    palette,
    chosen,
    found,
    boldBright,
  }: {
    readonly row: Row;
    readonly top: number;
    readonly cell: Cell;
    readonly palette: TerminalPalette;
    readonly chosen: Span | null;
    readonly found: readonly (Span & { readonly current: boolean })[];
    readonly boldBright: boolean;
  }) {
    return (
      <Box
        style={{
          layout: {
            position: 'absolute',
            inset: { left: px(0), top: px(top) },
            width: px(0),
            height: px(cell.height),
          },
        }}
      >
        {row.runs.map((run) => {
          const ground = run.inverse
            ? colorOf(run.fg, palette.foreground, palette, run.bold && boldBright)
            : run.bg !== null && colorOf(run.bg, palette.background, palette);
          return (
            ground !== false && (
              <Box
                key={`g${run.col}`}
                style={spanStyle(run.col, run.col + run.width, cell, inked(ground))}
              />
            )
          );
        })}
        {found.map(({ from, to, current }) => (
          <Box
            key={`f${from}`}
            style={spanStyle(
              from,
              to,
              cell,
              inked(current ? palette.activeMatchBackground : palette.matchBackground),
            )}
          />
        ))}
        {chosen && (
          <Box style={spanStyle(chosen.from, chosen.to, cell, colorToken('accent', 0.35))} />
        )}
        {row.runs.map((run) => {
          if (run.hidden || run.text.trim() === '') return null;
          const ink = run.inverse
            ? colorOf(run.bg, palette.background, palette)
            : colorOf(run.fg, palette.foreground, palette, run.bold && boldBright);
          return (
            <Letters
              key={run.col}
              run={run}
              cell={cell}
              color={faded(inked(ink), run.dim ? 0.6 : 1)}
            />
          );
        })}
      </Box>
    );
  },
  (was, now) =>
    was.row === now.row &&
    was.top === now.top &&
    was.cell === now.cell &&
    was.palette === now.palette &&
    was.boldBright === now.boldBright &&
    was.chosen?.from === now.chosen?.from &&
    was.chosen?.to === now.chosen?.to &&
    was.found.length === 0 &&
    now.found.length === 0,
);
