/* SPDX-License-Identifier: Apache-2.0. */
import { lucideIconProvider, materialSymbolsIconProvider } from './packs/core.js';
import { EXTENDED_ICON_PROVIDERS } from './packs/extended.js';
import { heroiconsIconProvider } from './packs/heroicons.js';
import { phosphorIconProvider } from './packs/phosphor.js';
import { tablerIconProvider } from './packs/tabler.js';
import type { IconOptionDescriptor, IconPackId, IconProvider } from './types.js';

export const BUILTIN_ICON_PROVIDERS: readonly IconProvider[] = [
  lucideIconProvider,
  materialSymbolsIconProvider,
  fluentIconProviderFromList(),
  heroiconsIconProvider,
  tablerIconProvider,
  phosphorIconProvider,
  ...EXTENDED_ICON_PROVIDERS.filter((p) => p.id !== 'fluent'),
];

function fluentIconProviderFromList(): IconProvider {
  return EXTENDED_ICON_PROVIDERS.find((p) => p.id === 'fluent') ?? lucideIconProvider;
}

const PROVIDER_BY_ID: ReadonlyMap<string, IconProvider> = new Map(
  BUILTIN_ICON_PROVIDERS.map((provider) => [provider.id, provider]),
);

export const ICON_PACK_OPTIONS: readonly {
  readonly id: IconPackId;
  readonly label: string;
  readonly license?: string;
  readonly options?: readonly IconOptionDescriptor[];
}[] = BUILTIN_ICON_PROVIDERS.map((p) => ({
  id: p.id,
  label: p.label,
  license: p.license,
  options: p.options,
}));

export function resolveIconProvider(input: IconPackId | IconProvider | undefined): IconProvider {
  if (!input) return lucideIconProvider;
  if (typeof input !== 'string') return input;
  return PROVIDER_BY_ID.get(input) ?? lucideIconProvider;
}
