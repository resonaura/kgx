/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import {
  Children,
  createContext,
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ComponentProps,
  type ReactNode,
  type Ref,
} from 'react';
import {
  Animated,
  LayoutAnimation,
  Pressable,
  View,
  type GestureResponderEvent,
  type HostInstance,
  type LayoutChangeEvent,
  type PressableProps,
  type ViewProps,
} from 'react-native';
import { fitColumns } from '@kgx/ir';
import {
  assignRef,
  mergeMotionLayerIntoStyle,
  type HostBoxProps,
  type HostScrollEvent,
  type HostSurfacePointerEvent,
  type RenderContext,
} from '@kgx/host';
import { boxAccessibility } from './accessibility.js';
import { BackdropSource, NativeBackdrop, useSurfaceContext } from './backdrop.js';
import { useBounds } from './layout/bounds.js';
import { PressBubble, useBubble } from '@kgx/host';
import { wordsOf } from './labels.js';
import { PeriodicMotionBox, useImperativeMotion, type AnimatedViewStyle } from './motion.js';
import { toHostKeyEvent } from './press.js';
import { RoomScope, useKeepsWidth, useRoom } from './layout/room.js';
import { NativeScrollView } from './scroll.js';
import { ScrollSurfaceContext, useSticky } from './layout/sticky.js';
import { gridTracks, nativeStyle, splitInherited } from './style.js';
import { isRow, TextScope, useKeepsContent, useShrink, ViewChildren } from './text.js';
import { useTransition } from './transition.js';

interface BoxViewProps {
  readonly props: HostBoxProps;
  readonly context: RenderContext;
}

const AnimatedPressable = Animated.createAnimatedComponent(Pressable);

/** A plain view, or one that can move. Most boxes never do, and an animated view costs more. */
function Surface({
  moves,
  ...props
}: ComponentProps<typeof Animated.View> & { readonly moves: boolean }): ReactNode {
  return moves ? <Animated.View {...props} /> : <View {...(props as ViewProps)} />;
}

function PressSurface({
  moves,
  ...props
}: ComponentProps<typeof AnimatedPressable> & { readonly moves: boolean }): ReactNode {
  return moves ? <AnimatedPressable {...props} /> : <Pressable {...(props as PressableProps)} />;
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
  const surface = useContext(ScrollSurfaceContext);
  // A row of choices that scrolls sideways gives the drag to the scroller and keeps the tap.
  const yields = () => surface?.horizontal === true && surface.canPan();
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
      onMoveShouldSetResponder: () => !yields(),
      onResponderTerminationRequest: yields,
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
            <TextScope cell>{child}</TextScope>
          </View>
        ),
      )}
    </View>
  );
}

const numeric = (value: unknown): number => (typeof value === 'number' ? value : 0);

function BoxView({
  props,
  context,
  animated,
}: BoxViewProps & { readonly animated?: AnimatedViewStyle }): ReactNode {
  useLayoutTransition(props.layoutTransition, context.viewport.reducedMotion);
  const pointer = useSurfacePointer(props);
  const merged = animated ? props.style : mergeMotionLayerIntoStyle(props.style, props.motionLayer);
  const { box, text } = splitInherited(nativeStyle(merged, useSurfaceContext(context)));
  const shrink = useShrink(props.style, box);
  const { layout } = props.style ?? {};
  const keeps = useKeepsContent(props.style, box);
  const [taken, setTaken] = useState<number>();
  const fixed = typeof box.width === 'number' ? box.width : keeps ? taken : undefined;
  const inFlow = box.position !== 'absolute' && !props.hidden;
  const { minWidth, room } = useRoom({
    shrinks: Boolean(shrink?.flexShrink) && box.minWidth === undefined,
    closed:
      fixed !== undefined || keeps || !inFlow || box.overflow === 'hidden' || box.minWidth === 0,
    row: isRow(box) && !layout?.wrap?.startsWith('wrap'),
    gap: numeric(box.columnGap ?? box.gap),
    around: numeric(box.paddingLeft) + numeric(box.paddingRight) + 2 * numeric(box.borderWidth),
  });
  useKeepsWidth(inFlow && !shrink?.flexShrink ? fixed : undefined);
  const { reducedMotion } = context.viewport;
  const moved = useTransition(animated ? undefined : props.motion, box, reducedMotion);
  const sticky = useSticky(props.style?.layout, context);
  const bounds = useBounds(props.onBoundsChange);
  const live = [
    ...(animated ? [animated] : []),
    ...(props.motion && !animated ? [moved] : []),
    ...(sticky.translateY ? [{ transform: [{ translateY: sticky.translateY }] }] : []),
  ];
  // Once a view moves it stays the same kind of view, or its children would start over.
  const moves = useRef(false);
  moves.current ||= live.length > 0 || props.style?.layout?.position === 'sticky';
  const tracks = gridTracks(props.style, context);
  const { boxRef, onPress, onSecondaryPress, onKeyDown } = props;
  const shared = {
    ...boxAccessibility(props),
    ...pointer.handlers,
    ref: ((node: HostInstance | null) => {
      sticky.attach(node);
      bounds.attach(node);
      assignRef(boxRef, node);
    }) as Ref<HostInstance>,
    nativeID: props.id,
    onLayout:
      props.style?.layout?.position === 'sticky' || props.onBoundsChange || keeps
        ? (event: LayoutChangeEvent) => {
            if (keeps) setTaken(event.nativeEvent.layout.width);
            sticky.onLayout();
            bounds.measure();
            pointer.onLayout?.(event);
          }
        : pointer.onLayout,
    ...keyListener(onKeyDown),
    ...(props.tabIndex === undefined ? {} : { focusable: props.tabIndex >= 0 }),
  };
  const hidden = props.hidden ? ({ display: 'none' } as const) : undefined;
  const inert = props.inert || props.disabled ? ({ pointerEvents: 'none' } as const) : undefined;
  const inner = (
    <TextScope style={text} row={isRow(box)}>
      <NativeBackdrop style={merged} context={context} />
      {props.onBackdropPress && (
        <Pressable
          accessible={false}
          onPress={props.onBackdropPress}
          style={{ position: 'absolute', top: 0, right: 0, bottom: 0, left: 0 }}
        />
      )}
      {tracks ? (
        <GridChildren tracks={tracks}>{props.children}</GridChildren>
      ) : (
        <ViewChildren context={context}>{props.children}</ViewChildren>
      )}
    </TextScope>
  );
  const bubble = useBubble(props.disabled ? undefined : onPress, props.stopPropagation);
  const content = (
    <PressBubble.Provider value={bubble}>
      <RoomScope room={room}>
        {props.backdropSource ? <BackdropSource>{inner}</BackdropSource> : inner}
      </RoomScope>
    </PressBubble.Provider>
  );
  const presses =
    Boolean(onPress || onSecondaryPress) && Object.keys(pointer.handlers).length === 0;
  return presses ? (
    <PressSurface
      moves={moves.current}
      {...shared}
      // A box that hears presses is often around the button they are for. Without a role or a name
      // of its own it is not one more button for a screen reader, as in a browser.
      accessible={Boolean(shared.role ?? props.ariaLabel)}
      disabled={props.disabled}
      onPress={onPress && (bubble ?? onPress)}
      onLongPress={
        onSecondaryPress
          ? ({ nativeEvent }: GestureResponderEvent) =>
              onSecondaryPress({ x: nativeEvent.pageX, y: nativeEvent.pageY })
          : undefined
      }
      onHoverIn={props.onPointerEnter}
      onHoverOut={props.onPointerLeave}
      style={[box, shrink, minWidth === undefined ? undefined : { minWidth }, live, hidden]}
    >
      {content}
    </PressSurface>
  ) : (
    <Surface
      moves={moves.current}
      {...shared}
      onPointerEnter={props.onPointerEnter}
      onPointerLeave={props.onPointerLeave}
      style={[box, shrink, minWidth === undefined ? undefined : { minWidth }, live, hidden, inert]}
    >
      {content}
    </Surface>
  );
}

