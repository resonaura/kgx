/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Pressable } from 'react-native';
import { hitOutset, type InputCapabilities } from '@kgx/ir';
import {
  assignRef,
  type HostKeyEvent,
  type HostPressableProps,
  type RenderContext,
} from '@kgx/host';
import { pressableAccessibility } from './accessibility.js';
import { nativeStyle, splitInherited, stateStyle } from './style.js';
import { isRow, TextScope, useControlShrink, ViewChildren } from './text.js';

const DOUBLE_PRESS_MS = 300;
const TOUCH: InputCapabilities = { available: ['touch'], active: 'touch', hover: false };

interface NativeKeyEvent {
  readonly nativeEvent: {
    readonly key?: string;
    readonly altKey?: boolean;
    readonly shiftKey?: boolean;
    readonly ctrlKey?: boolean;
    readonly metaKey?: boolean;
  };
  preventDefault?(): void;
  stopPropagation?(): void;
}

/** A hardware keyboard event in the shape every KGX host reports. */
export function toHostKeyEvent(event: NativeKeyEvent): HostKeyEvent {
  const { key = '', altKey, shiftKey, ctrlKey, metaKey } = event.nativeEvent;
  return {
    key,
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
  const lastPress = useRef(0);
  useEffect(() => () => assignRef(props.pressableRef, null), [props.pressableRef]);

  const resting = nativeStyle(style, context);
  const shrink = useControlShrink(style, resting);
  const states = style?.states;
  const activate = () => {
    if (onDoublePress) {
      const now = Date.now();
      const double = now - lastPress.current < DOUBLE_PRESS_MS;
      lastPress.current = double ? 0 : now;
      if (double) onDoublePress();
    }
    props.onActivate?.({ source: 'touch' });
  };
  // Small controls keep their painted size and answer to a finger beside them.
  const outset = size ? hitOutset(size, { input: TOUCH }) : undefined;

  return (
    <Pressable
      {...pressableAccessibility(props)}
      ref={(node) => assignRef(props.pressableRef, node)}
      nativeID={props.id}
      testID={props.dataKind}
      disabled={disabled}
      focusable={!disabled && props.tabIndex !== -1}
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
      onPress={activate}
      onLongPress={onSecondaryPress ? () => onSecondaryPress() : undefined}
      onPressIn={props.onPointerDown}
      onPressOut={props.onPointerUp}
      onHoverIn={props.onPointerEnter}
      onHoverOut={props.onPointerLeave}
      onKeyDown={props.onKeyDown ? (event) => props.onKeyDown?.(toHostKeyEvent(event)) : undefined}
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
      style={({ pressed, hovered }: { readonly pressed: boolean; readonly hovered?: boolean }) =>
        splitInherited({
          ...resting,
          ...shrink,
          ...(hovered && !disabled ? stateStyle(states?.hover, context) : {}),
          ...(focused && !disabled ? stateStyle(states?.focus, context) : {}),
          ...(pressed && !disabled ? stateStyle(states?.pressed, context) : {}),
          ...(props.ariaSelected ? stateStyle(states?.selected, context) : {}),
          ...(disabled ? stateStyle(states?.disabled, context) : {}),
        }).box
      }
    >
      {({ pressed, hovered }: { readonly pressed: boolean; readonly hovered?: boolean }) => (
        <TextScope
          row={isRow(resting)}
          style={
            splitInherited({
              ...resting,
              ...(hovered && !disabled ? stateStyle(states?.hover, context) : {}),
              ...(pressed && !disabled ? stateStyle(states?.pressed, context) : {}),
              ...(props.ariaSelected ? stateStyle(states?.selected, context) : {}),
              ...(disabled ? stateStyle(states?.disabled, context) : {}),
            }).text
          }
        >
          <ViewChildren context={context}>{props.children}</ViewChildren>
        </TextScope>
      )}
    </Pressable>
  );
}
