/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { useSyncExternalStore, type ComponentType, type ReactNode, type Ref } from 'react';
import type { StyleProp, ViewStyle } from 'react-native';
import type { HostVideoProps } from '@kgx/host';

/**
 * Blurs what is behind it, as `expo-blur` does, and lays `tint` over that. `radius` is in logical
 * pixels. KGX draws the rim and the shadows, so it adds none of its own.
 */
export interface NativeBackdropProps {
  readonly radius: number;
  /** A liquid glass surface. A platform with a lens of its own may bend the backdrop here too. */
  readonly glass: boolean;
  readonly cornerRadius: number;
  readonly dark: boolean;
  /** A CSS colour. Glass of the system that has a colour of its own may leave it out. */
  readonly tint: string;
  readonly style: StyleProp<ViewStyle>;
}

/** Blurs what is behind it, from nothing at `start` to `radius` at `edge`. */
export interface NativeProgressiveBlurProps {
  readonly radius: number;
  /** Where the blur begins, as a part of the height. */
  readonly start: number;
  readonly edge: 'top' | 'bottom';
  readonly dark: boolean;
  readonly style: StyleProp<ViewStyle>;
}

/** Lies in a list, takes no room, and fades the list towards an end that has more behind it. */
export interface NativeScrollFadeProps {
  readonly size: number;
  readonly atStart: boolean;
  readonly atEnd: boolean;
  readonly style: StyleProp<ViewStyle>;
}

export interface NativeBackdropSourceProps {
  readonly style: StyleProp<ViewStyle>;
  readonly children: ReactNode;
}

/** Plays a video in place, as `expo-video` does. */
export interface NativeVideoProps {
  readonly source: HostVideoProps;
  readonly style: StyleProp<ViewStyle>;
  readonly videoRef?: Ref<unknown>;
}

export interface NativeFile {
  readonly file: File | undefined;
}

/**
 * Native modules an app may supply. React Native has no backdrop blur, video or document picker of
 * its own, and KGX does not choose a package for the app. Each part has a visible fallback.
 */
export interface NativePorts {
  readonly Backdrop?: ComponentType<NativeBackdropProps>;
  /**
   * Set where `Backdrop` cannot see what is behind it and blurs a picture of one view instead, as
   * on Android. It wraps that view. Glass inside the view keeps its solid fallback.
   */
  readonly BackdropSource?: ComponentType<NativeBackdropSourceProps>;
  /** Liquid glass inside `BackdropSource`, which shows what the page has below it. */
  readonly InnerBackdrop?: ComponentType<NativeBackdropProps>;
  /** Without it, a blur that grows is made of several layers of `Backdrop`. */
  readonly ProgressiveBlur?: ComponentType<NativeProgressiveBlurProps>;
  /** Without it, a list ends without a fade. */
  readonly ScrollFade?: ComponentType<NativeScrollFadeProps>;
  readonly Video?: ComponentType<NativeVideoProps>;
  readonly pickFile?: (accept: string | undefined) => Promise<NativeFile | null>;
}

let ports: NativePorts = {};
const listeners = new Set<() => void>();

/** Registers native modules for every KGX tree in the app. Call it once, before rendering. */
export function registerReactNativePorts(next: NativePorts): void {
  ports = { ...ports, ...next };
  for (const listener of listeners) listener();
}

export function useNativePorts(): NativePorts {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    () => ports,
    () => ports,
  );
}
