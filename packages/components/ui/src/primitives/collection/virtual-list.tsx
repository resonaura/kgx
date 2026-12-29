/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { readScrollTop, type KgxScrollHandle } from '@kgx/host';
import { pct, px, type UiStyleSpec } from '@kgx/ir';
import { Box } from '../elements.js';
import { ScrollView } from '../media.js';

/** Until the list has been laid out. A list that is higher gets the rest right after. */
const FIRST_VIEWPORT = 480;

export interface VirtualRangeOptions {
  readonly count: number;
  /** How far the list is scrolled down. */
  readonly offset: number;
  readonly viewport: number;
  /** From the top of one row to the top of the next. */
  readonly stride: number;
  /** Rows kept ready past each edge. */
  readonly overscan?: number;
}

/** The first and the last row to draw, both included. The last is before the first in an empty list. */
export function virtualRange({
  count,
  offset,
  viewport,
  stride,
  overscan = 1,
}: VirtualRangeOptions): readonly [first: number, last: number] {
  if (count <= 0) return [0, -1];
  // A list that has become shorter may not have heard yet that it is scrolled less.
  const from = Math.max(0, Math.min(offset, count * stride - viewport));
  const first = Math.max(0, Math.floor(from / stride) - overscan);
  const last = Math.ceil((from + Math.max(stride, viewport)) / stride) + overscan;
  return [first, Math.min(count - 1, last)];
}

export interface VirtualListProps<T> {
  readonly items: readonly T[];
  readonly getKey: (item: T) => string;
  readonly renderItem: (item: T, index: number) => React.ReactNode;
  /** Of every row, in points. Rows are cut to it. */
  readonly rowHeight: number;
  readonly gapPx?: number;
  readonly overscan?: number;
  readonly paddingTopPx?: number;
  readonly paddingBottomPx?: number;
  /** Another value takes the list back to its top, as another query does. */
  readonly resetKey?: string | number;
  /** The last row stays in sight as more come. */
  readonly followEnd?: boolean;
  /** Somebody scrolled away from the end, or came back to it. */
  readonly onFollowEndChange?: (follows: boolean) => void;
  /** The end comes near: time to add more items. Called once for each length of the list. */
  readonly onEndReached?: () => void;
  readonly ariaLabel?: string;
  readonly hideScrollBar?: boolean;
  readonly dataKind?: string;
  /** Of the whole list. It needs a height, its own or that of what it grows in. */
  readonly style?: UiStyleSpec;
}

/**
 * A long list that draws only the rows in sight, on every renderer. Use it instead of a button that
 * shows more. The row with the focus stays while it is scrolled away.
 */
export function VirtualList<T>({
  items,
  getKey,
  renderItem,
  rowHeight,
  gapPx = 0,
  overscan = 4,
  paddingTopPx = 0,
  paddingBottomPx = 0,
  resetKey,
  followEnd = false,
  onFollowEndChange,
  onEndReached,
  ariaLabel,
  hideScrollBar,
  dataKind = 'virtual-list',
  style,
}: VirtualListProps<T>): React.ReactElement {
  const scroller = React.useRef<KgxScrollHandle | null>(null);
  const [offset, scrolled] = React.useState(0);
  const [viewport, measured] = React.useState(FIRST_VIEWPORT);
  const [focused, focus] = React.useState<string>();
  const stride = rowHeight + gapPx;
  const count = items.length;
  const [first, last] = virtualRange({
    count,
    offset: offset - paddingTopPx,
    viewport,
    stride,
    overscan,
  });

  const shown = React.useRef(resetKey);
  React.useLayoutEffect(() => {
    if (shown.current === resetKey) return;
    shown.current = resetKey;
    scroller.current?.scrollTo({ top: 0, behavior: 'instant' });
    scrolled(0);
  }, [resetKey]);

  const lowest = Math.max(0, paddingTopPx + count * stride - gapPx + paddingBottomPx - viewport);
  React.useLayoutEffect(() => {
    if (!followEnd) return;
    scroller.current?.scrollTo({ top: lowest, behavior: 'instant' });
    scrolled(lowest);
  }, [followEnd, lowest]);
  const place = React.useRef(0);
  const moved = (): void => {
    const top = readScrollTop(scroller.current);
    const up = top < place.current - 1;
    place.current = top;
    scrolled(top);
    // The list may have grown since the last time: only a way up is one away from the end.
    if (followEnd && up && top < lowest - 2 * stride) onFollowEndChange?.(false);
    else if (!followEnd && !up && lowest > 0 && top >= lowest - 1) onFollowEndChange?.(true);
  };

  const ends = last === count - 1;
  const end = React.useRef(onEndReached);
  end.current = onEndReached;
  React.useEffect(() => {
    if (ends && count > 0) end.current?.();
  }, [ends, count]);

  const rows = items.slice(first, last + 1).map((item, at) => ({ item, index: first + at }));
  const kept = focused === undefined ? -1 : items.findIndex((item) => getKey(item) === focused);
  const away = items[kept];
  if (away !== undefined && kept < first) rows.unshift({ item: away, index: kept });
  if (away !== undefined && kept > last) rows.push({ item: away, index: kept });

  return (
    <Box
      dataKind={dataKind}
      onLayout={({ height }) => {
        if (height > 0) measured(Math.round(height));
      }}
      style={{
        ...style,
        layout: { width: pct(100), minHeight: px(0), display: 'flex', ...style?.layout },
      }}
    >
      <ScrollView
        scrollRef={scroller}
        onScroll={moved}
        hideScrollBar={hideScrollBar}
        style={{ layout: { flexGrow: 1, minHeight: px(0), width: pct(100) } }}
      >
        <Box
          role="list"
          ariaLabel={ariaLabel}
          dataAttrs={{ 'data-total': String(count), 'data-rendered': String(rows.length) }}
          style={{
            layout: {
              position: 'relative',
              flexShrink: 0,
              width: pct(100),
              height: px(paddingTopPx + Math.max(0, count * stride - gapPx) + paddingBottomPx),
            },
          }}
        >
          {rows.map(({ item, index }) => {
            const key = getKey(item);
            return (
              <Box
                key={key}
                role="listitem"
                onFocusCapture={() => focus(key)}
                onBlurCapture={() => focus((now) => (now === key ? undefined : now))}
                style={{
                  layout: {
                    position: 'absolute',
                    inset: { left: px(0), right: px(0), top: px(paddingTopPx + index * stride) },
                    height: px(rowHeight),
                    overflow: 'hidden',
                  },
                }}
              >
                {renderItem(item, index)}
              </Box>
            );
          })}
        </Box>
      </ScrollView>
    </Box>
  );
}
