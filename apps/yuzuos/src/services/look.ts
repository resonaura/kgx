/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { DEFAULT_FONT_ROLES, wallpaperHue, type Wishes } from '@kgx/desktop';
import { systemSwatch } from '@kgx/theme-mizu';
import type { PortalLook } from './portal.js';

const PORTAL_ACCENT_NAMES: Readonly<Record<string, string>> = {
  Blue: 'blue',
  Teal: 'teal',
  Cyan: 'teal',
  Green: 'green',
  Yellow: 'yellow',
  Orange: 'orange',
  Red: 'red',
  Pink: 'pink',
  Purple: 'purple',
  Indigo: 'purple',
  Neutral: 'slate',
};

/** The look of the desktop as other programs know it (freedesktop + portal interface keys). */
export function lookOf({
  dark,
  accent,
  tintColors,
  wallpaper,
  contrast,
  fonts,
}: Pick<Wishes, 'dark' | 'accent' | 'tintColors' | 'wallpaper'> &
  Partial<Pick<Wishes, 'contrast' | 'fonts'>>): PortalLook {
  // The design's own accent is blue.
  const chosen = accent === 'theme' ? 'Blue' : accent;
  const [red, green, blue] = systemSwatch(
    chosen,
    dark ? 'dark' : 'light',
    tintColors ? wallpaperHue(wallpaper) : undefined,
  );
  const activeFonts = fonts ?? DEFAULT_FONT_ROLES;
  return {
    dark,
    accent: [red / 255, green / 255, blue / 255],
    contrast: (contrast ?? 0.5) >= 0.85 ? 1 : 0,
    accentName: PORTAL_ACCENT_NAMES[chosen] ?? 'blue',
    buttonLayout: 'close,minimize,maximize:',
    fontName: `${activeFonts.ui} 10`,
    monospaceFontName: `${activeFonts.mono} 10`,
    enableAnimations: true,
  };
}
