/* SPDX-License-Identifier: Apache-2.0. */
import * as React from 'react';
import { lucideIconProvider } from './packs/core.js';
import { resolveIconProvider } from './registry.js';
import type { IconPackId, IconProvider } from './types.js';

const IconProviderContext = React.createContext<IconProvider>(lucideIconProvider);

export function useIconProvider(): IconProvider {
  return React.useContext(IconProviderContext);
}

export interface KgxIconProviderProps {
  /** Select a built-in pack id (`'lucide'`, `'material-symbols'`, `'fluent'`, ...) or pass a custom `IconProvider`. */
  readonly iconPack?: IconPackId | IconProvider;
  /** Alias for `iconPack`. */
  readonly value?: IconPackId | IconProvider;
  readonly children?: React.ReactNode;
}

/** Provides an icon library across all nested KGX components without changing component usage. */
export function KgxIconProvider({
  iconPack,
  value,
  children,
}: KgxIconProviderProps): React.ReactElement {
  const active = resolveIconProvider(value ?? iconPack);
  return <IconProviderContext.Provider value={active}>{children}</IconProviderContext.Provider>;
}
