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
  type RenderContext,
} from '@kgx/host';
import { boxAccessibility, InertContext, reachable } from './accessibility.js';
import { BackdropSource, useGlass } from './backdrop.js';
import { useBounds } from './layout/bounds.js';
import { PressBubble, useBubble } from '@kgx/host';
import { wordsOf } from './labels.js';
import { PeriodicMotionBox, useImperativeMotion, type AnimatedViewStyle } from './motion.js';
import { useSurfacePointer, whenOver } from './pointer.js';
import { toHostKeyEvent } from './press.js';
import { RoomScope, useKeepsWidth, useRoom } from './layout/room.js';
import { NativeScrollView } from './scroll.js';
import { useSticky } from './layout/sticky.js';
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
        // Until the width is known the cells are parts of it, which leave no room for a gap.
        columnGap: width > 0 ? tracks.gap : 0,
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
  const glass = useGlass(merged, context);
  const { box: compiled, text } = splitInherited(nativeStyle(merged, glass.surface));
  const box = glass.clear(compiled);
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
  // One that may be no wider than what it is in, such as a dialog, gives way like that.
  const yields = typeof box.maxWidth === 'string';
  useKeepsWidth(inFlow && !shrink?.flexShrink && !yields ? fixed : undefined);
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
      pointer.attach(node);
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
    ...focusWithin(props),
    ...(props.tabIndex === undefined ? {} : reachable(props.tabIndex >= 0)),
  };
  const hidden = props.hidden ? ({ display: 'none' } as const) : undefined;
  const inert = props.inert || props.disabled ? ({ pointerEvents: 'none' } as const) : undefined;
  const inner = (
    <TextScope style={text} row={isRow(box)}>
      {glass.backdrop(compiled)}
      {props.onBackdropPress && (
        <Pressable
          accessible={false}
          {...reachable(false)}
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
  const scoped = (
    <PressBubble.Provider value={bubble}>
      <RoomScope room={room}>
        {props.backdropSource ? <BackdropSource>{inner}</BackdropSource> : inner}
      </RoomScope>
    </PressBubble.Provider>
  );
  const within = useContext(InertContext);
  const content =
    props.inert === undefined ? (
      scoped
    ) : (
      <InertContext.Provider value={within || props.inert}>{scoped}</InertContext.Provider>
    );
  const named = Boolean(shared.role ?? props.ariaLabel);
  const presses = Boolean(onPress || onSecondaryPress) && !pointer.follows;
  return presses ? (
    <PressSurface
      moves={moves.current}
      // A box that hears presses is often around the button they are for. Without a role or a name
      // of its own it is not one more button for a screen reader or a keyboard, as in a browser.
      {...reachable(named)}
      {...shared}
      accessible={named}
      disabled={props.disabled}
      onPress={onPress && (bubble ?? onPress)}
      onLongPress={
        onSecondaryPress
          ? ({ nativeEvent }: GestureResponderEvent) =>
              onSecondaryPress({ x: nativeEvent.pageX, y: nativeEvent.pageY })
          : undefined
      }
      onPointerEnter={whenOver(props.onPointerEnter)}
      onPointerLeave={whenOver(props.onPointerLeave)}
      style={[box, shrink, minWidth === undefined ? undefined : { minWidth }, live, hidden]}
    >
      {content}
    </PressSurface>
  ) : (
    <Surface
      moves={moves.current}
      {...shared}
      onPointerEnter={whenOver(props.onPointerEnter)}
      onPointerLeave={whenOver(props.onPointerLeave)}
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

/** The focus came to something inside or left it. Views say this up to the root, as in a browser. */
const focusWithin = ({ onFocusCapture, onBlurCapture }: HostBoxProps): ViewProps => ({
  ...(onFocusCapture ? { onFocus: () => onFocusCapture() } : {}),
  ...(onBlurCapture
    ? {
        // Where the focus goes to next is not known here.
        onBlur: () =>
          onBlurCapture({ currentTarget: { contains: () => false }, relatedTarget: null }),
      }
    : {}),
});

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
