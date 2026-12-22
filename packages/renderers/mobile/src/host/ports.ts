/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { useSyncExternalStore, type ComponentType, type ReactNode, type Ref } from 'react';
import type { StyleProp, ViewStyle } from 'react-native';
import type { HostVideoProps } from '@kgx/host';

/**
 * Blurs what is behind it, as `expo-blur` does. `radius` is in logical pixels. KGX draws the tint,
 * the rim and the shadows over it, so it adds none of its own.
 */
export interface NativeBackdropProps {
  readonly radius: number;
  /** A liquid glass surface. A platform with a lens of its own may bend the backdrop here too. */
  readonly glass: boolean;
  readonly cornerRadius: number;
  readonly dark: boolean;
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
