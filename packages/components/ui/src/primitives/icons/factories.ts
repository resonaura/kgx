/* SPDX-License-Identifier: Apache-2.0. */
import type { IconifyIconData, IconPackId, IconProvider, ResolvedIcon } from './types.js';

export interface CreateIconifyProviderOptions {
  readonly id: IconPackId;
  readonly label: string;
  readonly license?: string;
  /** Semantic key map or full Iconify JSON icon dictionary (`icons` map). */
  readonly icons: Readonly<Record<string, IconifyIconData>>;
  /** Optional map from semantic names (e.g. 'close') to keys inside `icons` (e.g. 'xmark'). */
  readonly aliases?: Readonly<Record<string, string>>;
  readonly width?: number;
  readonly height?: number;
  readonly fallback?: IconProvider;
}

/**
 * Wraps an Iconify icon map or JSON collection (e.g. `@iconify-icons/*`, `@iconify/json`, or custom packs)
 * as a pluggable KGX `IconProvider`.
 */
export function createIconifyProvider(options: CreateIconifyProviderOptions): IconProvider {
  const { id, label, license, icons, aliases, width, height, fallback } = options;
  return {
    id,
    label,
    license,
    resolve(name: string): ResolvedIcon | undefined {
      const key = aliases?.[name] ?? name;
      const entry = icons[key] ?? icons[name];
      if (entry) {
        return entry.width !== undefined && entry.height !== undefined
          ? entry
          : { ...entry, width: entry.width ?? width ?? 24, height: entry.height ?? height ?? 24 };
      }
      return fallback?.resolve(name);
    },
  };
}

/** Wraps a custom synchronous resolver function as a KGX `IconProvider`. */
export function createIconProvider(provider: IconProvider): IconProvider {
  return provider;
}

/**
 * Creates a customized `IconProvider` by overriding or adding semantic icons on top of an existing pack.
 */
export function extendIconProvider(
  base: IconProvider,
  overrides: Readonly<Record<string, ResolvedIcon>>,
  meta?: { readonly id?: IconPackId; readonly label?: string; readonly license?: string },
): IconProvider {
  return {
    id: meta?.id ?? base.id,
    label: meta?.label ?? base.label,
    license: meta?.license ?? base.license,
    resolve(name: string): ResolvedIcon | undefined {
      return overrides[name] ?? base.resolve(name);
    },
  };
}
