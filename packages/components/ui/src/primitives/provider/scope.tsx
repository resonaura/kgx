/*
 * KazumiGX.
 * Copyright © 2026 Andrii Vynohradov. All rights reserved.
 * Licensed under the Apache License, Version 2.0; see LICENSE.
 * SPDX-License-Identifier: Apache-2.0.
 */

import * as React from 'react';
import {
  mergeCaretStyle,
  Theme,
  type CaretStyleSpec,
  type ColorValue,
  type ThemeMode,
  type ThemePalette,
  type UiNode,
} from '@kgx/ir';
import type { RenderContext } from '@kgx/host';
import { createKgxUiTheme } from '../../generated/index.js';
import { resolveDesign, withFontFamilies, type DesignSelection } from '../../design/resolve.js';
import { contrastWindowTheme, tintWindowTheme, type WindowTint } from '../../tokens/window.js';
import { KgxUiContext } from './context.js';
import { useKgxUi } from '../context.js';

const DEFAULT_DARK_THEME = createKgxUiTheme('dark');
const DEFAULT_LIGHT_THEME = createKgxUiTheme('light');

export function KgxUiThemeScope({
  mode,
  theme: themeOverride,
  windowTint,
  contrast,
  glassStrength,
  reducedMotion,
  reducedTransparency,
  selectionColor,
  fontFamilies,
  selection,
  caret,
  children,
}: {
  readonly mode: ThemeMode;
  readonly theme?: Theme;
  /** As that of the provider, for a part of the page. */
  readonly windowTint?: WindowTint;
  /** UI color contrast from `0` (standard) to `1` (maximum). */
  readonly contrast?: number;
  /** How frosted glass is, from 0 to 1, here and in the scopes inside. */
  readonly glassStrength?: number;
  readonly reducedMotion?: boolean;
  readonly reducedTransparency?: boolean;
  readonly selectionColor?: ColorValue;
  /** Runtime font-family overrides (`sans`, `display`, `mono`, `emoji`). */
  readonly fontFamilies?: Partial<ThemePalette['fontFamilies']>;
  /** Of the design, in place of that of the provider: another accent, for one. Keep its identity. */
  readonly selection?: DesignSelection;
  /** Over the caret of the provider. Keep its identity. */
  readonly caret?: CaretStyleSpec;
  readonly children: React.ReactNode;
}): React.ReactElement {
  const parent = useKgxUi();
  const value = React.useMemo(() => {
    const viewport =
      reducedMotion || reducedTransparency
        ? {
            ...parent.viewport,
            reducedMotion: !!reducedMotion || parent.viewport.reducedMotion,
            reducedTransparency: !!reducedTransparency || parent.viewport.reducedTransparency,
          }
        : parent.viewport;
    // Controls built by recipes and controls built directly by the kit share one profile.
    const inherited = parent.liquidGlass ?? parent.design?.liquidGlass;
    const liquidGlass =
      glassStrength === undefined
        ? inherited
        : { enabled: true, ...inherited, blurPx: undefined, sliderMode: glassStrength };
    const tint = parent.viewport.highContrast ? undefined : windowTint;
    const effectiveContrast = contrast ?? parent.design?.contrast;
    const contrastChanged = (effectiveContrast ?? 0) !== (parent.design?.contrast ?? 0);
    const design =
      parent.design &&
      (viewport !== parent.viewport ||
        liquidGlass !== inherited ||
        tint ||
        contrastChanged ||
        selection ||
        parent.design.resolved.appearance !== mode)
        ? resolveDesign(
            parent.design.source,
            selection ?? parent.design.selection,
            mode,
            viewport,
            liquidGlass,
            tint,
            effectiveContrast,
          )
        : parent.design;
    const found =
      themeOverride ??
      (design
        ? design.resolved.definition
        : contrastWindowTheme(tintWindowTheme(parent.themeDefinition, tint), contrast));
    const strength = glassStrength ?? parent.themeDefinition.definition.blur?.strength;
    const withBlur =
      strength === undefined || found.definition.blur?.strength === strength
        ? found
        : found.extend({ blur: { strength } });
    const activeDefinition = withFontFamilies(
      withBlur,
      fontFamilies ?? parent.themeDefinition.definition.fontFamilies,
    );
    if (
      liquidGlass === inherited &&
      !caret &&
      !selectionColor &&
      !reducedMotion &&
      !reducedTransparency &&
      parent.theme.mode === mode &&
      activeDefinition === parent.themeDefinition
    )
      return parent;
    const shownCaret = caret ? mergeCaretStyle(parent.caret, caret) : parent.caret;
    const theme =
      activeDefinition === Theme.default
        ? mode === 'light'
          ? DEFAULT_LIGHT_THEME
          : DEFAULT_DARK_THEME
        : createKgxUiTheme(mode, activeDefinition);
    const context: RenderContext = {
      theme,
      viewport,
      shaderRegistry: parent.shaderRegistry,
      ...(shownCaret ? { caret: shownCaret } : {}),
      ...(selectionColor
        ? { selectionColor }
        : parent.selectionColor !== undefined
          ? { selectionColor: parent.selectionColor }
          : {}),
    };
    return {
      ...parent,
      ...context,
      liquidGlass,
      themeDefinition: activeDefinition,
      design,
      compileToNativeIR: (node: UiNode) => parent.nativeRenderer.render(node, context),
      compileToReactNative: (node: UiNode) => parent.reactNativeRenderer.render(node, context),
    };
  }, [
    parent,
    mode,
    themeOverride,
    windowTint,
    contrast,
    glassStrength,
    reducedMotion,
    reducedTransparency,
    selectionColor,
    fontFamilies,
    selection,
    caret,
  ]);
  return <KgxUiContext.Provider value={value}>{children}</KgxUiContext.Provider>;
}
