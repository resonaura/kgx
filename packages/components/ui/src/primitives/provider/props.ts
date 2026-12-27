/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type * as React from 'react';
import type {
  CaretStyleSpec,
  ColorValue,
  LiquidGlassSettings,
  PersistentBarGlassConfig,
  ShaderPassDescriptor,
  Theme,
  ThemeMode,
  ThemePalette,
  ViewportMetrics,
} from '@kgx/ir';
import type { OverscrollSpec, UiContentHost, UiHostAdapter, PortalPort } from '@kgx/host';
import type { AdaptiveFacts, AdaptiveSource } from '../../adaptive/store.js';
import type { HapticPort } from '../../controls/haptics.js';
import type { DesignSelection, DesignSource } from '../../design/resolve.js';
import type { KgxRouter } from '../../router/router.js';
import type { WallpaperManager } from '@kgx/theme';
import type { WindowChromeSettings } from '../../tokens/chrome.js';
import type { ControlSize } from '../../tokens/controls.js';
import type { WindowTint } from '../../tokens/window.js';
import type { UiContextExtensions } from '../context.js';
import type { IconPackId, IconPackOptions, IconProvider } from '../icons/types.js';

export interface KgxUiProviderProps {
  /** Off by default. True uses the accent. A host may pass an explicit wallpaper color. */
  readonly windowTint?: WindowTint;
  /** UI color contrast from `0` (standard) to `1` (maximum, pitch-black dark / crisp-white light). */
  readonly contrast?: number;
  /** Runtime font-family overrides (`sans`, `display`, `mono`, `emoji`). */
  readonly fontFamilies?: Partial<ThemePalette['fontFamilies']>;
  readonly mode?: ThemeMode | 'auto';
  readonly theme?: Theme;
  /**
   * KGX theme or preset that styles the kit through component contracts and slots. Its palette
   * replaces `theme`; appearance follows `mode` (`auto` without a document preference uses the
   * theme's default). Omit it for the built-in Haus/Mizu skin.
   */
  readonly design?: DesignSource;
  /** Memoize this object: its identity is a dependency of the resolved design. */
  readonly designSelection?: DesignSelection;
  readonly liquidGlass?: Partial<LiquidGlassSettings> | PersistentBarGlassConfig;
  readonly reducedTransparency?: boolean;
  readonly viewport?: Partial<ViewportMetrics>;
  readonly viewportWidth?: number;
  readonly viewportHeight?: number;
  /**
   * Where the adaptive environment comes from: a platform source, or facts to put over the
   * page's own. Memoize it. Nested providers share the outer one unless they name their own.
   */
  readonly adaptive?: AdaptiveSource | AdaptiveFacts;
  readonly host?: UiHostAdapter;
  readonly contentHost?: UiContentHost;
  readonly portal?: PortalPort;
  /** Memoize this object: its identity is a dependency of the context value. */
  readonly extensions?: Partial<UiContextExtensions>;
  /** Caret shape, glow, prismatic gradient and animation; design `caret.*` tokens layer under it. */
  readonly caret?: CaretStyleSpec;
  /** Text selection wash; defaults to design `selection.color`, then the accent at 35% alpha. */
  readonly selectionColor?: ColorValue | string;
  /** How scroll surfaces move past their edges; `false` stops hard. Inherited by nested scopes. */
  readonly overscroll?: OverscrollSpec | false;
  /** Override automatic sizing of switches, sliders and pickers. */
  readonly controlSize?: ControlSize;
  /**
   * Optional global window chrome customization: button style (`theme` | `traffic-lights` |
   * `classic`), traffic light look (`glass` | `flat` | `aqua`), and titlebar placement.
   * Omit to preserve each theme's built-in chrome (including Mizu).
   */
  readonly windowChrome?: WindowChromeSettings;
  readonly haptics?: HapticPort;
  readonly customShaders?: readonly ShaderPassDescriptor[];
  /** Built-in icon pack id or custom `IconProvider` for all semantic UI icons inside this tree. */
  readonly iconPack?: IconPackId | IconProvider;
  /** Alias for `iconPack`. */
  readonly icons?: IconPackId | IconProvider;
  /** Pack-specific customization options (e.g. Material Symbols `style`/`filled`, Phosphor `weight`, `strokeWidth`). */
  readonly iconOptions?: IconPackOptions;
  /** Optional shared cross-platform KGX router provided to this UI tree and secondary hosts. */
  readonly router?: KgxRouter;
  /** Optional global wallpaper & solar appearance manager shared across all surfaces. */
  readonly wallpaperManager?: WallpaperManager;
  readonly children?: React.ReactNode;
}
