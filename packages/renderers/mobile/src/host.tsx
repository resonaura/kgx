/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { nativePortal } from './host/portal.js';
import { StyleSheet, View } from 'react-native';
import type { UiContentHost, UiHostAdapter } from '@kgx/host';
import { NativeCanvas } from './canvas/index.js';
import { NativeBox } from './host/box.js';
import { hiddenFromAccessibility } from './host/accessibility.js';
import { NativeCaret } from './host/caret.js';
import { NativeCheckbox, NativeTextArea, NativeTextInput } from './host/fields.js';
import { NativeProgressiveBlur, NativeVariableBlur } from './host/backdrop.js';
import { NativeImage, NativeVideo } from './host/media.js';
import { NativeFocusGroup, walksFocus } from './host/focus.js';
import { NativePopover } from './host/popover.js';
import { NativePressable } from './host/press.js';
import { NativeRange } from './host/range.js';
import { NativeGlassRim } from './host/paint/rim.js';
import { NativeScrollView } from './host/scroll.js';
import { NativeSelect } from './host/select.js';
import {
  NativeCode,
  NativeDisclosure,
  NativeFileInput,
  NativeForm,
  NativeLink,
} from './host/structure.js';
import { nativeStyle } from './host/style.js';
import { NativeText } from './host/text.js';
import { BACK_STACK } from './host/back.js';
import { NativeVector } from './host/vector.js';

export {
  registerReactNativePorts,
  type NativeBackdropProps,
  type NativeScrollFadeProps,
  type NativeBackdropSourceProps,
  type NativeFile,
  type NativePorts,
  type NativeVideoProps,
} from './host/ports.js';
export { NativeAdaptiveSource } from './host/adaptive.js';
export { BACK_STACK } from './host/back.js';
export { nativePortal };
export { useNativeSubmit } from './host/structure.js';

/**
 * Every leaf of the component library as native views. A leaf left out would fall back to the
 * browser's renderer and crash, so `satisfies` keeps the list complete.
 */
const LEAVES = {
  renderBox: (props, context) => <NativeBox props={props} context={context} />,
  renderText: (props, context) => <NativeText props={props} context={context} />,
  renderHeading: (props, context) => <NativeText props={props} context={context} heading />,
  renderPressable: (props, context) => <NativePressable props={props} context={context} />,
  renderScrollView: (props, context) => <NativeScrollView props={props} context={context} />,
  renderTextInput: (props, context) => <NativeTextInput props={props} context={context} />,
  renderTextArea: (props, context) => <NativeTextArea props={props} context={context} />,
  renderCaret: (props, context) => <NativeCaret props={props} context={context} />,
  renderCheckbox: (props, context) => <NativeCheckbox props={props} context={context} />,
  renderSelect: (props, context) => <NativeSelect props={props} context={context} />,
  renderRangeInput: (props) => <NativeRange props={props} />,
  renderFileInput: (props, context) => <NativeFileInput props={props} context={context} />,
  renderImage: (props, context) => <NativeImage props={props} context={context} />,
  renderVideo: (props, context) => <NativeVideo props={props} context={context} />,
  renderProgressiveBlur: (props, context) => (
    <NativeProgressiveBlur props={props} context={context} />
  ),
  renderVariableBlur: (props, context) => <NativeVariableBlur props={props} context={context} />,
  renderGlassRim: (props, context) => <NativeGlassRim props={props} context={context} />,
  renderPopover: (props, context) => <NativePopover props={props} context={context} />,
  renderLink: (props, context) => <NativeLink props={props} context={context} />,
  renderForm: (props, context) => <NativeForm props={props} context={context} />,
  renderCode: (props, context) => <NativeCode props={props} context={context} />,
  renderDisclosure: (props, context) => <NativeDisclosure props={props} context={context} />,
  renderDivider: ({ id, style, orientation, isDecorative }, context) => (
    <View
      nativeID={id}
      role={isDecorative ? undefined : 'separator'}
      {...hiddenFromAccessibility(isDecorative)}
      style={[
        orientation === 'vertical'
          ? { width: StyleSheet.hairlineWidth, alignSelf: 'stretch' }
          : { height: StyleSheet.hairlineWidth, alignSelf: 'stretch' },
        nativeStyle(style, context),
      ]}
    />
  ),
  renderCanvas: (props, context) => (
    <NativeCanvas props={props} style={nativeStyle(props.style, context)} />
  ),
  renderVector: (props, context) => <NativeVector props={props} context={context} />,
} satisfies Required<
  Omit<
    UiContentHost,
    | 'nativeInteractiveStates'
    | 'portal'
    | 'popoverTakesKeyboard'
    | 'renderDialogFrame'
    | 'renderFocusGroup'
    // React Native cannot show a view twice: a `Mirror` is an empty box here.
    | 'renderMirror'
    // Native accessibility props feed TalkBack/VoiceOver. There is no inspectable KGX tree here.
    | 'useAccess'
    | HostExtension
  >
>;

/** Leaves an app adds by declaration merging are the app's to supply. */
type HostExtension = keyof import('@kgx/host').UiHostExtensions;

/** A phone with a keyboard has no focus engine, so there KGX walks the focus as in a browser. */
const TV: Pick<UiContentHost, 'renderFocusGroup'> = walksFocus
  ? {
      renderFocusGroup: (props, context) => <NativeFocusGroup props={props} context={context} />,
    }
  : {};

export const REACT_NATIVE_CONTENT_HOST: UiContentHost = {
  ...LEAVES,
  ...TV,
  portal: nativePortal,
  popoverTakesKeyboard: true,
};

/**
 * React Native as the whole platform of a `KgxUiProvider`, for `host` and `contentHost` alike.
 * With only the leaves, a dialog would still ask the browser for its Escape key.
 */
export const REACT_NATIVE_HOST: UiHostAdapter & UiContentHost = {
  ...REACT_NATIVE_CONTENT_HOST,
  ...LEAVES,
  target: 'react-native',
  subscribeEscape: (onEscape) => BACK_STACK.add(onEscape),
};
