/* SPDX-License-Identifier: Apache-2.0. */
import { createElement } from 'react';
import {
  createRoot,
  flushSync,
  handleKazumiGXEvent,
  type EventPayload,
  type NativeRenderer,
} from '@kgx/react/portable';
import { KgxUiProvider, type KgxUiProviderProps } from '@kgx/ui';
import { KGX_CONTENT_HOST } from '@kgx/renderer-native/portable';
import { KGX_CANVAS_HOST } from '@kgx/renderer-canvas/portable';
import type { Props } from '../protocol.js';
import type { SurfaceFactory } from '../runtime.js';

export interface NativeSurfacePort {
  readonly renderer: NativeRenderer;
  update(options: Props): void;
  /** Release the host's window/offscreen surface after the React tree has unmounted. */
  dispose(): void;
}

export type NativeSurfaceFactory = (
  root: string,
  options: Props | undefined,
  dispatch: (event: EventPayload) => void,
) => NativeSurfacePort;

export type ProviderOptions = Omit<KgxUiProviderProps, 'children' | 'contentHost' | 'host'>;
const contentHost = Object.freeze({ ...KGX_CONTENT_HOST, ...KGX_CANVAS_HOST });

export function nativeSurfaces(
  factory: NativeSurfaceFactory,
  provider?: ProviderOptions,
): SurfaceFactory {
  return (id, options) => {
    let port: NativeSurfacePort | undefined;
    const dispatch = (event: EventPayload) => {
      if (!port) throw new Error('A native surface dispatched before its creation returned');
      const renderer = port.renderer;
      flushSync(() => handleKazumiGXEvent(event, renderer));
    };
    port = factory(id, options, dispatch);
    const owned = port;
    let root: ReturnType<typeof createRoot>;
    try {
      root = createRoot(owned.renderer);
    } catch (error) {
      owned.dispose();
      throw error;
    }
    let disposed = false;
    return {
      render(element) {
        if (disposed) throw new Error(`Surface ${id} has been disposed`);
        flushSync(() =>
          root.render(createElement(KgxUiProvider, { ...provider, contentHost }, element)),
        );
      },
      update(next) {
        if (disposed) throw new Error(`Surface ${id} has been disposed`);
        owned.update(next);
      },
      unmount() {
        if (disposed) return;
        disposed = true;
        try {
          root.unmount();
        } finally {
          owned.dispose();
        }
      },
    };
  };
}
