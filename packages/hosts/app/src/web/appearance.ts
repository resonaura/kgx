/* SPDX-License-Identifier: Apache-2.0. */
import type { PlatformInfo } from '../platform.js';
import type { AppearanceService, ColorScheme } from '../port/services.js';
import { unavailableAppearance } from '../port/unavailable.js';
import type { WebEnvironment } from './browser.js';

export function webAppearance(
  env: WebEnvironment,
  platform: PlatformInfo,
  live: () => void,
): {
  service: AppearanceService;
  dispose(): void;
} {
  const media = env.matchMedia?.('(prefers-color-scheme: dark)');
  const modern = media?.addEventListener && media.removeEventListener;
  const legacy = media?.addListener && media.removeListener;
  const listeners = new Set<(scheme: ColorScheme) => void>();
  let stop: (() => void) | undefined;
  const dispose = () => {
    stop?.();
    stop = undefined;
    listeners.clear();
  };
  if (!media || (!modern && !legacy))
    return {
      service: unavailableAppearance(
        platform,
        'matchMedia appearance change events are unavailable',
      ),
      dispose,
    };
  const changed = (event: { matches: boolean }) => {
    for (const listener of listeners) listener(event.matches ? 'dark' : 'light');
  };
  return {
    dispose,
    service: {
      support: { supported: true },
      async colorScheme() {
        live();
        return media.matches ? 'dark' : 'light';
      },
      onChange(listener) {
        live();
        if (!stop) {
          if (modern) {
            media.addEventListener?.('change', changed);
            stop = () => media.removeEventListener?.('change', changed);
          } else {
            media.addListener?.(changed);
            stop = () => media.removeListener?.(changed);
          }
        }
        listeners.add(listener);
        return () => {
          listeners.delete(listener);
          if (!listeners.size) {
            stop?.();
            stop = undefined;
          }
        };
      },
    },
  };
}
