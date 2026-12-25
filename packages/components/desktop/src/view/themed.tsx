/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { colorToken, rgba } from '@kgx/ir';
import { mizuAccentSelection } from '@kgx/theme-mizu';
import { KeyStyleScope, KgxUiThemeScope, useKgxUi } from '@kgx/ui';
import { wallpaperTint, type WallpaperName } from '../core/wallpapers.js';
import { keyStyle, type Wishes } from '../core/wishes.js';

const INKS = { white: rgba(255, 255, 255), black: rgba(0, 0, 0) } as const;

export interface ThemedProps {
  readonly wishes: Pick<
    Wishes,
    'dark' | 'accent' | 'onAccent' | 'caret' | 'strength' | 'tintWindows' | 'wallpaper' | 'keyboard'
  >;
  /** The one on the desktop in front, where that is not the same everywhere. */
  readonly wallpaper?: WallpaperName;
  readonly children: React.ReactNode;
}

/** The colours, the glass and the caret that the person has chosen, for the shell and programs. */
export function Themed({ wishes, wallpaper = wishes.wallpaper, children }: ThemedProps) {
  const { dark, accent, onAccent, caret, strength, tintWindows } = wishes;
  const source = useKgxUi().design?.source;
  const selection = React.useMemo(
    () =>
      source && accent !== 'theme'
        ? mizuAccentSelection(
            source,
            accent,
            source.id === 'mizu',
            onAccent === 'auto' ? undefined : INKS[onAccent],
          )
        : undefined,
    [source, accent, onAccent],
  );
  const { variant, animation, width, color } = caret;
  const shown = React.useMemo(
    () => ({
      variant,
      animation,
      width,
      color: colorToken(color === 'accent' ? 'accent' : 'textPrimary'),
    }),
    [variant, animation, width, color],
  );
  return (
    <KgxUiThemeScope
      mode={dark ? 'dark' : 'light'}
      glassStrength={strength}
      windowTint={tintWindows ? wallpaperTint(wallpaper, dark) : undefined}
      selection={selection}
      caret={shown}
    >
      <KeyStyleScope style={keyStyle(wishes)}>{children}</KeyStyleScope>
    </KgxUiThemeScope>
  );
}
