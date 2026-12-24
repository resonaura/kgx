/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { Children, useEffect, useMemo, useRef, type ReactNode } from 'react';
import { Animated, type HostInstance, type NativeScrollEvent, type ViewProps } from 'react-native';
import {
  assignRef,
  resolveOverscroll,
  resolveScrollShadowEdges,
  type HostScrollViewProps,
  type KgxScrollHandle,
  type KgxScrollIntoViewOptions,
  type KgxScrollToOptions,
  type RenderContext,
} from '@kgx/host';
import { nativeRole } from './accessibility.js';
import { ScrollSurfaceContext, type ScrollSurface } from './layout/sticky.js';
import { useNativePorts } from './ports.js';
import { nativeStyle, splitContent, splitInherited } from './style.js';
import { TextScope, useShrink, ViewChildren } from './text.js';

interface Metrics {
  x: number;
  y: number;
  width: number;
  height: number;
  contentWidth: number;
  contentHeight: number;
}

interface ScrollNode {
  scrollTo(options: { x: number; y: number; animated: boolean }): void;
  getInnerViewRef?(): HostInstance | null;
}
type Measurable = Pick<HostInstance, 'measureLayout'>;

const isMeasurable = (value: unknown): value is Measurable =>
  typeof value === 'object' &&
  value !== null &&
  'measureLayout' in value &&
  typeof value.measureLayout === 'function';

/**
 * A scroll view of React Native takes all the room there is, and a sideways one takes it in height.
 * A box that scrolls in a browser is as high as what is in it, unless its style says to grow.
 */
const TAKES_NO_MORE = { flexGrow: 0 } as const;

/** The platform's scroll view behind the handle that KGX components already drive elsewhere. */
export class NativeScrollHandle implements KgxScrollHandle {
  readonly metrics: Metrics = {
    x: 0,
    y: 0,
    width: 0,
    height: 0,
    contentWidth: 0,
    contentHeight: 0,
  };
  node: ScrollNode | null = null;
  reducedMotion = false;

  get scrollLeft() {
    return this.metrics.x;
  }
  get scrollTop() {
    return this.metrics.y;
  }
  get clientWidth() {
    return this.metrics.width;
  }
  get clientHeight() {
    return this.metrics.height;
  }
  get scrollWidth() {
    return Math.max(this.metrics.contentWidth, this.metrics.width);
  }
  get scrollHeight() {
    return Math.max(this.metrics.contentHeight, this.metrics.height);
  }

  scrollTo(optionsOrLeft: KgxScrollToOptions | number, topArgument?: number): void {
    const options: KgxScrollToOptions =
      typeof optionsOrLeft === 'number'
        ? { left: optionsOrLeft, top: topArgument ?? 0 }
        : optionsOrLeft;
    const clamp = (value: number, max: number) => Math.min(Math.max(0, value), Math.max(0, max));
    const x = clamp(options.left ?? this.metrics.x, this.scrollWidth - this.clientWidth);
    const y = clamp(options.top ?? this.metrics.y, this.scrollHeight - this.clientHeight);
    const animated = options.behavior === 'smooth' && !this.reducedMotion;
    this.node?.scrollTo({ x, y, animated });
    // Native events confirm an animated scroll as it runs. A jump is readable at once.
    if (!animated) Object.assign(this.metrics, { x, y });
  }

  scrollElementIntoView(target: unknown, options: KgxScrollIntoViewOptions = {}): boolean {
    const content = this.node?.getInnerViewRef?.();
    if (!content || !isMeasurable(target)) return false;
    const { axis = 'x', align = 'center', behavior } = options;
    target.measureLayout(content, (left, top, width, height) => {
      const horizontal = axis === 'x';
      const start = horizontal ? left : top;
      const length = horizontal ? width : height;
      const visible = horizontal ? this.metrics.x : this.metrics.y;
      const extent = horizontal ? this.metrics.width : this.metrics.height;
      if (start >= visible && start + length <= visible + extent) return;
      const nearest = start < visible ? start : start + length - extent;
      const next = align === 'center' ? start - (extent - length) / 2 : nearest;
      this.scrollTo({ ...(horizontal ? { left: next } : { top: next }), behavior });
    });
    return true;
  }
}

