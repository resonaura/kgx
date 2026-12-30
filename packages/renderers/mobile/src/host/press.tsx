/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { useRef, useState, type ReactNode } from 'react';
import { Platform, Pressable } from 'react-native';
import { hitOutset, type InputCapabilities } from '@kgx/ir';
import {
  assignRef,
  type HostKeyEvent,
  type HostPressableProps,
  type RenderContext,
} from '@kgx/host';
import { pressableAccessibility, useReachable } from './accessibility.js';
import { useGlass } from './backdrop.js';
import { PressBubble, useBubble } from '@kgx/host';
import { whenOver } from './pointer.js';
import { RoomScope, useKeepsWidth } from './layout/room.js';
import { nativeStyle, splitInherited, stateStyle } from './style.js';
import { isRow, TextScope, useControlShrink, ViewChildren } from './text.js';

const TAP = { detail: 1, altKey: false, shiftKey: false, ctrlKey: false, metaKey: false } as const;
const DOUBLE_PRESS_MS = 300;
const TOUCH: InputCapabilities = { available: ['touch'], active: 'touch', hover: false };
/** Android and Horizon OS ask for 48 dp, a little more than a finger needs on iOS. */
const LEAST_TARGET = Platform.OS === 'android' ? 48 : 0;

interface NativeKeyEvent {
  readonly nativeEvent: {
    readonly key?: string;
    readonly altKey?: boolean;
    readonly shiftKey?: boolean;
    readonly ctrlKey?: boolean;
    readonly metaKey?: boolean;
    readonly repeat?: boolean;
  };
  preventDefault?(): void;
  stopPropagation?(): void;
}

/** A hardware keyboard event in the shape every KGX host reports. */
export function toHostKeyEvent(event: NativeKeyEvent): HostKeyEvent {
  const { key = '', repeat, altKey, shiftKey, ctrlKey, metaKey } = event.nativeEvent;
  return {
    key,
    repeat,
    altKey,
    shiftKey,
    ctrlKey,
    metaKey,
    target: null,
    currentTarget: null,
    preventDefault: () => event.preventDefault?.(),
    stopPropagation: () => event.stopPropagation?.(),
  };
}

/** Everything that can be pressed: by touch, mouse, hardware keyboard, D-pad or a screen reader. */
export function NativePressable({
  props,
  context,
}: {
  readonly props: HostPressableProps;
  readonly context: RenderContext;
}): ReactNode {
  const { style, disabled, onDoublePress, onSecondaryPress } = props;
  const [size, setSize] = useState<{ readonly width: number; readonly height: number }>();
  const [focused, setFocused] = useState(false);
  // React Native's own `Pressable` tells its style about a press and never about a hover.
  const [over, setOver] = useState(false);
  const hovered = over && !disabled;
  const lastPress = useRef(0);

  const glass = useGlass(style, context);
  const { surface } = glass;
  const resting = nativeStyle(style, surface);
  const shrink = useControlShrink(style, resting);
  useKeepsWidth(
    shrink || resting.position === 'absolute'
      ? undefined
      : typeof resting.width === 'number'
        ? resting.width
        : size?.width,
  );
  const states = style?.states;
  const styled = (pressed: boolean) =>
    splitInherited({
      ...resting,
      ...shrink,
      ...(hovered ? stateStyle(states?.hover, surface) : {}),
      ...(focused && !disabled ? stateStyle(states?.focus, surface) : {}),
      ...(pressed && !disabled ? stateStyle(states?.pressed, surface) : {}),
      ...(props.ariaSelected ? stateStyle(states?.selected, surface) : {}),
      ...(disabled ? stateStyle(states?.disabled, surface) : {}),
    });
  const stop = useReachable(!disabled && props.tabIndex !== -1);
  const activate = () => {
    if (onDoublePress) {
      const now = Date.now();
      const double = now - lastPress.current < DOUBLE_PRESS_MS;
      lastPress.current = double ? 0 : now;
      if (double) onDoublePress();
    }
    props.onPress?.(TAP);
    props.onActivate?.({ source: 'touch' });
  };
  const press = useBubble(activate, props.stopPropagation) ?? activate;
  // Small controls keep their painted size and answer to a finger beside them.
  const outset = size ? hitOutset(size, { input: TOUCH }, LEAST_TARGET) : undefined;

  return (
    <Pressable
      {...pressableAccessibility(props)}
      ref={(node) => assignRef(props.pressableRef, node)}
      nativeID={props.id}
      testID={props.dataKind}
      disabled={disabled}
      {...stop}
      hitSlop={
        outset && {
          top: outset.vertical,
          bottom: outset.vertical,
          left: outset.horizontal,
          right: outset.horizontal,
        }
      }
      onLayout={({ nativeEvent: { layout } }) =>
        setSize((current) =>
          current?.width === layout.width && current.height === layout.height
            ? current
            : { width: layout.width, height: layout.height },
        )
      }
      onPress={press}
      onLongPress={onSecondaryPress ? () => onSecondaryPress() : undefined}
      onPressIn={props.onPointerDown}
      onPressOut={props.onPointerUp}
      // Not `onHoverIn`, which React Native leaves out on iOS and Android.
      onPointerEnter={whenOver(() => {
        setOver(true);
        props.onPointerEnter?.();
      })}
      onPointerLeave={whenOver(() => {
        setOver(false);
        props.onPointerLeave?.();
      })}
      onKeyDown={props.onKeyDown ? (event) => props.onKeyDown?.(toHostKeyEvent(event)) : undefined}
      onKeyUp={props.onKeyUp ? (event) => props.onKeyUp?.(toHostKeyEvent(event)) : undefined}
      {...(props.preferredFocus ? { hasTVPreferredFocus: true } : {})}
      onFocus={() => {
        setFocused(true);
        props.onFocus?.();
      }}
      onBlur={() => {
        setFocused(false);
        props.onBlur?.();
      }}
      accessibilityActions={onSecondaryPress ? [{ name: 'longpress' }] : undefined}
      onAccessibilityAction={
        onSecondaryPress
          ? ({ nativeEvent }) => {
              if (nativeEvent.actionName === 'longpress') onSecondaryPress();
            }
          : undefined
      }
      style={({ pressed }) => glass.clear(styled(pressed).box)}
    >
      {({ pressed }) => (
        <TextScope
          row={isRow(resting)}
          style={
            splitInherited({
              ...resting,
              ...(hovered ? stateStyle(states?.hover, surface) : {}),
              ...(pressed && !disabled ? stateStyle(states?.pressed, surface) : {}),
              ...(props.ariaSelected ? stateStyle(states?.selected, surface) : {}),
              ...(disabled ? stateStyle(states?.disabled, surface) : {}),
            }).text
          }
        >
          {glass.backdrop(styled(pressed).box)}
          <PressBubble.Provider value={press}>
            <RoomScope room={null}>
              <ViewChildren context={context}>{props.children}</ViewChildren>
            </RoomScope>
          </PressBubble.Provider>
        </TextScope>
      )}
    </Pressable>
  );
}
