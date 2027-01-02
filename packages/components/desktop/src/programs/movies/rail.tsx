/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import type { KgxScrollHandle } from '@kgx/host';
import { corners, insets, pct, px, rgba, SolidMaterial } from '@kgx/ir';
import {
  Box,
  KgxIcon,
  Pressable,
  Row,
  ScrollShadow,
  Stack,
  Text,
  virtualRange,
  type ScrollShadowVisibility,
} from '@kgx/ui';
import { CINEMA_HAIRLINE, CINEMA_INK, CINEMA_MUTED, MovieCard } from './cards.js';
import type { CinemaLanguageCode, MovieItem } from './types.js';

const SCROLL_STEP_PX = 560;
const CARD_GAP_PX = 18;
const DEFAULT_RAIL_WIDTH = 1280;

function NavArrowButton({
  direction,
  enabled,
  onPress,
}: {
  readonly direction: 'left' | 'right';
  readonly enabled: boolean;
  readonly onPress: () => void;
}): React.ReactElement {
  return (
    <Pressable
      ariaLabel={direction === 'left' ? 'Scroll row left' : 'Scroll row right'}
      disabled={!enabled}
      onActivate={onPress}
      style={{
        layout: {
          width: px(30),
          height: px(30),
          alignItems: 'center',
          justifyContent: 'center',
          flexShrink: 0,
        },
        corners: corners(15, 'round'),
        opacity: enabled ? 1 : 0.3,
        material: new SolidMaterial(rgba(255, 255, 255, 0.06)),
        border: { width: 1, style: 'solid', color: CINEMA_HAIRLINE },
        transitionMs: 160,
        states: {
          hover: enabled
            ? {
                material: new SolidMaterial(rgba(255, 255, 255, 0.14)),
                border: { width: 1, style: 'solid', color: rgba(255, 255, 255, 0.24) },
              }
            : undefined,
        },
      }}
    >
      <KgxIcon
        name={direction === 'left' ? 'chevron-left' : 'chevron-right'}
        size={15}
        color={CINEMA_INK}
      />
    </Pressable>
  );
}

/**
 * Horizontally virtualized Cinema shelf built on `@kgx/ui`'s `ScrollShadow` and `virtualRange`.
 * Only cards inside the visible rail width (+2 card overscan per side) are mounted; `scrollLeft`
 * updates are quantized per card stride to eliminate per-pixel React re-renders while scrolling.
 */
