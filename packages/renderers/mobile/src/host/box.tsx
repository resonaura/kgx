/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { Children, useLayoutEffect, useRef, useState, type ReactNode, type Ref } from 'react';
import {
  Animated,
  LayoutAnimation,
  Pressable,
  View,
  type GestureResponderEvent,
  type HostInstance,
  type LayoutChangeEvent,
  type ViewProps,
} from 'react-native';
import { fitColumns } from '@kgx/ir';
import {
  assignRef,
  mergeMotionLayerIntoStyle,
  type HostBoxProps,
  type HostSurfacePointerEvent,
  type RenderContext,
} from '@kgx/host';
import { boxAccessibility } from './accessibility.js';
import { NativeBackdrop } from './media.js';
import { PeriodicMotionBox, useImperativeMotion, type AnimatedViewStyle } from './motion.js';
import { toHostKeyEvent } from './press.js';
import { NativeScrollView } from './scroll.js';
import { gridTracks, nativeStyle, splitInherited } from './style.js';
import { TextScope, ViewChildren } from './text.js';

interface BoxViewProps {
  readonly props: HostBoxProps;
  readonly context: RenderContext;
}

let lastConfiguredTransition = '';

/** Animates the layout change that comes with a new `layoutTransition` token. */
function useLayoutTransition(token: string | undefined, reducedMotion: boolean): void {
  const previous = useRef(token);
  useLayoutEffect(() => {
    if (
      token &&
      previous.current !== undefined &&
      previous.current !== token &&
      !reducedMotion &&
      lastConfiguredTransition !== token
    ) {
      lastConfiguredTransition = token;
      LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut);
    }
    previous.current = token;
  }, [reducedMotion, token]);
}

/** A surface that follows a finger: a touch belongs to it until the finger lifts. */
function useSurfacePointer(props: HostBoxProps): {
  readonly handlers: ViewProps;
  readonly onLayout: ViewProps['onLayout'];
} {
  const node = useRef({ left: 0, top: 0, width: 0, height: 0 });
  const captured = useRef(false);
  const tracks = Boolean(
    props.onPointerDownEvent ||
    props.onPointerMoveEvent ||
    props.onPointerUpEvent ||
    props.onPointerCancel,
  );
  const { onLayout } = props;
  const measure =
    tracks || onLayout
      ? (event: LayoutChangeEvent) => {
          const { width, height } = event.nativeEvent.layout;
          node.current = { ...node.current, width, height };
          onLayout?.({ width, height });
        }
      : undefined;
  if (!tracks) return { handlers: {}, onLayout: measure };

  const toEvent = (event: GestureResponderEvent): HostSurfacePointerEvent => ({
    pointerId: Number(event.nativeEvent.identifier) || 1,
    pointerType: 'touch',
    button: 0,
    buttons: 1,
    clientX: event.nativeEvent.pageX,
    clientY: event.nativeEvent.pageY,
    rect: node.current,
    setPointerCapture: () => {
      captured.current = true;
    },
    hasPointerCapture: () => captured.current,
    releasePointerCapture: () => {
      captured.current = false;
    },
  });
  return {
    onLayout: measure,
    handlers: {
      onStartShouldSetResponder: () => true,
      onMoveShouldSetResponder: () => true,
      onResponderTerminationRequest: () => false,
      onResponderGrant: (event) => {
        captured.current = true;
        // Page coordinates stay right while the finger crosses children of the surface.
        const { pageX, pageY, locationX, locationY } = event.nativeEvent;
        node.current = { ...node.current, left: pageX - locationX, top: pageY - locationY };
        props.onPointerDown?.();
        props.onPointerDownEvent?.(toEvent(event));
      },
      onResponderMove: (event) => props.onPointerMoveEvent?.(toEvent(event)),
      onResponderRelease: (event) => {
        props.onPointerUpEvent?.(toEvent(event));
        captured.current = false;
      },
      onResponderTerminate: () => {
        captured.current = false;
        props.onPointerCancel?.();
      },
    },
  };
}

/** Rows of equal columns. React Native has no grid layout, so the tracks are computed. */
function GridChildren({
  tracks,
  children,
}: {
  readonly tracks: NonNullable<ReturnType<typeof gridTracks>>;
  readonly children: ReactNode;
}) {
  const [width, setWidth] = useState(0);
  const { columns, columnWidth } = fitColumns({
    available: width,
    min: Math.max(1, tracks.min),
    gap: tracks.gap,
    limit: tracks.columns,
  });
  // A grid with a fixed count and no minimum keeps its count, as `repeat(n, minmax(0, 1fr))` does.
  const count = tracks.min > 0 ? columns : tracks.columns;
  const cell =
    tracks.min > 0 ? columnWidth : Math.max(0, (width - tracks.gap * (count - 1)) / count);
  return (
    <View
      onLayout={({ nativeEvent: { layout } }) => setWidth(layout.width)}
      style={{
        flexDirection: 'row',
        flexWrap: 'wrap',
        alignSelf: 'stretch',
        columnGap: tracks.gap,
        rowGap: tracks.rowGap,
      }}
    >
      {Children.map(children, (child) =>
        child === null || child === undefined || typeof child === 'boolean' ? null : (
          // Rounding down leaves a hair free, so a row never wraps one cell early.
          <View style={{ width: width > 0 ? Math.floor(cell * 100) / 100 : `${100 / count}%` }}>
            {child}
          </View>
        ),
      )}
    </View>
  );
}

