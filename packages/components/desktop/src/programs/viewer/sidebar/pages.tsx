/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import type { HostSurfacePointerEvent } from '@kgx/host';
import { colorToken, corners, insets, pct, px, SolidMaterial, transparentColor } from '@kgx/ir';
import { Box, Pressable, Row, Stack, Text } from '@kgx/ui';
import { useTranslation } from '../../../locale/i18n.js';
import { Strip } from '../../media/strip.js';
import { PdfPageThumb } from '../../media/thumbnails.js';
import { effectivePageSize } from '../pdf/types.js';
import { Heading, MiniButton, type PartProps } from './parts.js';

interface Pull {
  readonly from: number;
  readonly y: number;
  readonly by: number;
  readonly pulled: boolean;
}

/** Where a page comes to stand when it is let go this far from its place. */
export function placeFor(heights: readonly number[], from: number, by: number): number {
  let to = from;
  let left = Math.abs(by);
  const step = by < 0 ? -1 : 1;
  for (let next = from + step; next >= 0 && next < heights.length; next += step) {
    const height = heights[next] ?? 0;
    if (left < height / 2) break;
    left -= height;
    to = next;
  }
  return to;
}

/** The pages of a document, small. They are put in another order by hand. */
export function PageStrip({ session, state }: PartProps): React.ReactElement {
  const t = useTranslation();
  const pages = state.pdf?.pages;
  const pageHeights = React.useMemo(
    () =>
      (pages ?? []).map((page) => {
        const { width, height } = effectivePageSize(page);
        return Math.round((height * 118) / width) + 50;
      }),
    [pages],
  );
  /** What is pulled, how far, and whether it left its place. A frame may bring both a move and the end. */
  const hand = React.useRef<Pull | null>(null);
  const [held, setHeld] = React.useState<Pull | null>(null);
  const target = held ? placeFor(pageHeights, held.from, held.by) : -1;
  if (!state.pdf) return <></>;
  const drag = (event: HostSurfacePointerEvent): void => {
    const { current } = hand;
    if (!current) return;
    const by = event.clientY - current.y;
    // A finger that only presses moves a little too.
    if (!current.pulled && Math.abs(by) <= 5) return;
    hand.current = { ...current, by, pulled: true };
    setHeld(hand.current);
  };
  const release = (): void => {
    const { current } = hand;
    if (!current?.pulled) {
      hand.current = null;
      return;
    }
    const to = placeFor(pageHeights, current.from, current.by);
    if (to !== current.from) session.movePdfPage(current.from, to - current.from);
    setHeld(null);
    // The press that ends here is not a choice of the page.
    setTimeout(() => {
      hand.current = null;
    }, 0);
  };
  return (
    <Stack gapPx={0} style={{ layout: { flexGrow: 1, minHeight: px(0) } }}>
      <Heading
        actions={
          <MiniButton
            label={t('Insert blank page')}
            icon="plus"
            onPress={() => session.insertBlankPage()}
          />
        }
      >
        {t('PAGES ({count})', { count: state.pdf.pages.length })}
      </Heading>
      <Strip heights={pageHeights} shown={state.pageIndex}>
        {(index) => {
          const page = state.pdf?.pages[index];
          if (!page) return null;
          const active = index === state.pageIndex;
          return (
            <Box
              onPointerDownEvent={(event) => {
                hand.current = { from: index, y: event.clientY, by: 0, pulled: false };
              }}
              onPointerMoveEvent={drag}
              onPointerUpEvent={release}
              onPointerCancel={() => {
                hand.current = null;
                setHeld(null);
              }}
              style={{
                layout: {
                  padding: insets(0, 12),
                  position: 'relative',
                  ...(held?.from === index ? { inset: { top: px(held.by) }, zIndex: 3 } : {}),
                },
                opacity: held?.from === index ? 0.8 : 1,
              }}
            >
              {held && target === index && target !== held.from && (
                <Box
                  style={{
                    layout: {
                      position: 'absolute',
                      inset: {
                        left: px(12),
                        right: px(12),
                        ...(target < held.from ? { top: px(-3) } : { bottom: px(-3) }),
                      },
                      height: px(3),
                    },
                    corners: corners(2, 'round'),
                    material: new SolidMaterial(colorToken('accent')),
                  }}
                />
              )}
              <Pressable
                ariaLabel={t('Page {page}', { page: index + 1 })}
                ariaPressed={active}
                onActivate={() => {
                  if (!hand.current?.pulled) session.goPage(index);
                }}
                style={{
                  layout: {
                    display: 'flex',
                    direction: 'column',
                    alignItems: 'center',
                    gap: px(5),
                    padding: insets(6),
                    width: pct(100),
                  },
                  corners: corners(10, 'round'),
                  material: new SolidMaterial(
                    active ? colorToken('selectionHighlight') : transparentColor,
                  ),
                  border: {
                    width: active ? 1.5 : 0,
                    style: 'solid',
                    color: active ? colorToken('accent') : transparentColor,
                  },
                }}
              >
                <PdfPageThumb page={page} width={118} />
                <Row justify="between" align="center" style={{ layout: { width: px(118) } }}>
                  <Text
                    size={11}
                    weight={active ? 700 : 500}
                    tone={active ? 'primary' : 'secondary'}
                  >
                    {index + 1}
                  </Text>
                </Row>
              </Pressable>
              {active && (
                <Row
                  gapPx={3}
                  style={{
                    layout: { position: 'absolute', inset: { right: px(24), bottom: px(5) } },
                  }}
                >
                  <MiniButton
                    label={t('Move page up')}
                    icon="arrow-up"
                    disabled={index === 0}
                    onPress={() => session.movePdfPage(index, -1)}
                  />
                  <MiniButton
                    label={t('Move page down')}
                    icon="arrow-down"
                    disabled={index === (state.pdf?.pages.length ?? 1) - 1}
                    onPress={() => session.movePdfPage(index, 1)}
                  />
                  <MiniButton
                    label={t('Delete page')}
                    icon="trash"
                    disabled={(state.pdf?.pages.length ?? 0) <= 1}
                    onPress={() => session.deletePdfPage(index)}
                  />
                </Row>
              )}
            </Box>
          );
        }}
      </Strip>
    </Stack>
  );
}