export const CinemaRail = React.memo(function CinemaRail({
  id,
  title,
  reason,
  items,
  variant = 'poster',
  artworkLangs = [],
  preferExternalMetadata = true,
  onOpen,
}: {
  readonly id: string;
  readonly title: string;
  readonly reason?: string;
  readonly items: readonly MovieItem[];
  readonly variant?: 'poster' | 'landscape';
  readonly index?: number;
  readonly artworkLangs?: readonly CinemaLanguageCode[];
  readonly preferExternalMetadata?: boolean;
  readonly onOpen: (item: MovieItem) => void;
}): React.ReactElement | null {
  const scrollRef = React.useRef<KgxScrollHandle | null>(null);
  const [railWidth, setRailWidth] = React.useState(DEFAULT_RAIL_WIDTH);
  const [offsetBucket, setOffsetBucket] = React.useState(0);
  const [edges, setEdges] = React.useState<{ readonly left: boolean; readonly right: boolean }>({
    left: false,
    right: items.length > (variant === 'landscape' ? 3 : 4),
  });

  const isWide = variant === 'landscape';
  const cardWidth = isWide ? 284 : 176;
  const stride = cardWidth + CARD_GAP_PX;
  const railHeight = isWide ? 248 : 348;
  const totalWidth = Math.max(0, items.length * stride - CARD_GAP_PX) + 22;

  const [first, last] = virtualRange({
    count: items.length,
    offset: offsetBucket * stride,
    viewport: railWidth,
    stride,
    overscan: 2,
  });

  const handleVisibility = React.useCallback((vis: ScrollShadowVisibility) => {
    const left = vis === 'left' || vis === 'both';
    const right = vis === 'right' || vis === 'both';
    setEdges((prev) => (prev.left === left && prev.right === right ? prev : { left, right }));
  }, []);

  const syncEdges = React.useCallback(() => {
    const node = scrollRef.current;
    if (!node) return;
    const nextBucket = Math.max(0, Math.floor(node.scrollLeft / stride));
    setOffsetBucket((prev) => (prev === nextBucket ? prev : nextBucket));
    const max = node.scrollWidth - node.clientWidth;
    if (max <= 2) {
      setEdges((prev) => (prev.left || prev.right ? { left: false, right: false } : prev));
      return;
    }
    const left = node.scrollLeft > 8;
    const right = node.scrollLeft < max - 8;
    setEdges((prev) => (prev.left === left && prev.right === right ? prev : { left, right }));
  }, [stride]);

  React.useEffect(() => {
    setOffsetBucket(0);
    setEdges({
      left: false,
      right: items.length > (isWide ? 3 : 4),
    });
    const timer = setTimeout(syncEdges, 120);
    return () => clearTimeout(timer);
  }, [items.length, isWide, syncEdges]);

  const scrollBy = React.useCallback(
    (delta: number) => {
      const node = scrollRef.current;
      if (!node) return;
      const max = Math.max(0, node.scrollWidth - node.clientWidth);
      const next = Math.max(
        0,
        Math.min(max > 0 ? max : node.scrollLeft + delta, node.scrollLeft + delta),
      );
      node.scrollTo({ left: next, behavior: 'smooth' });
    },
    [],
  );

  if (items.length === 0) return null;

  const visibleItems = last >= first ? items.slice(first, last + 1) : [];

  return (
    <Stack gapPx={14} style={{ layout: { width: pct(100) } }}>
      <Row
        justify="between"
        align="end"
        gapPx={12}
        style={{ layout: { width: pct(100), height: px(48), padding: insets(0, 2) } }}
      >
        <Stack gapPx={3} style={{ layout: { minWidth: px(0) } }}>
          <Text size={19} weight={700} style={{ typography: { color: CINEMA_INK } }}>
            {title}
          </Text>
          {reason && (
            <Text size={12} style={{ typography: { color: CINEMA_MUTED, truncate: true } }}>
              {reason}
            </Text>
          )}
        </Stack>

        {(edges.left || edges.right || items.length > 4) && (
          <Row gapPx={6} align="center" style={{ layout: { flexShrink: 0 } }}>
            <NavArrowButton
              direction="left"
              enabled={edges.left}
              onPress={() => scrollBy(-SCROLL_STEP_PX)}
            />
            <NavArrowButton
              direction="right"
              enabled={edges.right}
              onPress={() => scrollBy(SCROLL_STEP_PX)}
            />
          </Row>
        )}
      </Row>

      <Box
        onLayout={({ width }) => {
          if (width > 0) {
            const rounded = Math.round(width / 64) * 64;
            setRailWidth((prev) => (prev === rounded ? prev : rounded));
          }
        }}
        style={{ layout: { width: pct(100) } }}
      >
        <ScrollShadow
          scrollId={`cinema-rail-${id}`}
          scrollRef={scrollRef}
          orientation="horizontal"
          variant="fade"
          size={56}
          hideScrollBar
          onScroll={syncEdges}
          onVisibilityChange={handleVisibility}
          style={{ layout: { width: pct(100) } }}
        >
          <Box
            dataAttrs={{ 'data-total': String(items.length), 'data-rendered': String(visibleItems.length) }}
            style={{
              layout: {
                position: 'relative',
                width: px(totalWidth),
                height: px(railHeight),
                flexShrink: 0,
              },
            }}
          >
            {visibleItems.map((item, idx) => {
              const cardIdx = first + idx;
              return (
                <Box
                  key={`${id}-${item.imdbId}`}
                  style={{
                    layout: {
                      position: 'absolute',
                      inset: { top: px(6), left: px(2 + cardIdx * stride) },
                      width: px(cardWidth),
                    },
                  }}
                >
                  <MovieCard
                    item={item}
                    variant={variant}
                    artworkLangs={artworkLangs}
                    preferExternalMetadata={preferExternalMetadata}
                    onOpen={onOpen}
                  />
                </Box>
              );
            })}
          </Box>
        </ScrollShadow>
      </Box>
    </Stack>
  );
});
