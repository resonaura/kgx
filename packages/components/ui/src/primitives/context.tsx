/*
 * KazumiGX.
 * Copyright © 2026 Andrii Vynohradov. All rights reserved.
 * Licensed under the Apache License, Version 2.0; see LICENSE.
 * SPDX-License-Identifier: Apache-2.0.
 */

import * as React from 'react';
import { createKgxUiTheme } from '../generated/index.js';
import {
  sanitizeLiquidGlassSettings,
  type PersistentBarGlassConfig,
  type ViewportMetrics,
} from '@kgx/ir';
import { createDefaultShaderRegistry, mergeCaretStyle, type CaretStyleSpec } from '@kgx/ir';
import type { ThemeMode, UiNode, UiTheme } from '@kgx/ir';
import { Theme } from '@kgx/ir';
import {
  resolveCaretCssColor,
  resolveSelectionCssColor,
  resolveThemeCssVariables,
  type RenderContext,
  type PortalPort,
} from '@kgx/host';
import { DOM_HOST_ADAPTER } from '@kgx/renderer-dom';
import { ensureDomResetStyle } from '@kgx/renderer-dom';
import type { UiContentHost, UiHostAdapter } from '@kgx/host';
import { NativeSceneGraphRenderer, type KgxSceneGraphIR } from '@kgx/renderer-mobile/compilers';
import { ReactDomRenderer } from '@kgx/renderer-dom';
import {
  ReactNativeRenderer,
  type ReactNativeElementDescriptor,
} from '@kgx/renderer-mobile/compilers';
import type { KgxStyleSheet, StyleSlotMap } from '../styles/sheet.js';
import { RouterProvider } from '../router/context.js';
import { resolveDesign, type DesignSelection, type DesignState } from '../design/resolve.js';
import { resolveCaretStyleSetting, resolveSelectionColorSetting } from '../design/caret.js';
import { contrastWindowTheme, tintWindowTheme, type WindowTint } from '../tokens/window.js';
import type { WindowChromeSettings } from '../tokens/chrome.js';
import type { ControlSize } from '../tokens/controls.js';
import type { HapticPort } from '../controls/haptics.js';
import type { SkeletonAnimationType } from './feedback/skeleton.js';
import { KgxIconProvider } from './icons/context.js';
import type { KgxUiProviderProps } from './provider/props.js';
import { KgxUiContext } from './provider/context.js';

export type { KgxUiProviderProps } from './provider/props.js';
import { BROWSER_ADAPTIVE_SOURCE, readViewportMetrics } from '../adaptive/browser.js';
import { AdaptiveContext, useProvidedAdaptiveStore, WindowContext } from '../adaptive/context.js';
import { overWindow } from '../adaptive/window.js';
import { useProviderViewport } from '../adaptive/viewport.js';

const DEFAULT_DARK_THEME = createKgxUiTheme('dark');
const DEFAULT_LIGHT_THEME = createKgxUiTheme('light');
const DEFAULT_CARET = resolveCaretStyleSetting(undefined, undefined);
const DEFAULT_SELECTION = resolveSelectionColorSetting(undefined, undefined);

function readDocumentThemeMode(): ThemeMode {
  if (typeof document === 'undefined') return 'dark';
  return document.documentElement.dataset.theme === 'light' ? 'light' : 'dark';
}

/** The document's explicit `data-theme`, or undefined when it states none. */
function readDocumentThemePreference(): ThemeMode | undefined {
  if (typeof document === 'undefined') return undefined;
  const value = document.documentElement.dataset.theme;
  return value === 'light' || value === 'dark' ? value : undefined;
}

const EMPTY_DESIGN_SELECTION: DesignSelection = {};

/**
 * Application services carried by the UI context (Haus adds its brand-icon port, for example).
 * Augment it with declaration merging and pass values through `KgxUiProvider`'s `extensions`;
 * they are spread onto the context value, so `useKgxUi().<name>` reads them directly. The kit's own
 * entry is declared here: an augmentation inside the package hides the application's in some builds.
 */
export interface UiContextExtensions {
  /** Shared default for loading placeholders; individual Skeleton props take precedence. */
  readonly skeletonAnimationType?: SkeletonAnimationType;
}

