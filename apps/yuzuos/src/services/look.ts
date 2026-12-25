/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { Wishes } from '@kgx/desktop';
import { systemSwatches } from '@kgx/theme-mizu';
import type { PortalLook } from './portal.js';

/** The look of the desktop as other programs know it. */
export function lookOf({ dark, accent }: Pick<Wishes, 'dark' | 'accent'>): PortalLook {
  // The design's own accent is blue.
  const [red, green, blue] = systemSwatches[accent === 'theme' ? 'Blue' : accent][dark ? 1 : 0];
  return { dark, accent: [red / 255, green / 255, blue / 255] };
}
