/* SPDX-License-Identifier: Apache-2.0. */
import * as React from 'react';
import {
  computeScrollShadowTargets,
  resolveScrollShadowEdges,
  type ScrollShadowEdge,
} from '@kgx/host';
import { px, type UiStyleSpec } from '@kgx/ir';
import { useKgxUi } from '../context.js';
import { ProgressiveBlur, ScrollView } from '../media.js';
import type { ScrollMetrics } from '../scroll/style-split.js';

export type ScrollShadowVisibility = 'auto' | 'top' | 'bottom' | 'left' | 'right' | 'both' | 'none';

export interface ScrollShadowProps {
  readonly id?: string;
  readonly scrollId?: string;
  readonly scrollRef?: React.Ref<unknown>;
  readonly onScroll?: () => void;
  readonly orientation?: 'vertical' | 'horizontal';
  /** Unsupported backdrop filters fall back to the host fade mask. */
  readonly variant?: 'fade' | 'blur';
  /** Also fade the content into the underlying surface when using blur. */
  readonly fade?: boolean;
  readonly maxRadius?: number;
  readonly edges?: readonly ScrollShadowEdge[];
  readonly size?: number;
  readonly offset?: number;
  readonly hideScrollBar?: boolean;
  readonly isEnabled?: boolean;
  readonly visibility?: ScrollShadowVisibility;
  readonly onVisibilityChange?: (visibility: ScrollShadowVisibility) => void;
  readonly className?: string;
  readonly style?: UiStyleSpec;
  readonly children?: React.ReactNode;
}

function Shadows({
  metrics,
  settings,
  blur,
}: {
  metrics: ScrollMetrics;
  settings: ScrollShadowProps;
  blur: boolean;
}) {
  const {
    orientation = 'vertical',
    size = 40,
    offset = 0,
    maxRadius = 10,
    edges,
    onVisibilityChange,
    visibility = 'auto',
  } = settings;
  const { offset: position, contentSize, viewportSize } = metrics[orientation];
  const enabled = resolveScrollShadowEdges(orientation, edges);
  const margin = Math.max(0, offset);
  const { startPx, endPx } = computeScrollShadowTargets({
    offsetPx: position - margin,
    maxOffsetPx: contentSize - viewportSize - 2 * margin,
    sizePx: Math.min(size, viewportSize / (enabled.start && enabled.end ? 2 : 1)),
    startEnabled: enabled.start,
    endEnabled: enabled.end,
  });
  const horizontal = orientation === 'horizontal';
  const next =
    startPx > 0
      ? endPx > 0
        ? 'both'
        : horizontal
          ? 'left'
          : 'top'
      : endPx > 0
        ? horizontal
          ? 'right'
          : 'bottom'
        : 'none';
  const last = React.useRef<ScrollShadowVisibility>('auto');
  React.useEffect(() => {
    if (visibility !== 'auto' || !onVisibilityChange || viewportSize <= 0 || next === last.current)
      return;
    last.current = next;
    onVisibilityChange(next);
  }, [visibility, next, viewportSize, onVisibilityChange]);
  if (!blur) return null;
  if (horizontal) {
    const hLayer = (edge: 'left' | 'right', width: number) =>
      width > 0 && (
        <ProgressiveBlur
          maxRadius={maxRadius}
          edge={edge}
          style={{
            layout: {
              position: 'absolute',
              inset: { top: px(0), bottom: px(0), [edge]: px(0) },
              width: px(width),
            },
            pointerEvents: 'none',
          }}
        />
      );
    return (
      <>
        {hLayer('left', startPx)}
        {hLayer('right', endPx)}
      </>
    );
  }
  const layer = (edge: 'top' | 'bottom', height: number) =>
    height > 0 && (
      <ProgressiveBlur
        maxRadius={maxRadius}
        edge={edge}
        style={{
          layout: {
            position: 'absolute',
            inset: { left: px(0), right: px(0), [edge]: px(0) },
            height: px(height),
          },
          pointerEvents: 'none',
        }}
      />
    );
  return (
    <>
      {layer('top', startPx)}
      {layer('bottom', endPx)}
    </>
  );
}

/** Visibility selects the permitted edges. Shadow strength follows the measured overflow. */
export function ScrollShadow(props: ScrollShadowProps): React.ReactElement {
  const {
    id,
    scrollId,
    scrollRef,
    onScroll,
    orientation = 'vertical',
    variant = 'fade',
    size = 40,
    hideScrollBar = false,
    isEnabled = true,
    visibility = 'auto',
    className,
    style,
    children,
  } = props;
  const { viewport, contentHost } = useKgxUi();
  const allowed =
    visibility === 'none'
      ? []
      : visibility === 'both' || visibility === 'auto'
        ? props.edges
        : [visibility];
  const edges = resolveScrollShadowEdges(orientation, allowed).activeEdges;
  const active = isEnabled && size > 0 && edges.length > 0;
  const blur =
    active &&
    variant === 'blur' &&
    !viewport.reducedTransparency &&
    !!contentHost.renderProgressiveBlur;
  return (
    <ScrollView
      id={id}
      scrollId={scrollId}
      scrollRef={scrollRef}
      onScroll={onScroll}
      orientation={orientation}
      shadowSizePx={active && (!blur || props.fade) ? size : 0}
      edges={edges}
      hideScrollBar={hideScrollBar}
      className={className}
      style={style}
      renderOverlay={
        active && (blur || props.onVisibilityChange)
          ? (metrics) => <Shadows metrics={metrics} settings={{ ...props, edges }} blur={blur} />
          : undefined
      }
    >
      {children}
    </ScrollView>
  );
}
