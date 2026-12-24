/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

/**
 * Native views that neither React Native nor Expo has. `@kgx/renderer-mobile/glass` draws KGX with
 * them. A view is `null` where the system cannot draw it, or the app was built without this module.
 */
import { requireNativeView, requireOptionalNativeModule } from 'expo';
import type { ComponentType, ReactNode } from 'react';
import { Platform, type StyleProp, type ViewStyle } from 'react-native';

/** Lies in a list, takes no room, and lets the list fade towards an end that has more behind it. */
export interface FadeProps {
  /** How long the fade is, in logical pixels. */
  readonly size: number;
  readonly atStart: boolean;
  readonly atEnd: boolean;
  readonly style: StyleProp<ViewStyle>;
}

/** Blurs what is behind it, from nothing at `start` to `sigma` at one edge. */
export interface ProgressiveProps {
  readonly sigma: number;
  /** Where the blur begins, as a part of the height. */
  readonly start: number;
  readonly fromTop: boolean;
  /** iOS blurs with a material, which is a light one or a dark one. Android has no such choice. */
  readonly dark?: boolean;
  readonly style: StyleProp<ViewStyle>;
}

/** Blurs what is behind it, and since Android 13 bends it at the edge as thick glass does. */
export interface SheetProps {
  readonly sigma: number;
  readonly cornerRadius?: number;
  /** How far the bent edge reaches inwards, in logical pixels. `0` leaves the glass flat. */
  readonly bevel?: number;
  readonly refraction?: number;
  readonly dispersion?: number;
  readonly saturation?: number;
  readonly style: StyleProp<ViewStyle>;
}

export interface SourceProps {
  readonly style: StyleProp<ViewStyle>;
  readonly children: ReactNode;
}

const module = requireOptionalNativeModule<{ readonly blurs: boolean }>('KgxGlass');
const blurs = Boolean(module?.blurs);
const android = Platform.OS === 'android';

export const FadeView: ComponentType<FadeProps> | null =
  module && requireNativeView<FadeProps>('KgxGlass', 'FadeView');

export const ProgressiveView: ComponentType<ProgressiveProps> | null = blurs
  ? requireNativeView<ProgressiveProps>('KgxGlass', 'ProgressiveView')
  : null;

/** Only on Android. iOS has glass of its own. */
export const SheetView: ComponentType<SheetProps> | null =
  blurs && android ? requireNativeView<SheetProps>('KgxGlass', 'BackdropView') : null;

/** The page that `SheetView` and `ProgressiveView` see. Android has to be told which view it is. */
export const SourceView: ComponentType<SourceProps> | null =
  blurs && android ? requireNativeView<SourceProps>('KgxGlass', 'SourceView') : null;
