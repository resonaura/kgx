/* SPDX-License-Identifier: GPL-3.0-or-later. Copyright © 2026 Andrii Vynohradov. */

import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
  type RefObject,
} from 'react';
import { defaultRangeExtractor, useVirtualizer } from '@tanstack/react-virtual';
import { insets, pct, px, type UiStyleSpec } from '@kgx/ir';
import { composeStyles } from '../styles/sheet.js';
import { Box } from '../primitives/elements.js';

export interface VirtualSectionsProps<T> {
  readonly items: readonly T[];
  readonly getKey: (item: T) => string;
  /** Estimated height of a section laid out in `columns` grid columns. */
  readonly estimateHeight: (item: T, columns: number) => number;
  readonly renderSection: (item: T) => ReactNode;
  readonly scrollRef: RefObject<HTMLElement | null>;
  /**
   * Styles a hidden element like the sections' own grid; its computed column count is passed to
   * `estimateHeight`. Without it every estimate gets one column.
   */
  readonly columnProbe?: { readonly className?: string; readonly style?: UiStyleSpec };
  /** Space below each section. */
  readonly gapPx?: number;
  /** Estimate for an index the list no longer holds. */
  readonly fallbackHeight?: number;
}

/**
 * Windows whole sections of a long scrolling page (DOM only), so each section keeps its own grid
 * and drag scope. A section that holds focus or a drag stays mounted while scrolled away.
 */
export function VirtualSections<T>({
  items,
  getKey,
  estimateHeight,
  renderSection,
  scrollRef,
  columnProbe,
  gapPx = 0,
  fallbackHeight = 137,
}: VirtualSectionsProps<T>) {
  const containerRef = useRef<HTMLDivElement>(null);
  const probeRef = useRef<HTMLDivElement>(null);
  const [scrollMargin, setScrollMargin] = useState(0);
  const [columns, setColumns] = useState(1);
  const [retainedKey, setRetainedKey] = useState<string | null>(null);
  useEffect(() => {
    const container = containerRef.current;
    const scroll = scrollRef.current;
    if (!container || !scroll) return;
    const measure = () => {
      const margin =
        container.getBoundingClientRect().top -
        scroll.getBoundingClientRect().top +
        scroll.scrollTop;
      setScrollMargin((previous) => (Math.abs(previous - margin) > 0.5 ? margin : previous));
      const template = probeRef.current && getComputedStyle(probeRef.current).gridTemplateColumns;
      if (template && template !== 'none') setColumns(template.split(' ').length);
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(scroll);
    if (container.parentElement) observer.observe(container.parentElement);
    return () => observer.disconnect();
  }, [scrollRef]);
  const itemKey = useCallback(
    (index: number) => {
      const item = items[index];
      return item === undefined ? String(index) : getKey(item);
    },
    [items, getKey],
  );
  const virtualizer = useVirtualizer({
    count: items.length,
    getScrollElement: () => scrollRef.current,
    getItemKey: itemKey,
    estimateSize: (index) => {
      const item = items[index];
      return item === undefined ? fallbackHeight : estimateHeight(item, columns);
    },
    scrollMargin,
    overscan: 1,
    rangeExtractor: (range) => {
      const indexes = defaultRangeExtractor(range);
      const retained =
        retainedKey === null ? -1 : items.findIndex((item) => getKey(item) === retainedKey);
      if (retained >= 0 && !indexes.includes(retained)) indexes.push(retained);
      return indexes.sort((a, b) => a - b);
    },
  });
  useLayoutEffect(() => {
    virtualizer.measure();
  }, [columns, virtualizer]);

  return (
    <Box
      boxRef={containerRef}
      dataKind="virtual-sections"
      dataAttrs={{ 'data-section-count': String(items.length) }}
      style={{ layout: { position: 'relative', width: pct(100) } }}
      surfaceTokens={{ height: virtualizer.getTotalSize(), overflowAnchor: 'none' }}
    >
      {columnProbe && (
        <Box
          ariaHidden
          boxRef={probeRef}
          className={columnProbe.className}
          style={composeStyles(columnProbe.style, {
            layout: { position: 'absolute', width: pct(100), height: px(0) },
            pointerEvents: 'none',
          })}
          surfaceTokens={{ visibility: 'hidden' }}
        />
      )}
      {virtualizer.getVirtualItems().map((row) => {
        const item = items[row.index];
        if (item === undefined) return null;
        const key = getKey(item);
        return (
          <Box
            key={row.key}
            dataKind="virtual-section"
            dataAttrs={{ 'data-index': String(row.index) }}
            boxRef={(node) => {
              if (node instanceof Element || node === null) virtualizer.measureElement(node);
            }}
            style={{
              layout: {
                position: 'absolute',
                inset: { top: px(0), left: px(0) },
                width: pct(100),
                padding: insets(0, 0, gapPx, 0),
              },
            }}
            surfaceTokens={{
              display: 'flow-root',
              transform: `translateY(${row.start - scrollMargin}px)`,
            }}
            onFocusCapture={() => setRetainedKey(key)}
            onBlurCapture={(event) => {
              if (!event.currentTarget.contains(event.relatedTarget)) setRetainedKey(null);
            }}
            onDragStartCapture={() => setRetainedKey(key)}
            onDragEndCapture={() => setRetainedKey(null)}
          >
            {renderSection(item)}
          </Box>
        );
      })}
    </Box>
  );
}
