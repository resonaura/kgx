/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { resolveColorToCss } from '@kgx/host';
import { colorToken, type SemanticColorToken } from '@kgx/ir';
import { useKgxUi, VectorGraphic } from '@kgx/ui';

/** Where each of the eight dots is, by its bit. */
const PLACES = [
  [0, 0],
  [0, 1],
  [0, 2],
  [1, 0],
  [1, 1],
  [1, 2],
  [0, 3],
  [1, 3],
] as const;

const dot = (x: number, y: number, r: number): string =>
  `M${(x - r).toFixed(2)} ${y.toFixed(2)}a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0Z`;

/** Signs of braille, drawn, for not each computer has a font with them. */
export const BrailleDots = React.memo(function BrailleDots({
  cells,
  size,
  dots,
  color = 'infoForeground',
}: {
  readonly cells: string;
  /** How high a sign is. */
  readonly size: number;
  readonly dots: 6 | 8;
  readonly color?: SemanticColorToken;
}): React.ReactElement {
  const { theme } = useKgxUi();
  const css = (alpha: number): string => resolveColorToCss(colorToken(color, alpha), theme, false);
  const step = size / (dots === 8 ? 4 : 3);
  const cell = step * 3;
  const signs = [...cells];
  const width = Math.max(cell, signs.length * cell);
  let raised = '';
  let flat = '';
  signs.forEach((sign, index) => {
    const bits = (sign.codePointAt(0) ?? 0) - 0x2800;
    if (bits <= 0 || bits > 255) return;
    for (let bit = 0; bit < dots; bit += 1) {
      const [column, row] = PLACES[bit] ?? [0, 0];
      const x = index * cell + step * (0.75 + column);
      const y = step * (0.5 + row);
      if ((bits & (1 << bit)) !== 0) raised += dot(x, y, step * 0.34);
      else flat += dot(x, y, step * 0.1);
    }
  });
  return (
    <VectorGraphic
      ariaHidden
      preserveColors
      viewWidth={width}
      viewHeight={size}
      width={width}
      height={size}
      paths={[
        ...(raised ? [{ d: raised, fill: css(1) }] : []),
        ...(flat ? [{ d: flat, fill: css(0.45) }] : []),
      ]}
    />
  );
});
