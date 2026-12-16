/* SPDX-License-Identifier: Apache-2.0. */
import * as React from 'react';
import { pct, type UiStyleSpec } from '@kgx/ir';
import type { HostMotionLayerHandle, HostSurfacePointerEvent } from '@kgx/host';
import { composeStyles } from '../../../../styles/sheet.js';
import type { CalendarDate } from '../../../date/model.js';
import { useKgxUi } from '../../../context.js';
import { Box } from '../../../elements.js';
import { useWindowSlideSpring } from './drag.js';
import { useAgendaContext } from './types.js';

const INITIAL_TRACK_LAYER = { left: 0 } as const;
const INITIAL_SLIDE_LAYER = { x: 0, opacity: 1 } as const;

export function AgendaDaysTrack({
  children,
  mode,
  onLayoutWidth,
  pointerHandlers,
  style,
  dataSlot = 'agenda-days',
}: {
  readonly children: React.ReactNode;
  readonly mode?: 'allday';
  readonly onLayoutWidth?: (width: number) => void;
  readonly pointerHandlers?: {
    readonly attachWheelElement?: (node: unknown) => void;
    readonly onPointerDownEvent?: (ev: HostSurfacePointerEvent) => void;
    readonly onPointerMoveEvent?: (ev: HostSurfacePointerEvent) => void;
    readonly onPointerUpEvent?: (ev: HostSurfacePointerEvent) => void;
    readonly onPointerCancel?: () => void;
  };
  readonly style?: UiStyleSpec;
  readonly dataSlot?: string;
}): React.ReactElement {
  const ag = useAgendaContext();
  const { viewport } = useKgxUi();
  const trackRef = React.useRef<HostMotionLayerHandle | null>(null);
  const trackWidthPct = ag?.swipeTrackWidthPct ?? 100;
  const daysViewportWidth = ag?.daysViewportWidth ?? 0;
  const visibleCount = ag?.visibleDays.length ?? 0;
  const renderedCount = ag?.renderedDays.length ?? 0;
  const trackWidthLength =
    daysViewportWidth > 0 && visibleCount > 0 && renderedCount > 0
      ? ({ unit: 'px', value: (renderedCount / visibleCount) * daysViewportWidth } as const)
      : pct(trackWidthPct);
  const registerTrack = ag?.registerSwipeTrack;
  const navDirection = ag?.navDirection ?? 0;
  const startDate = ag?.visibleDays[0];
  const windowKey = startDate?.toString() ?? 'none';

  const prevStartRef = React.useRef<CalendarDate | undefined>(startDate);
  const diffDays = React.useMemo(() => {
    const prev = prevStartRef.current;
    if (!prev || !startDate) return 0;
    const prevMs = Date.UTC(prev.year, prev.month - 1, prev.day);
    const nextMs = Date.UTC(startDate.year, startDate.month - 1, startDate.day);
    return Math.round((nextMs - prevMs) / 86_400_000);
  }, [startDate]);

  React.useLayoutEffect(() => {
    prevStartRef.current = startDate;
  }, [startDate]);

  React.useEffect(() => {
    if (!registerTrack) return undefined;
    return registerTrack(trackRef.current, mode);
  }, [registerTrack, mode]);

  const swipeBuffer = ag?.swipeBuffer ?? 0;
  const carouselHandled =
    (ag?.allowsSwipe ?? true) &&
    swipeBuffer > 0 &&
    diffDays !== 0 &&
    Math.abs(diffDays) <= swipeBuffer;

  const slideRef = useWindowSlideSpring(
    windowKey,
    carouselHandled ? 0 : navDirection,
    viewport.reducedMotion,
    {
      distancePx: 84,
      fromOpacity: 0.15,
    },
  );

  const viewportElRef = React.useRef<Element | null>(null);
  const attachViewportNode = React.useCallback(
    (node: unknown) => {
      viewportElRef.current =
        typeof Element !== 'undefined' && node instanceof Element ? node : null;
      pointerHandlers?.attachWheelElement?.(node);
    },
    [pointerHandlers],
  );

  return (
    <Box
      boxRef={attachViewportNode}
      onScroll={() => {
        const el = viewportElRef.current;
        if (el && el.scrollLeft !== 0) {
          el.scrollLeft = 0;
        }
      }}
      onLayout={onLayoutWidth ? (size) => onLayoutWidth(size.width) : undefined}
      onPointerDownEvent={pointerHandlers?.onPointerDownEvent}
      onPointerMoveEvent={pointerHandlers?.onPointerMoveEvent}
      onPointerUpEvent={pointerHandlers?.onPointerUpEvent}
      onPointerCancel={pointerHandlers?.onPointerCancel}
      dataAttrs={{ slot: dataSlot }}
      style={composeStyles(
        {
          layout: {
            display: 'flex',
            direction: 'row',
            flexGrow: 1,
            minWidth: { unit: 'px', value: 0 },
            overflowX: 'hidden',
          },
        },
        style,
      )}
    >
      <Box
        motionLayerRef={trackRef}
        motionLayer={INITIAL_TRACK_LAYER}
        dataAttrs={{ slot: `${dataSlot}-track` }}
        style={{
          layout: {
            display: 'flex',
            direction: 'row',
            flexShrink: 0,
            width: trackWidthLength,
            position: 'relative',
          },
        }}
      >
        <Box
          motionLayerRef={slideRef}
          motionLayer={INITIAL_SLIDE_LAYER}
          style={{
            layout: {
              display: 'flex',
              direction: 'row',
              width: pct(100),
              flexShrink: 0,
              position: 'relative',
            },
          }}
        >
          {children}
        </Box>
      </Box>
    </Box>
  );
}
