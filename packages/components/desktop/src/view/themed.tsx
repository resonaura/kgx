/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { colorToken } from '@kgx/ir';
import { mizuAccentSelection, type SwatchTint } from '@kgx/theme-mizu';
import { KeyStyleScope, KgxUiThemeScope, useKgxUi, useKgxWallpaper } from '@kgx/ui';
import { buildFontStacks, DEFAULT_FONT_ROLES } from '../core/fonts.js';
import {
  isWallpaper,
  wallpaperHue,
  wallpaperTint,
  type WallpaperName,
} from '../core/wallpapers.js';
import { spaceOn } from '@kgx/spaces';
import { useShellSelector } from './context.js';
import { swatch } from '../lock/colors.js';
import { SystemTimeLocaleProvider } from '../locale/system.js';
import { keyStyle, type Wishes } from '../core/wishes.js';

const INKS = { white: colorToken('infoForeground'), black: colorToken('shadow', 1) } as const;

const TINT_CTX_KEY = Symbol.for('kgx.desktop.colorTint');
const existingTintCtx: unknown = Reflect.get(globalThis, TINT_CTX_KEY);
const Tint: React.Context<SwatchTint | undefined> =
  typeof existingTintCtx === 'object' && existingTintCtx !== null && 'Provider' in existingTintCtx
    ? (existingTintCtx as React.Context<SwatchTint | undefined>)
    : (() => {
        const ctx = React.createContext<SwatchTint | undefined>(undefined);
        Reflect.set(globalThis, TINT_CTX_KEY, ctx);
        return ctx;
      })();

/** What the named colours lean to here, for a program that shows colours to choose from. */
export const useColorTint = (): SwatchTint | undefined => React.useContext(Tint);

export interface ThemedProps {
  readonly wishes: Pick<
    Wishes,
    | 'dark'
    | 'accent'
    | 'onAccent'
    | 'tintColors'
    | 'caret'
    | 'strength'
    | 'contrast'
    | 'tintWindows'
    | 'wallpaper'
    | 'wallpaperBehavior'
    | 'keyboard'
  > & {
    readonly fonts?: Wishes['fonts'];
    readonly timeLocale?: Wishes['timeLocale'];
    readonly lock?: Wishes['lock'];
    readonly options?: Wishes['options'];
  };
  /** The one on the desktop in front, where that is not the same everywhere. */
  readonly wallpaper?: WallpaperName;
  readonly children: React.ReactNode;
}

/** The colours, the glass and the caret that the person has chosen, for the shell and programs. */
export function Themed({ wishes, wallpaper = wishes.wallpaper, children }: ThemedProps) {
  const {
    dark,
    accent,
    onAccent,
    caret,
    strength,
    contrast,
    tintWindows,
    tintColors,
    wallpaperBehavior,
    fonts,
  } = wishes;
  const highlight = wishes.options?.highlight;
  const selectionColor = React.useMemo(
    () => (highlight ? colorToken(swatch(highlight), 0.36) : undefined),
    [highlight],
  );
  const activeFonts = fonts ?? DEFAULT_FONT_ROLES;
  const fontFamilies = React.useMemo(
    () => buildFontStacks(activeFonts),
    [activeFonts.ui, activeFonts.mono, activeFonts.emoji],
  );
  const { solar } = useKgxWallpaper();
  const tint = tintColors ? wallpaperHue(wallpaper) : undefined;
  const source = useKgxUi().design?.source;
  const selection = React.useMemo(
    () =>
      source && (accent !== 'theme' || tint)
        ? mizuAccentSelection(
            source,
            // Without a colour of its own the design keeps its accent, and only the hues lean.
            accent === 'theme' ? 'Neutral' : accent,
            source.id === 'mizu',
            onAccent === 'auto' ? undefined : INKS[onAccent],
            tint,
          )
        : undefined,
    [source, accent, onAccent, tint],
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
  const windowTint = React.useMemo(
    () => (tintWindows ? wallpaperTint(wallpaper, dark, wallpaperBehavior, solar) : undefined),
    [tintWindows, wallpaper, dark, wallpaperBehavior, solar],
  );
  const resolvedKeyStyle = React.useMemo(
    () => keyStyle({ keyboard: wishes.keyboard }),
    [wishes.keyboard],
  );
  return (
    <KgxUiThemeScope
      mode={dark ? 'dark' : 'light'}
      glassStrength={strength}
      selectionColor={selectionColor}
      reducedMotion={wishes.lock?.reducedMotion}
      reducedTransparency={wishes.lock?.opaque}
      contrast={wishes.lock?.contrast ? 1 : contrast}
      fontFamilies={fontFamilies}
      windowTint={windowTint}
      selection={selection}
      caret={shown}
    >
      <Tint value={tint}>
        <KeyStyleScope style={resolvedKeyStyle}>
          {wishes.timeLocale ? (
            <SystemTimeLocaleProvider value={wishes.timeLocale}>
              {children}
            </SystemTimeLocaleProvider>
          ) : (
            children
          )}
        </KeyStyleScope>
      </Tint>
    </KgxUiThemeScope>
  );
}

interface ThemeSlice {
  readonly wishes: Wishes;
  readonly wallpaper: WallpaperName;
}

const sameThemeSlice = (a: ThemeSlice, b: ThemeSlice): boolean =>
  a.wallpaper === b.wallpaper &&
  a.wishes.timeLocale === b.wishes.timeLocale &&
  a.wishes.lock === b.wishes.lock &&
  a.wishes.options === b.wishes.options &&
  a.wishes.dark === b.wishes.dark &&
  a.wishes.accent === b.wishes.accent &&
  a.wishes.onAccent === b.wishes.onAccent &&
  a.wishes.tintColors === b.wishes.tintColors &&
  a.wishes.caret === b.wishes.caret &&
  a.wishes.strength === b.wishes.strength &&
  a.wishes.contrast === b.wishes.contrast &&
  a.wishes.tintWindows === b.wishes.tintWindows &&
  a.wishes.wallpaper === b.wishes.wallpaper &&
  a.wishes.wallpaperBehavior === b.wishes.wallpaperBehavior &&
  a.wishes.wallpaperAllSpaces === b.wishes.wallpaperAllSpaces &&
  a.wishes.keyboard === b.wishes.keyboard &&
  a.wishes.fonts.ui === b.wishes.fonts.ui &&
  a.wishes.fonts.mono === b.wishes.fonts.mono &&
  a.wishes.fonts.emoji === b.wishes.fonts.emoji;

/** Everything under the look of the space in front. */
export function InFront({ children }: { readonly children: React.ReactNode }) {
  const { wishes, wallpaper } = useShellSelector<ThemeSlice>(({ desktop, wishes: current }) => {
    const space = spaceOn(desktop, desktop.screen);
    return {
      wishes: current,
      wallpaper:
        !current.wallpaperAllSpaces && isWallpaper(space?.wallpaper)
          ? space.wallpaper
          : current.wallpaper,
    };
  }, sameThemeSlice);
  return (
    <Themed wishes={wishes} wallpaper={wallpaper}>
      {children}
    </Themed>
  );
}
