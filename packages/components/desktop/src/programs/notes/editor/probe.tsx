/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { px, type TypographyStyle } from '@kgx/ir';
import { Box } from '@kgx/ui';
import { Pieces } from './line.js';
import { boxOf, type Probe } from './places.js';
import { ACCENT } from './look.js';
import { headOf } from './words.js';

/** Sets every beginning of a word once, out of sight, to learn where each of its letters ends. */
export function Measure({
  probe,
  base,
  dark,
  onWidths,
}: {
  readonly probe: Probe;
  readonly base: TypographyStyle;
  readonly dark: boolean;
  readonly onWidths: (key: string, widths: readonly number[]) => void;
}) {
  const nodes = React.useRef<unknown[]>([]);
  const length = probe.pieces.reduce((sum, { text }) => sum + text.length, 0);
  React.useEffect(() => {
    // The engine lays out with its next frame, a page at once.
    let tries = 0;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const read = (): void => {
      const widths = nodes.current.slice(0, length).map((node) => boxOf(node)?.width ?? 0);
      if ((widths.at(-1) ?? 0) > 0) onWidths(probe.key, [0, ...widths]);
      else if (tries < 6) {
        tries += 1;
        timer = setTimeout(read, 16);
      }
    };
    read();
    return () => clearTimeout(timer);
  }, [probe, length, onWidths]);
  return (
    <Box
      ariaHidden
      style={{
        layout: { position: 'absolute', inset: { left: px(0), top: px(0) }, width: px(2000) },
        pointerEvents: 'none',
      }}
    >
      {Array.from({ length }, (_, index) => (
        <Box
          key={index}
          boxRef={(node: unknown) => {
            nodes.current[index] = node;
          }}
          style={{
            layout: {
              position: 'absolute',
              inset: { left: px(0), top: px(0) },
              display: 'flex',
              direction: 'row',
            },
          }}
        >
          <Pieces
            hidden
            link={ACCENT}
            pieces={headOf(probe.pieces, index + 1)}
            base={base}
            dark={dark}
          />
        </Box>
      ))}
    </Box>
  );
}