export function NativeScrollView({
  props,
  around,
  context,
}: {
  readonly props: HostScrollViewProps;
  /** What the box that scrolls is besides that: how it reads, which keys it hears. */
  readonly around?: ViewProps;
  readonly context: RenderContext;
}): ReactNode {
  const { onScroll, scrollRef } = props;
  const handle = useMemo(() => new NativeScrollHandle(), []);
  const { reducedMotion } = context.viewport;
  handle.reducedMotion = reducedMotion;
  useEffect(() => {
    assignRef(scrollRef, handle);
    return () => assignRef(scrollRef, null);
  }, [scrollRef, handle]);

  const horizontal = props.orientation === 'horizontal';
  const { ScrollFade } = useNativePorts();
  const { shadowSizePx: fade = 0 } = props;
  const ends = resolveScrollShadowEdges(horizontal ? 'horizontal' : 'vertical', props.edges);
  const surface = useMemo<ScrollSurface>(
    () => ({
      horizontal,
      offset: new Animated.Value(0),
      content: () => handle.node?.getInnerViewRef?.() ?? null,
      canPan: () =>
        horizontal
          ? handle.scrollWidth > handle.clientWidth + 1
          : handle.scrollHeight > handle.clientHeight + 1,
    }),
    [handle, horizontal],
  );
  const { box, text } = splitInherited(nativeStyle(props.style, context));
  const { frame, content } = splitContent(box);
  const shrink = useShrink(props.style, box);
  // Both platforms have edge physics that readers know. KGX only says whether they run.
  const bounces =
    resolveOverscroll(props.overscroll, context.overscroll, {
      reducedMotion,
      behavior: props.overscrollBehavior,
    }) !== false;
  const report = useRef<(event: NativeScrollEvent) => void>(undefined);
  report.current = ({ contentOffset, layoutMeasurement, contentSize }) => {
    // iOS reports the bounce as an offset past the edge. Components read positions.
    const limit = (value: number, extent: number, viewport: number) =>
      Math.min(Math.max(0, value), Math.max(0, extent - viewport));
    Object.assign(handle.metrics, {
      x: limit(contentOffset.x, contentSize.width, layoutMeasurement.width),
      y: limit(contentOffset.y, contentSize.height, layoutMeasurement.height),
      width: layoutMeasurement.width,
      height: layoutMeasurement.height,
      contentWidth: contentSize.width,
      contentHeight: contentSize.height,
    });
    onScroll?.();
  };
  const follow = useMemo(
    () =>
      Animated.event<NativeScrollEvent>(
        [{ nativeEvent: { contentOffset: { [horizontal ? 'x' : 'y']: surface.offset } } }],
        {
          useNativeDriver: true,
          listener: ({ nativeEvent }) => report.current?.(nativeEvent),
        },
      ),
    [horizontal, surface],
  );
  const indicator = !(props.hideScrollBar || props.scrollbarVisibility === 'hidden');

  return (
    <Animated.ScrollView
      ref={(node: ScrollNode | null) => {
        handle.node = node;
      }}
      nativeID={props.id}
      role={nativeRole(props.role)}
      aria-label={props.ariaLabel}
      {...around}
      horizontal={horizontal}
      bounces={bounces}
      overScrollMode={bounces ? 'auto' : 'never'}
      directionalLockEnabled={props.scrollPolicy !== 'both' && props.scrollPolicy !== 'free'}
      nestedScrollEnabled={props.overscrollBehavior !== 'none'}
      showsHorizontalScrollIndicator={horizontal && indicator}
      showsVerticalScrollIndicator={!horizontal && indicator}
      keyboardShouldPersistTaps="handled"
      scrollEventThrottle={16}
      onScroll={follow}
      onLayout={(event) => {
        const { width, height } = event.nativeEvent.layout;
        handle.metrics.width = width;
        handle.metrics.height = height;
        around?.onLayout?.(event);
      }}
      onContentSizeChange={(width, height) => {
        handle.metrics.contentWidth = width;
        handle.metrics.contentHeight = height;
      }}
      style={[TAKES_NO_MORE, frame, shrink, props.hidden ? { display: 'none' } : undefined]}
      contentContainerStyle={[
        // A single child of a sideways scroller fills the viewport, as it does on the web.
        horizontal
          ? {
              minWidth: '100%',
              flexDirection: Children.count(props.children) > 1 ? 'row' : 'column',
            }
          : undefined,
        content,
      ]}
    >
      <TextScope style={text}>
        <ScrollSurfaceContext.Provider value={surface}>
          <ViewChildren context={context}>{props.children}</ViewChildren>
          {ScrollFade && fade > 0 && (
            <ScrollFade
              size={fade}
              atStart={ends.start}
              atEnd={ends.end}
              style={{ position: 'absolute', width: 0, height: 0 }}
            />
          )}
        </ScrollSurfaceContext.Provider>
      </TextScope>
    </Animated.ScrollView>
  );
}