export interface KgxUiContextValue extends RenderContext, Partial<UiContextExtensions> {
  readonly themeDefinition: Theme;
  /** Root theme from the enclosing `KgxUiProvider`, unaffected by `KgxUiThemeScope`. */
  readonly globalTheme: UiTheme;
  readonly globalThemeDefinition: Theme;
  readonly liquidGlass?: PersistentBarGlassConfig;
  /** Active KGX theme; undefined means the kit draws its built-in (Haus/Mizu) skin. */
  readonly design?: DesignState;
  readonly host: UiHostAdapter;
  readonly contentHost: UiContentHost;
  readonly portal?: PortalPort;
  /** Override automatic sizing of switches, sliders and pickers. */
  readonly controlSize?: ControlSize;
  /** Optional global window chrome customization (button style, traffic light look, placement). */
  readonly windowChrome?: WindowChromeSettings;
  readonly haptics?: HapticPort;
  readonly domRenderer: ReactDomRenderer;
  readonly nativeRenderer: NativeSceneGraphRenderer;
  readonly reactNativeRenderer: ReactNativeRenderer;
  readonly compileToNativeIR: (node: UiNode) => KgxSceneGraphIR;
  readonly compileToReactNative: (node: UiNode) => ReactNativeElementDescriptor;
}

const DEFAULT_SHADER_REGISTRY = createDefaultShaderRegistry();
const DOM_RENDERER = new ReactDomRenderer();
const NATIVE_RENDERER = new NativeSceneGraphRenderer();
const RN_RENDERER = new ReactNativeRenderer();

export function useKgxUi(): KgxUiContextValue {
  const existing = React.useContext(KgxUiContext);
  const [fallbackViewport, setFallbackViewport] =
    React.useState<ViewportMetrics>(readViewportMetrics);

  React.useEffect(() => {
    if (existing || typeof document === 'undefined' || typeof window === 'undefined')
      return undefined;
    const onResize = () => setFallbackViewport(readViewportMetrics());
    window.addEventListener('resize', onResize, { passive: true });
    return () => window.removeEventListener('resize', onResize);
  }, [existing]);

  return React.useMemo<KgxUiContextValue>(() => {
    if (existing) return existing;
    const theme = readDocumentThemeMode() === 'light' ? DEFAULT_LIGHT_THEME : DEFAULT_DARK_THEME;
    const ctx: RenderContext = {
      theme,
      viewport: fallbackViewport,
      shaderRegistry: DEFAULT_SHADER_REGISTRY,
      caret: DEFAULT_CARET,
      selectionColor: DEFAULT_SELECTION,
    };
    return {
      ...ctx,
      themeDefinition: Theme.default,
      globalTheme: theme,
      globalThemeDefinition: Theme.default,
      host: DOM_HOST_ADAPTER,
      contentHost: DOM_HOST_ADAPTER,
      domRenderer: DOM_RENDERER,
      nativeRenderer: NATIVE_RENDERER,
      reactNativeRenderer: RN_RENDERER,
      compileToNativeIR: (node: UiNode) => NATIVE_RENDERER.render(node, ctx),
      compileToReactNative: (node: UiNode) => RN_RENDERER.render(node, ctx),
    };
  }, [existing, fallbackViewport]);
}

/** Resolves a pure TypeScript `KgxStyleSheet` against the active theme and viewport. */
export function useKgxStyles<TSlots extends StyleSlotMap, TProps = void>(
  sheet: KgxStyleSheet<TSlots, TProps>,
  props: TProps,
): TSlots {
  const { theme, viewport } = useKgxUi();
  return sheet.resolve(theme, props, viewport);
}

export function KgxUiThemeScope({
  mode,
  theme: themeOverride,
  windowTint,
  contrast,
  glassStrength,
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
  /** Of the design, in place of that of the provider: another accent, for one. Keep its identity. */
  readonly selection?: DesignSelection;
  /** Over the caret of the provider. Keep its identity. */
  readonly caret?: CaretStyleSpec;
  readonly children: React.ReactNode;
}): React.ReactElement {
  const parent = useKgxUi();
  const value = React.useMemo(() => {
    const tint = parent.viewport.highContrast ? undefined : windowTint;
    const effectiveContrast = contrast ?? parent.design?.contrast;
    const contrastChanged = (effectiveContrast ?? 0) !== (parent.design?.contrast ?? 0);
    const design =
      parent.design &&
      (tint || contrastChanged || selection || parent.design.resolved.appearance !== mode)
        ? resolveDesign(
            parent.design.source,
            selection ?? parent.design.selection,
            mode,
            parent.viewport,
            parent.design.liquidGlass,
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
    const activeDefinition =
      strength === undefined || found.definition.blur?.strength === strength
        ? found
        : found.extend({ blur: { strength } });
    if (!caret && parent.theme.mode === mode && activeDefinition === parent.themeDefinition)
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
      viewport: parent.viewport,
      shaderRegistry: parent.shaderRegistry,
      ...(shownCaret ? { caret: shownCaret } : {}),
      ...(parent.selectionColor !== undefined ? { selectionColor: parent.selectionColor } : {}),
    };
    return {
      ...parent,
      ...context,
      themeDefinition: activeDefinition,
      design,
      compileToNativeIR: (node: UiNode) => parent.nativeRenderer.render(node, context),
      compileToReactNative: (node: UiNode) => parent.reactNativeRenderer.render(node, context),
    };
  }, [parent, mode, themeOverride, windowTint, contrast, glassStrength, selection, caret]);
  return <KgxUiContext.Provider value={value}>{children}</KgxUiContext.Provider>;
}

