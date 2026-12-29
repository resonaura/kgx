/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { readScrollTop, scrollContainerTo } from '@kgx/host';
import { insets, pct, px } from '@kgx/ir';
import { Box, ScrollView, Stack } from '@kgx/ui';

export interface StripProps {
  readonly ariaLabel?: string;
  /** The height of every row with the gap under it. */
  readonly heights: readonly number[];
  readonly padding?: number;
  /** Room under the last row, for what floats over the list. */
  readonly foot?: number;
  /** Comes into view when it changes. */
  readonly shown?: number;
  /** Tells which row is at the top, when that changes. */
  readonly onTop?: (index: number) => void;
  readonly children: (index: number) => React.ReactNode;
}

/** A list of any length. Only the rows that can be seen are there, and one screen around them. */
export function Strip({
  ariaLabel,
  heights,
  padding = 8,
  foot = padding,
  shown,
  onTop,
  children,
}: StripProps): React.ReactElement {
  const viewport = React.useRef<unknown>(null);
  const [top, setTop] = React.useState(0);
  const [room, setRoom] = React.useState(640);
  const starts = React.useMemo(() => {
    let sum = padding;
    return heights.map((height) => (sum += height) - height);
  }, [heights, padding]);
  const from = Math.max(
    0,
    starts.findLastIndex((start) => start <= top - room),
  );
  const end = starts.findIndex((start) => start > top + room * 2);
  const until = end < 0 ? heights.length : end;
  const last = heights.length - 1;
  const whole = (starts[last] ?? padding) + (heights[last] ?? 0) + foot;

  const first = Math.max(
    0,
    starts.findLastIndex((start) => start <= top + 1),
  );
  React.useEffect(() => onTop?.(first), [onTop, first]);

  React.useLayoutEffect(() => {
    const node = viewport.current;
    const start = starts[shown ?? -1];
    if (start === undefined) return;
    const now = readScrollTop(node);
    const under = start + (heights[shown ?? -1] ?? 0);
    if (start >= now && under <= now + room) return;
    scrollContainerTo(node, {
      top: start < now ? start - padding : under - room + (shown === last ? foot : padding),
    });
    setTop(readScrollTop(node));
    // Only another row moves the list, and not a page that was turned.
  }, [shown]);

  return (
    <Box
      onLayout={({ height }) => {
        if (height > 0) setRoom(height);
      }}
      style={{
        layout: { flexGrow: 1, minHeight: px(0), width: pct(100), display: 'flex' },
      }}
    >
      <ScrollView
        {...(ariaLabel === undefined ? {} : { ariaLabel })}
        scrollRef={viewport}
        onScroll={() => setTop(readScrollTop(viewport.current))}
        shadowSizePx={0}
        style={{ layout: { flexGrow: 1, minHeight: px(0), width: pct(100) } }}
      >
        <Box style={{ layout: { position: 'relative', height: px(whole), width: pct(100) } }}>
          <Stack
            gapPx={0}
            style={{
              layout: {
                position: 'absolute',
                inset: { left: px(0), right: px(0), top: px(starts[from] ?? padding) },
                padding: insets(0),
              },
            }}
          >
            {heights.slice(from, until).map((height, index) => (
              <Box
                key={from + index}
                style={{ layout: { height: px(height), width: pct(100), flexShrink: 0 } }}
              >
                {children(from + index)}
              </Box>
            ))}
          </Stack>
        </Box>
      </ScrollView>
    </Box>
  );
}
