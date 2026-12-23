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
  type CaretStyleSpec,
  type ColorValue,
  type LiquidGlassSettings,
  type PersistentBarGlassConfig,
  type ViewportMetrics,
} from '@kgx/ir';
import { createDefaultShaderRegistry, type ShaderPassDescriptor } from '@kgx/ir';
import type { ThemeMode, UiNode, UiTheme } from '@kgx/ir';
import { Theme } from '@kgx/ir';
import {
  resolveCaretCssColor,
  resolveSelectionCssColor,
  resolveThemeCssVariables,
  type RenderContext,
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
import type { KgxRouter } from '../router/router.js';
import {
  resolveDesign,
  type DesignSelection,
  type DesignSource,
  type DesignState,
} from '../design/resolve.js';
import { resolveCaretStyleSetting, resolveSelectionColorSetting } from '../design/caret.js';
import { tintWindowTheme, type WindowTint } from '../tokens/window.js';
import type { WindowChromeSettings } from '../tokens/chrome.js';
import type { ControlSize } from '../tokens/controls.js';
import type { HapticPort } from '../controls/haptics.js';
import { KgxIconProvider } from './icons/context.js';
import type { IconPackId, IconPackOptions, IconProvider } from './icons/types.js';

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

function readViewportMetrics(): ViewportMetrics {
  if (typeof document === 'undefined' || typeof window === 'undefined') {
    return {
      width: 1440,
      height: 900,
      dpr: 2,
      reducedMotion: false,
      reducedTransparency: false,
      highContrast: false,
    };
  }
  const hasMatchMedia = typeof window.matchMedia === 'function';
  return {
    width: window.innerWidth || 1440,
    height: window.innerHeight || 900,
    dpr: window.devicePixelRatio || 1,
    reducedMotion: hasMatchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches,
    reducedTransparency:
      hasMatchMedia && window.matchMedia('(prefers-reduced-transparency: reduce)').matches,
    highContrast: hasMatchMedia && window.matchMedia('(prefers-contrast: more)').matches,
  };
}

/**
 * Application services carried by the UI context (Haus adds its brand-icon port, for example).
 * Augment it with declaration merging and pass values through `KgxUiProvider`'s `extensions`;
 * they are spread onto the context value, so `useKgxUi().<name>` reads them directly.
 */
export interface UiContextExtensions {}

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
  readonly portal?: (node: React.ReactNode) => React.ReactNode;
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

const KgxUiContext = React.createContext<KgxUiContextValue | null>(null);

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
  children,
}: {
  readonly mode: ThemeMode;
  readonly theme?: Theme;
  readonly children: React.ReactNode;
}): React.ReactElement {
  const parent = useKgxUi();
  const value = React.useMemo(() => {
    const design =
      parent.design && parent.design.resolved.appearance !== mode
        ? resolveDesign(
            parent.design.source,
            parent.design.selection,
            mode,
            parent.viewport,
            parent.design.liquidGlass,
          )
        : parent.design;
    const activeDefinition =
      themeOverride ?? (design ? design.resolved.definition : parent.themeDefinition);
    if (parent.theme.mode === mode && activeDefinition === parent.themeDefinition) return parent;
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
      ...(parent.caret ? { caret: parent.caret } : {}),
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
  }, [parent, mode, themeOverride]);
  return <KgxUiContext.Provider value={value}>{children}</KgxUiContext.Provider>;
}

export interface KgxUiProviderProps {
  /** Off by default. True uses the accent. A host may pass an explicit wallpaper color. */
  readonly windowTint?: WindowTint;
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
  readonly host?: UiHostAdapter;
  readonly contentHost?: UiContentHost;
  readonly portal?: (node: React.ReactNode) => React.ReactNode;
  /** Memoize this object: its identity is a dependency of the context value. */
  readonly extensions?: Partial<UiContextExtensions>;
  /** Caret shape, glow, prismatic gradient and animation; design `caret.*` tokens layer under it. */
  readonly caret?: CaretStyleSpec;
  /** Text selection wash; defaults to design `selection.color`, then the accent at 35% alpha. */
  readonly selectionColor?: ColorValue | string;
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
  readonly children?: React.ReactNode;
}

export function KgxUiProvider({
  mode = 'auto',
  theme: legacyThemeDefinition = Theme.default,
  design,
  designSelection = EMPTY_DESIGN_SELECTION,
  windowTint,
  liquidGlass,
  reducedTransparency,
  viewport: viewportOverride,
  viewportWidth,
  viewportHeight,
  host = DOM_HOST_ADAPTER,
  contentHost = host,
  portal,
  extensions,
  caret,
  selectionColor,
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
  const outermost = React.useContext(KgxUiContext) === null;
  const [viewport, setViewport] = React.useState<ViewportMetrics>(readViewportMetrics);
  const [autoMode, setAutoMode] = React.useState<ThemeMode>(() =>
    readDom && mode === 'auto' ? readDocumentThemeMode() : 'dark',
  );

  React.useEffect(() => {
    if (!readDom || typeof document === 'undefined' || typeof window === 'undefined')
      return undefined;
    ensureDomResetStyle(document);
    const onResize = () => setViewport(readViewportMetrics());
    window.addEventListener('resize', onResize, { passive: true });
    return () => window.removeEventListener('resize', onResize);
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
  ]);
  const themeDefinition = React.useMemo(
    () =>
      designState?.resolved.definition ??
      tintWindowTheme(legacyThemeDefinition, effectiveViewport.highContrast ? false : windowTint),
    [designState, legacyThemeDefinition, effectiveViewport.highContrast, windowTint],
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
      portal,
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
    <KgxUiContext.Provider value={value}>
      {host === contentHost ? (host.renderShaderDefs?.(shaderRegistry) ?? null) : null}
      {content}
    </KgxUiContext.Provider>
  );
}
