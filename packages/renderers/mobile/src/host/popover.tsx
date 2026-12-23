/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import {
  Keyboard,
  Modal,
  Pressable,
  StyleSheet,
  useWindowDimensions,
  View,
  type HostInstance,
} from 'react-native';
import {
  computePopoverPosition,
  type HostPopoverProps,
  type PopoverRect,
  type RenderContext,
} from '@kgx/host';
import { reachable } from './accessibility.js';
import { NativeBackdrop, useSurfaceContext } from './backdrop.js';
import { PressBubble } from '@kgx/host';
import { nativeStyle, splitInherited } from './style.js';
import { TextScope, ViewChildren } from './text.js';

interface Size {
  readonly width: number;
  readonly height: number;
}

/** How much of the window the keyboard covers, while somebody has to know. */
function useKeyboardHeight(needed: boolean): number {
  const [height, setHeight] = useState(0);
  useEffect(() => {
    if (!needed) return undefined;
    const subscriptions = [
      Keyboard.addListener('keyboardDidShow', ({ endCoordinates }) =>
        setHeight(endCoordinates.height),
      ),
      Keyboard.addListener('keyboardDidHide', () => setHeight(0)),
    ];
    return () => {
      subscriptions.forEach((subscription) => subscription.remove());
      setHeight(0);
    };
  }, [needed]);
  return height;
}

/** A popover over the whole window: Back, a tap outside and a screen reader's escape close it. */
export function NativePopover({
  props,
  context,
}: {
  readonly props: HostPopoverProps;
  readonly context: RenderContext;
}): ReactNode {
  const { open, anchorPoint, onOpenChange, onResolvedPlacementChange } = props;
  const window = useWindowDimensions();
  const keyboard = useKeyboardHeight(open);
  // What the keyboard covers is no place for a list.
  const viewport = { width: window.width, height: window.height - keyboard };
  const trigger = useRef<HostInstance | null>(null);
  const [anchor, setAnchor] = useState<PopoverRect>();
  const [surface, setSurface] = useState<Size>();

  const measure = useCallback(() => {
    trigger.current?.measureInWindow((left, top, width, height) => {
      setAnchor({ left, top, width, height, right: left + width, bottom: top + height });
    });
  }, []);
  useEffect(() => {
    if (open) measure();
    else setSurface(undefined);
  }, [open, measure, viewport.width, viewport.height]);

  const target = anchorPoint
    ? {
        left: anchorPoint.x,
        right: anchorPoint.x,
        top: anchorPoint.y,
        bottom: anchorPoint.y,
        width: 0,
        height: 0,
      }
    : anchor;
  const position =
    target &&
    surface &&
    computePopoverPosition({
      anchor: target,
      surface,
      viewport,
      placement: props.placement,
      placementStrategy: props.placementStrategy,
      align: props.align,
    });
  const placement = position?.placement;
  useEffect(() => {
    if (placement) onResolvedPlacementChange?.(placement);
  }, [placement, onResolvedPlacementChange]);

  const { box, text } = splitInherited(nativeStyle(props.surfaceStyle, useSurfaceContext(context)));
  const close = () => onOpenChange(false);
  return (
    <>
      <View ref={trigger} collapsable={false} style={nativeStyle(props.anchorStyle, context)}>
        {props.trigger}
      </View>
      <Modal
        transparent
        visible={open}
        animationType={context.viewport.reducedMotion ? 'none' : 'fade'}
        statusBarTranslucent
        supportedOrientations={['portrait', 'landscape']}
        onRequestClose={close}
      >
        <Pressable
          aria-hidden
          {...reachable(false)}
          onPress={close}
          style={StyleSheet.absoluteFill}
        />
        <View
          nativeID={props.id}
          accessibilityViewIsModal
          onAccessibilityEscape={close}
          onLayout={({ nativeEvent: { layout } }) =>
            setSurface((current) =>
              current?.width === layout.width && current.height === layout.height
                ? current
                : { width: layout.width, height: layout.height },
            )
          }
          style={[
            box,
            {
              position: 'absolute',
              left: position?.left ?? 0,
              top: position?.top ?? 0,
              right: undefined,
              bottom: undefined,
              // The distance to the trigger is part of the place.
              marginTop: 0,
              marginRight: 0,
              marginBottom: 0,
              marginLeft: 0,
              maxWidth: viewport.width - 16,
              maxHeight: viewport.height - 16,
              // Measured first, shown once it is in place.
              opacity: position ? 1 : 0,
            },
          ]}
        >
          <TextScope style={text}>
            <NativeBackdrop style={props.surfaceStyle} context={context} />
            {/* What is in the popover is not part of the trigger. */}
            <PressBubble.Provider value={null}>
              <ViewChildren context={context}>{props.children}</ViewChildren>
            </PressBubble.Provider>
          </TextScope>
        </View>
      </Modal>
    </>
  );
}
