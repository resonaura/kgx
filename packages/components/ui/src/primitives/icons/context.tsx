/* SPDX-License-Identifier: Apache-2.0. */
import * as React from 'react';
import { getDefaultIconOptions, resolveIconOptions } from './factories.js';
import { lucideIconProvider } from './packs/core.js';
import { resolveIconProvider } from './registry.js';
import type { IconOptionValue, IconPackId, IconPackOptions, IconProvider } from './types.js';

interface IconContextState {
  readonly provider: IconProvider;
  readonly options: Readonly<Record<string, IconOptionValue>>;
}

const DEFAULT_STATE: IconContextState = {
  provider: lucideIconProvider,
  options: getDefaultIconOptions(lucideIconProvider),
};

const IconProviderContext = React.createContext<IconContextState>(DEFAULT_STATE);

export function useIconProvider(): IconProvider {
  return React.useContext(IconProviderContext).provider;
}

/** Returns the active pack-specific customization options resolved against the current provider's defaults. */
export function useIconOptions(): Readonly<Record<string, IconOptionValue>> {
  return React.useContext(IconProviderContext).options;
}

export interface KgxIconProviderProps {
  /** Select a built-in pack id (`'lucide'`, `'material-symbols'`, `'fluent'`, ...) or pass a custom `IconProvider`. */
  readonly iconPack?: IconPackId | IconProvider;
  /** Alias for `iconPack`. */
  readonly value?: IconPackId | IconProvider;
  /** Pack-specific customization options (e.g. Material Symbols `style`/`filled`, Phosphor `weight`, `strokeWidth`). */
  readonly iconOptions?: IconPackOptions;
  readonly children?: React.ReactNode;
}

/** Provides an icon library and its pack-specific customization options across all nested KGX components. */
export function KgxIconProvider({
  iconPack,
  value,
  iconOptions,
  children,
}: KgxIconProviderProps): React.ReactElement {
  const parent = React.useContext(IconProviderContext);
  const selected = value ?? iconPack;
  const active = selected !== undefined ? resolveIconProvider(selected) : parent.provider;
  const mergedRaw =
    selected !== undefined && active.id !== parent.provider.id
      ? iconOptions
      : iconOptions
        ? { ...parent.options, ...iconOptions }
        : parent.options;
  const options = React.useMemo(() => resolveIconOptions(active, mergedRaw), [active, mergedRaw]);
  const state = React.useMemo<IconContextState>(
    () => ({ provider: active, options }),
    [active, options],
  );
  return <IconProviderContext.Provider value={state}>{children}</IconProviderContext.Provider>;
}
