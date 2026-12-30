/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import type { AccessBox } from '@kgx/host';
import { colorToken, corners, insets, px, SolidMaterial, type ColorValue } from '@kgx/ir';
import { Box, Text, useKgxUi } from '@kgx/ui';
import type { Item } from '../read/walk.js';

const TRAVEL = 140;
/** Between a thing and the frame around it. */
const GAP = 3;
const LINE = 3;

/** Goes from where it is to its new place, and keeps up when that changes on the way. */
function useTravel(to: AccessBox, still: boolean): AccessBox {
  const [at, setAt] = React.useState(to);
  const now = React.useRef(to);
  const { x, y, width, height } = to;
  React.useEffect(() => {
    const target = { x, y, width, height };
    const from = now.current;
    if (still || typeof requestAnimationFrame === 'undefined') {
      now.current = target;
      setAt(target);
      return undefined;
    }
    const began = performance.now();
    let frame = 0;
    const step = (time: number): void => {
      const part = Math.min(1, Math.max(0, (time - began) / TRAVEL));
      const eased = 1 - (1 - part) ** 3;
      const mix = (a: number, b: number): number => a + (b - a) * eased;
      now.current = {
        x: mix(from.x, x),
        y: mix(from.y, y),
        width: mix(from.width, width),
        height: mix(from.height, height),
      };
      setAt(now.current);
      if (part < 1) frame = requestAnimationFrame(step);
    };
    frame = requestAnimationFrame(step);
    return () => cancelAnimationFrame(frame);
  }, [x, y, width, height, still]);
  return at;
}

const place = ({ x, y, width, height }: AccessBox, out: number) =>
  ({
    position: 'absolute',
    inset: { left: px(x - out), top: px(y - out) },
    width: px(width + out * 2),
    height: px(height + out * 2),
  }) as const;

/** The frame around what the cursor is on: a light line in a dark one, to be seen on anything. */
export function CursorRing({ box }: { readonly box: AccessBox }): React.ReactElement {
  const { viewport } = useKgxUi();
  const at = useTravel(box, viewport.reducedMotion);
  // Beside each other and not one in the other: hosts do not agree on whether a border covers
  // what is inside.
  const line = (out: number, round: number, width: number, color: ColorValue) => (
    <Box
      style={{
        layout: { ...place(at, out), zIndex: 1 },
        corners: corners(round, 'round'),
        border: { width, color },
        pointerEvents: 'none',
      }}
    />
  );
  return (
    <Box
      ariaHidden
      dataKind="voiceover-ring"
      style={{ layout: { position: 'absolute', inset: insets(0) }, pointerEvents: 'none' }}
    >
      {line(GAP + LINE + 1, 9, LINE + 2, colorToken('shadow', 1))}
      {line(GAP + LINE, 8, LINE, colorToken('infoForeground'))}
    </Box>
  );
}

/** What the cursor is on in large letters, beside it. */
export function Magnified({
  item,
  words,
  times,
  screen,
}: {
  readonly item: Item;
  readonly words: string;
  readonly times: number;
  readonly screen: AccessBox;
}): React.ReactElement | null {
  const { box } = item;
  if (!box || words === '') return null;
  const size = Math.round(13 * times);
  const width = Math.min(screen.width - 24, Math.max(160, words.length * size * 0.62 + 32));
  const lines = Math.min(4, Math.ceil((words.length * size * 0.62) / Math.max(1, width - 32)));
  const height = lines * size * 1.35 + 20;
  const under = box.y + box.height + 14;
  const top = under + height > screen.y + screen.height ? box.y - height - 14 : under;
  const left = Math.min(
    screen.x + screen.width - width - 12,
    Math.max(screen.x + 12, box.x + box.width / 2 - width / 2),
  );
  return (
    <Box
      ariaHidden
      dataKind="voiceover-magnified"
      style={{
        layout: {
          position: 'absolute',
          display: 'flex',
          direction: 'row',
          alignItems: 'center',
          justifyContent: 'center',
          inset: { left: px(left), top: px(Math.max(screen.y + 12, top)) },
          width: px(width),
          height: px(height),
          padding: insets(10, 16),
        },
        corners: corners(12, 'round'),
        border: { width: 2, color: colorToken('infoForeground') },
        material: new SolidMaterial(colorToken('shadow', 1)),
        pointerEvents: 'none',
      }}
    >
      <Text
        size={size}
        weight={600}
        style={{
          typography: {
            color: colorToken('infoForeground'),
            align: 'center',
            maxLines: 4,
            lineHeight: 1.35,
          },
        }}
      >
        {words}
      </Text>
    </Box>
  );
}
