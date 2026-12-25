/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { wallpaperHue, type Wishes } from '@kgx/desktop';
import { systemSwatch } from '@kgx/theme-mizu';
import type { PortalLook } from './portal.js';

/** The look of the desktop as other programs know it. */
export function lookOf({
  dark,
  accent,
  tintColors,
  wallpaper,
}: Pick<Wishes, 'dark' | 'accent' | 'tintColors' | 'wallpaper'>): PortalLook {
  // The design's own accent is blue.
  const [red, green, blue] = systemSwatch(
    accent === 'theme' ? 'Blue' : accent,
    dark ? 'dark' : 'light',
    tintColors ? wallpaperHue(wallpaper) : undefined,
  );
  return { dark, accent: [red / 255, green / 255, blue / 255] };
}
