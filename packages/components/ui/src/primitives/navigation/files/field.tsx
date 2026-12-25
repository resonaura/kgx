/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import type { HostSurfacePointerEvent } from '@kgx/host';
import {
  colorToken,
  corners,
  insets,
  pct,
  px,
  rgba,
  SolidMaterial,
  type UiStyleSpec,
} from '@kgx/ir';
import { useKeyStyle } from '../../display/shortcut.js';
import { Box, Row, Text } from '../../elements.js';
import { useKgxUi } from '../../context.js';
import { composeStyles } from '../../../styles/sheet.js';
import type { View } from './entry.js';
import type { FileItem } from './model.js';
import { FileIcon } from './preview.js';

/** Where an entry lies in the field, in its own points. */
export interface Place {
  readonly item: FileItem;
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

interface Point {
  readonly x: number;
  readonly y: number;
}

/** What the pointer does since it went down. */
type Act =
  | { readonly type: 'press'; readonly from: Point; readonly item?: FileItem }
  | { readonly type: 'band'; readonly from: Point; readonly to: Point; readonly kept: string[] }
  | {
      readonly type: 'drag';
      readonly ids: readonly string[];
      readonly lead: FileItem;
      readonly at: Point;
      readonly over: string | null;
    };

/** The pointer moves so far before a press becomes a drag. */
const SLOP = 5;

const holds = (place: Place, { x, y }: Point): boolean =>
  x >= place.x && x < place.x + place.width && y >= place.y && y < place.y + place.height;

const touches = (place: Place, a: Point, b: Point): boolean =>
  place.x < Math.max(a.x, b.x) &&
  place.x + place.width > Math.min(a.x, b.x) &&
  place.y < Math.max(a.y, b.y) &&
  place.y + place.height > Math.min(a.y, b.y);

/**
 * The ground that entries lie on. A drag that begins beside them draws a band around some; one that
 * begins on an entry takes what is chosen to a folder. Places are counted and not measured, so that
 * this is the same in every renderer.
 */
export function Field({
  view,
  places,
  style,
  children,
}: {
  readonly view: View;
  readonly places: readonly Place[];
  readonly style?: UiStyleSpec;
  readonly children: React.ReactNode;
}): React.ReactElement {
  const ctx = useKgxUi();
  const command = useKeyStyle() === 'command';
  const [act, show] = React.useState<Act | null>(null);
  const now = React.useRef<Act | null>(null);
  const set = (next: Act | null): void => {
    const [was, is] = [now.current?.type === 'drag', next?.type === 'drag'];
    now.current = next;
    show(next?.type === 'press' ? null : next);
    if (was !== is) view.onDragChange?.(is);
  };
  const inField = (event: HostSurfacePointerEvent): Point => ({
    x: event.clientX - event.rect.left,
    y: event.clientY - event.rect.top,
  });
  const copies = (event: HostSurfacePointerEvent): boolean =>
    (command ? event.altKey : event.ctrlKey) === true;

  const move = (event: HostSurfacePointerEvent): void => {
    const state = now.current;
    if (!state) return;
    // The button may have gone up where nobody told of it.
    if (event.buttons === 0) return set(null);
    const at = inField(event);
    if (state.type === 'press') {
      if (Math.hypot(at.x - state.from.x, at.y - state.from.y) < SLOP) return;
      event.setPointerCapture();
      const { item, from } = state;
      if (!item) {
        const more = event.shiftKey === true || event.metaKey === true || event.ctrlKey === true;
        set({ type: 'band', from, to: at, kept: more ? [...view.selected] : [] });
        return;
      }
      if (!view.onDropItems) return set(null);
      const ids = view.selected.includes(item.id) ? view.selected : [item.id];
      if (ids.length === 1) view.onSelectedChange(ids, item.id);
      const client = { x: event.clientX, y: event.clientY };
      set({ type: 'drag', ids, lead: item, at: client, over: null });
      return;
    }
    if (state.type === 'band') {
      const { from, kept } = state;
      const hit = places.flatMap((place) => (touches(place, from, at) ? [place.item.id] : []));
      const ids = [...new Set([...kept, ...hit])];
      if (ids.join('\n') !== view.selected.join('\n'))
        view.onSelectedChange(ids, ids.at(-1) ?? null);
      set({ ...state, to: at });
      return;
    }
    const under = places.find((place) => holds(place, at))?.item;
    const client = { x: event.clientX, y: event.clientY };
    const inside = under?.children && !state.ids.includes(under.id) ? under.id : null;
    set({
      ...state,
      at: client,
      over: inside ?? view.dropAt?.(client.x, client.y) ?? null,
    });
  };

  const up = (event: HostSurfacePointerEvent): void => {
    const state = now.current;
    set(null);
    if (!state) return;
    if (state.type === 'press') {
      if (!state.item && event.shiftKey !== true && event.metaKey !== true)
        view.onSelectedChange([], null);
      return;
    }
    view.dragged.current = true;
    // The click that comes with the release is not one on the entry.
    setTimeout(() => {
      view.dragged.current = false;
    });
    if (state.type === 'drag' && state.over !== null)
      view.onDropItems?.(state.ids, state.over, copies(event));
  };

  const band = act?.type === 'band' ? act : null;
  const drag = act?.type === 'drag' ? act : null;
  const target = drag && places.find(({ item }) => item.id === drag.over);
  const ghost = drag && (
    <Box
      ariaHidden
      style={{
        layout: {
          position: 'fixed',
          inset: { left: px(drag.at.x + 10), top: px(drag.at.y + 6) },
          zIndex: 730,
        },
        pointerEvents: 'none',
        opacity: 0.85,
      }}
    >
      <Row gapPx={6}>
        <FileIcon item={drag.lead} size={32} />
        {drag.ids.length > 1 && (
          <Box
            style={{
              layout: { padding: insets(1, 7) },
              corners: corners(9, 'round'),
              material: new SolidMaterial(colorToken('hueRed')),
            }}
          >
            <Text size={11} weight={600} style={{ typography: { color: rgba(255, 255, 255) } }}>
              {String(drag.ids.length)}
            </Text>
          </Box>
        )}
      </Row>
    </Box>
  );
  return (
    <Box
      onPointerDownEvent={(event) => {
        if (event.button !== 0 || event.pointerType === 'touch') return;
        const from = inField(event);
        view.order.current = places.map(({ item }) => item.id);
        view.held.current = {
          range: event.shiftKey === true,
          toggle: event.metaKey === true || event.ctrlKey === true,
        };
        set({ type: 'press', from, item: places.find((place) => holds(place, from))?.item });
      }}
      onPointerMoveEvent={move}
      onPointerUpEvent={up}
      onPointerCancel={() => set(null)}
      style={composeStyles({ layout: { position: 'relative', width: pct(100) } }, style)}
    >
      {children}
      {target && <Frame place={target} color={colorToken('accent')} />}
      {band && (
        <Frame
          place={{
            x: Math.min(band.from.x, band.to.x),
            y: Math.min(band.from.y, band.to.y),
            width: Math.abs(band.from.x - band.to.x),
            height: Math.abs(band.from.y - band.to.y),
          }}
          color={colorToken('textSecondary')}
          fill
        />
      )}
      {ghost && (ctx.portal ? ctx.portal(ghost) : ghost)}
    </Box>
  );
}

function Frame({
  place: { x, y, width, height },
  color,
  fill = false,
}: {
  readonly place: Omit<Place, 'item'>;
  readonly color: ReturnType<typeof colorToken>;
  readonly fill?: boolean;
}): React.ReactElement {
  return (
    <Box
      ariaHidden
      dataKind={fill ? 'file-band' : 'file-target'}
      style={{
        layout: {
          position: 'absolute',
          inset: { left: px(x), top: px(y) },
          width: px(width),
          height: px(height),
        },
        pointerEvents: 'none',
        corners: corners(fill ? 2 : 7),
        border: { width: fill ? 1 : 2, style: 'solid', color },
        ...(fill ? { material: new SolidMaterial(colorToken('textSecondary', 0.16)) } : {}),
      }}
    />
  );
}
