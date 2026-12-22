/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { ComponentType, ReactNode } from 'react';
import * as ReactNative from 'react-native';
import type { ViewProps } from 'react-native';
import { pct } from '@kgx/ir';
import type { HostFocusGroupProps, RenderContext } from '@kgx/host';
import { NativeBox } from './box.js';
import { nativeStyle } from './style.js';

/** Part of `react-native-tvos`, which is React Native itself with a TV's focus and remote. */
interface FocusGuideProps extends ViewProps {
  /** Comes back to what had the focus in here, or to the first there is. */
  readonly autoFocus?: boolean;
  readonly trapFocusUp?: boolean;
  readonly trapFocusDown?: boolean;
  readonly trapFocusLeft?: boolean;
  readonly trapFocusRight?: boolean;
}

const guide: unknown =
  'TVFocusGuideView' in ReactNative ? Reflect.get(ReactNative, 'TVFocusGuideView') : undefined;
const FocusGuide =
  (typeof guide === 'function' || typeof guide === 'object') && guide !== null
    ? (guide as ComponentType<FocusGuideProps>)
    : undefined;

/** Whether the system walks the focus by itself. */
export const walksFocus = ReactNative.Platform.isTV && FocusGuide !== undefined;

/** Where a box is among its neighbours. The rest of its style is for what is in it. */
const PLACE = [
  'position',
  'top',
  'right',
  'bottom',
  'left',
  'zIndex',
  'width',
  'height',
  'minWidth',
  'minHeight',
  'maxWidth',
  'maxHeight',
  'flexGrow',
  'flexShrink',
  'alignSelf',
] as const;

export function NativeFocusGroup({
  props: { id, style, trap = false, ariaLabel, children },
  context,
}: {
  readonly props: HostFocusGroupProps;
  readonly context: RenderContext;
}): ReactNode {
  if (!FocusGuide) return null;
  const outer = nativeStyle(style, context);
  const fills = outer.height !== undefined || outer.flexGrow !== undefined;
  const { layout, ...look } = style ?? {};
  const {
    position: _position,
    inset: _inset,
    zIndex: _zIndex,
    width: _width,
    height: _height,
    alignSelf: _alignSelf,
    flexShrink: _flexShrink,
    ...inside
  } = layout ?? {};
  return (
    <FocusGuide
      autoFocus
      trapFocusUp={trap}
      trapFocusDown={trap}
      trapFocusLeft={trap}
      trapFocusRight={trap}
      style={Object.fromEntries(
        PLACE.filter((key) => outer[key] !== undefined).map((key) => [key, outer[key]]),
      )}
    >
      <NativeBox
        props={{
          id,
          ariaLabel,
          style: {
            ...look,
            layout: { ...inside, ...(fills ? { flexGrow: 1, height: pct(100) } : {}) },
          },
          children,
        }}
        context={context}
      />
    </FocusGuide>
  );
}