function BoxView({
  props,
  context,
  animated,
}: BoxViewProps & { readonly animated?: AnimatedViewStyle }): ReactNode {
  useLayoutTransition(props.layoutTransition, context.viewport.reducedMotion);
  const pointer = useSurfacePointer(props);
  const merged = animated ? props.style : mergeMotionLayerIntoStyle(props.style, props.motionLayer);
  const { box, text } = splitInherited(nativeStyle(merged, context));
  const tracks = gridTracks(props.style, context);
  const { boxRef, onPress, onSecondaryPress, onKeyDown } = props;
  const shared = {
    ...boxAccessibility(props),
    ...pointer.handlers,
    ref: ((node) => assignRef(boxRef, node)) as Ref<HostInstance>,
    nativeID: props.id,
    onLayout: pointer.onLayout,
    ...(onKeyDown
      ? {
          onKeyDown: (event: Parameters<typeof toHostKeyEvent>[0]) =>
            onKeyDown(toHostKeyEvent(event)),
        }
      : {}),
    ...(props.tabIndex === undefined ? {} : { focusable: props.tabIndex >= 0 }),
  };
  const hidden = props.hidden ? ({ display: 'none' } as const) : undefined;
  const inert = props.inert || props.disabled ? ({ pointerEvents: 'none' } as const) : undefined;
  const content = (
    <TextScope style={text}>
      <NativeBackdrop style={merged} context={context} />
      {tracks ? (
        <GridChildren tracks={tracks}>{props.children}</GridChildren>
      ) : (
        <ViewChildren context={context}>{props.children}</ViewChildren>
      )}
    </TextScope>
  );
  if (animated) {
    return (
      <Animated.View {...shared} style={[box, animated, hidden, inert]}>
        {content}
      </Animated.View>
    );
  }
  const presses =
    Boolean(onPress || onSecondaryPress) && Object.keys(pointer.handlers).length === 0;
  return presses ? (
    <Pressable
      {...shared}
      role={shared.role ?? 'button'}
      disabled={props.disabled}
      onPress={onPress}
      onLongPress={
        onSecondaryPress
          ? ({ nativeEvent }) => onSecondaryPress({ x: nativeEvent.pageX, y: nativeEvent.pageY })
          : undefined
      }
      onHoverIn={props.onPointerEnter}
      onHoverOut={props.onPointerLeave}
      style={[box, hidden]}
    >
      {content}
    </Pressable>
  ) : (
    <View
      {...shared}
      onPointerEnter={props.onPointerEnter}
      onPointerLeave={props.onPointerLeave}
      style={[box, hidden, inert]}
    >
      {content}
    </View>
  );
}

function ImperativeBox({ props, context }: BoxViewProps): ReactNode {
  return <BoxView props={props} context={context} animated={useImperativeMotion(props)} />;
}

const SCROLLS = new Set(['auto', 'scroll']);

export function NativeBox({ props, context }: BoxViewProps): ReactNode {
  const layout = props.style?.layout;
  const scrollsX = SCROLLS.has(layout?.overflowX ?? layout?.overflow ?? '');
  const scrollsY = SCROLLS.has(layout?.overflowY ?? layout?.overflow ?? '');
  if (scrollsX || scrollsY) {
    return (
      <NativeScrollView
        props={{
          id: props.id,
          style: props.style,
          orientation: scrollsY ? 'vertical' : 'horizontal',
          scrollRef: props.boxRef,
          role: props.role,
          ariaLabel: props.ariaLabel,
          hidden: props.hidden,
          children: props.children,
        }}
        context={context}
      />
    );
  }
  if (props.motionLayerRef) return <ImperativeBox props={props} context={context} />;
  if (props.motion?.repeat === 'Infinity' && !context.viewport.reducedMotion) {
    return (
      <PeriodicMotionBox props={props} motion={props.motion} context={context}>
        <ViewChildren context={context}>{props.children}</ViewChildren>
      </PeriodicMotionBox>
    );
  }
  return <BoxView props={props} context={context} />;
}
