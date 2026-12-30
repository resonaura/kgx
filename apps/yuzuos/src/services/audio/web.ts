/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { createRequire } from 'node:module';

/** The runtime has no sound of its own; this one plays through PipeWire. */
const MODULE = 'node-web-audio-api';

/**
 * Gives programs the `AudioContext` that they know from browsers. The part of it that speaks to the
 * computer is read when the first of them asks for one: most never do.
 */
export function offerAudioContext(
  report: (message: string) => void,
  load: () => unknown = () => createRequire(import.meta.url)(MODULE),
  place: object = globalThis,
): void {
  if ('AudioContext' in place) return;
  let found: { readonly made: unknown } | undefined;
  Object.defineProperty(place, 'AudioContext', {
    configurable: true,
    get: () => {
      if (!found) {
        let made: unknown;
        try {
          const module = load();
          if (typeof module === 'object' && module !== null)
            made = Reflect.get(module, 'AudioContext');
        } catch (error) {
          report(`There is no sound: ${String(error)}`);
        }
        found = { made };
      }
      return found.made;
    },
  });
}