function ImperativeBox({ props, context }: BoxViewProps): ReactNode {
  return <BoxView props={props} context={context} animated={useImperativeMotion(props)} />;
}

/** Hears what the legend of a group says, which a screen reader wants as the name of the group. */
const LegendContext = createContext<((words: string) => void) | null>(null);

function FieldsetBox({ props, context }: BoxViewProps): ReactNode {
  const [name, setName] = useState('');
  return (
    <LegendContext.Provider value={setName}>
      <BoxView
        props={{ ...props, ariaLabel: props.ariaLabel ?? (name || undefined) }}
        context={context}
      />
    </LegendContext.Provider>
  );
}

function LegendBox({ props, context }: BoxViewProps): ReactNode {
  const name = useContext(LegendContext);
  const words = wordsOf(props.children);
  useEffect(() => name?.(words), [name, words]);
  return <BoxView props={props} context={context} />;
}

const scrolls = (overflow: string | undefined) => overflow === 'auto' || overflow === 'scroll';

const keyListener = (listener: HostBoxProps['onKeyDown']) =>
  listener && {
    onKeyDown: (event: Parameters<typeof toHostKeyEvent>[0]) => listener(toHostKeyEvent(event)),
  };

/** A box whose content is longer than it. Besides that it is what any other box is. */
function ScrollBox({
  props,
  horizontal,
  context,
}: BoxViewProps & { readonly horizontal: boolean }): ReactNode {
  const { boxRef, onLayout, onScroll } = props;
  const handle = useRef<HostScrollEvent | null>(null);
  const attach = useCallback(
    (node: unknown) => {
      handle.current = node as HostScrollEvent | null;
      assignRef(boxRef, node);
    },
    [boxRef],
  );
  return (
    <NativeScrollView
      props={{
        id: props.id,
        style: props.style,
        orientation: horizontal ? 'horizontal' : 'vertical',
        scrollRef: attach,
        hidden: props.hidden,
        onScroll: onScroll && (() => handle.current && onScroll(handle.current)),
        children: props.children,
      }}
      around={{
        ...boxAccessibility(props),
        ...keyListener(props.onKeyDown),
        ...(onLayout ? { onLayout: ({ nativeEvent }) => onLayout(nativeEvent.layout) } : {}),
      }}
      context={context}
    />
  );
}

export function NativeBox({ props, context }: BoxViewProps): ReactNode {
  const layout = props.style?.layout;
  if (scrolls(layout?.overflowX ?? layout?.overflow)) {
    const both = scrolls(layout?.overflowY ?? layout?.overflow);
    return <ScrollBox props={props} horizontal={!both} context={context} />;
  }
  if (scrolls(layout?.overflowY ?? layout?.overflow))
    return <ScrollBox props={props} horizontal={false} context={context} />;
  if (props.motionLayerRef) return <ImperativeBox props={props} context={context} />;
  if (props.motion?.repeat === 'Infinity' && !context.viewport.reducedMotion) {
    return (
      <PeriodicMotionBox props={props} motion={props.motion} context={context}>
        <ViewChildren context={context}>{props.children}</ViewChildren>
      </PeriodicMotionBox>
    );
  }
  if (props.semantic === 'fieldset') return <FieldsetBox props={props} context={context} />;
  if (props.semantic === 'legend') return <LegendBox props={props} context={context} />;
  return <BoxView props={props} context={context} />;
}