export function KgxUiProvider({
  mode = 'auto',
  theme: legacyThemeDefinition = Theme.default,
  design,
  designSelection = EMPTY_DESIGN_SELECTION,
  windowTint,
  contrast,
  liquidGlass,
  reducedTransparency,
  viewport: viewportOverride,
  viewportWidth,
  viewportHeight,
  adaptive,
  host = DOM_HOST_ADAPTER,
  contentHost = host,
  portal,
  extensions,
  caret,
  selectionColor,
  overscroll: ownOverscroll,
  controlSize,
  windowChrome,
  haptics,
  customShaders,
  iconPack,
  icons,
  iconOptions,
  router,
  children,
}: KgxUiProviderProps): React.ReactElement {
  const readDom = host === contentHost && host.target === 'react-dom';
  // Document-wide theme variables belong to the outermost provider; nested scopes must not
  // overwrite the page's theme.
  const outer = React.useContext(KgxUiContext);
  const outermost = outer === null;
  const overscroll = ownOverscroll ?? outer?.overscroll;
  const viewport = useProviderViewport(readDom, adaptive);
  const [autoMode, setAutoMode] = React.useState<ThemeMode>(() =>
    readDom && mode === 'auto' ? readDocumentThemeMode() : 'dark',
  );

  React.useEffect(() => {
    if (readDom && typeof document !== 'undefined') ensureDomResetStyle(document);
  }, [readDom]);

  React.useEffect(() => {
    if (
      mode !== 'auto' ||
      !readDom ||
      typeof document === 'undefined' ||
      typeof MutationObserver === 'undefined'
    )
      return undefined;
    setAutoMode(readDocumentThemeMode());
    const observer = new MutationObserver(() => setAutoMode(readDocumentThemeMode()));
    observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ['data-theme'],
    });
    return () => observer.disconnect();
  }, [mode, readDom]);

  const shaderRegistry = React.useMemo(() => {
    if (!customShaders?.length) return DEFAULT_SHADER_REGISTRY;
    const reg = createDefaultShaderRegistry();
    for (const shader of customShaders) {
      reg.register(shader);
    }
    return reg;
  }, [customShaders]);

  const legacyMode: ThemeMode = mode === 'auto' ? autoMode : mode;

  const effectiveViewport = React.useMemo<ViewportMetrics>(
    () => ({
      ...viewport,
      ...viewportOverride,
      ...(viewportWidth !== undefined && viewportWidth > 0 ? { width: viewportWidth } : {}),
      ...(viewportHeight !== undefined && viewportHeight > 0 ? { height: viewportHeight } : {}),
      ...(reducedTransparency !== undefined ? { reducedTransparency } : {}),
    }),
    [reducedTransparency, viewport, viewportOverride, viewportWidth, viewportHeight],
  );

  const room = useProvidedAdaptiveStore(
    adaptive,
    readDom ? BROWSER_ADAPTIVE_SOURCE : undefined,
    effectiveViewport,
  );

  const resolvedLiquidGlass = React.useMemo<PersistentBarGlassConfig | undefined>(() => {
    if (!liquidGlass) return undefined;
    const sanitized = sanitizeLiquidGlassSettings(liquidGlass);
    return 'blurPx' in liquidGlass && liquidGlass.blurPx !== undefined
      ? { ...sanitized, blurPx: liquidGlass.blurPx }
      : sanitized;
  }, [liquidGlass]);

  const designState = React.useMemo<DesignState | undefined>(() => {
    if (!design) return undefined;
    const appearance =
      mode !== 'auto' ? mode : readDom && readDocumentThemePreference() ? autoMode : undefined;
    return resolveDesign(
      design,
      designSelection,
      appearance,
      effectiveViewport,
      resolvedLiquidGlass,
      windowTint,
      contrast,
    );
  }, [
    design,
    designSelection,
    mode,
    readDom,
    autoMode,
    effectiveViewport,
    resolvedLiquidGlass,
    windowTint,
    contrast,
  ]);
  const themeDefinition = React.useMemo(
    () =>
      designState?.resolved.definition ??
      contrastWindowTheme(
        tintWindowTheme(legacyThemeDefinition, effectiveViewport.highContrast ? false : windowTint),
        contrast,
      ),
    [designState, legacyThemeDefinition, effectiveViewport.highContrast, windowTint, contrast],
  );
  const resolvedMode: ThemeMode = designState ? designState.resolved.appearance : legacyMode;
  const resolvedCaret = React.useMemo(
    () => resolveCaretStyleSetting(caret, designState),
    [caret, designState],
  );
  const resolvedSelection = React.useMemo(
    () => resolveSelectionColorSetting(selectionColor, designState),
    [selectionColor, designState],
  );
  const activeTheme = React.useMemo<UiTheme>(
    () =>
      themeDefinition === Theme.default
        ? resolvedMode === 'light'
          ? DEFAULT_LIGHT_THEME
          : DEFAULT_DARK_THEME
        : createKgxUiTheme(resolvedMode, themeDefinition),
    [themeDefinition, resolvedMode],
  );

  React.useEffect(() => {
    if (!readDom || !outermost || typeof document === 'undefined') return undefined;
    const vars = resolveThemeCssVariables(themeDefinition, resolvedMode);
    const root = document.documentElement;
    for (const [key, val] of Object.entries(vars)) {
      root.style.setProperty(key, val);
    }
    if (vars['--kgx-text-primary']) {
      root.style.color = vars['--kgx-text-primary'];
    }
    root.style.setProperty(
      '--kgx-caret-color',
      resolveCaretCssColor(resolvedCaret, activeTheme, false),
    );
    root.style.setProperty(
      '--kgx-selection-color',
      resolveSelectionCssColor(resolvedSelection, activeTheme, false),
    );
    root.style.colorScheme = resolvedMode;
    return undefined;
  }, [
    readDom,
    outermost,
    themeDefinition,
    resolvedMode,
    activeTheme,
    resolvedCaret,
    resolvedSelection,
  ]);

  const value = React.useMemo<KgxUiContextValue>(() => {
    const theme = activeTheme;
    const ctx: RenderContext = {
      theme,
      viewport: effectiveViewport,
      shaderRegistry,
      caret: resolvedCaret,
      selectionColor: resolvedSelection,
      overscroll,
    };
    return {
      ...extensions,
      ...ctx,
      themeDefinition,
      globalTheme: theme,
      globalThemeDefinition: themeDefinition,
      liquidGlass: resolvedLiquidGlass,
      design: designState,
      host,
      contentHost,
      portal: overWindow(portal ?? contentHost.portal),
      controlSize,
      windowChrome,
      haptics,
      domRenderer: DOM_RENDERER,
      nativeRenderer: NATIVE_RENDERER,
      reactNativeRenderer: RN_RENDERER,
      compileToNativeIR: (node: UiNode) => NATIVE_RENDERER.render(node, ctx),
      compileToReactNative: (node: UiNode) => RN_RENDERER.render(node, ctx),
    };
  }, [
    activeTheme,
    resolvedCaret,
    resolvedSelection,
    overscroll,
    themeDefinition,
    designState,
    resolvedLiquidGlass,
    effectiveViewport,
    shaderRegistry,
    host,
    contentHost,
    portal,
    extensions,
    controlSize,
    windowChrome,
    haptics,
  ]);

  const resolvedIconPack = icons ?? iconPack;
  const withIcons =
    resolvedIconPack || iconOptions ? (
      <KgxIconProvider iconPack={resolvedIconPack} iconOptions={iconOptions}>
        {children}
      </KgxIconProvider>
    ) : (
      children
    );
  const content = router ? <RouterProvider router={router}>{withIcons}</RouterProvider> : withIcons;

  return (
    <WindowContext.Provider value={room.window}>
      <AdaptiveContext.Provider value={room.store}>
        <KgxUiContext.Provider value={value}>
          {host === contentHost ? (host.renderShaderDefs?.(shaderRegistry) ?? null) : null}
          {content}
        </KgxUiContext.Provider>
      </AdaptiveContext.Provider>
    </WindowContext.Provider>
  );
}
