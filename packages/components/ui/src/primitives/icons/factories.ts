/* SPDX-License-Identifier: Apache-2.0. */
import type {
  IconifyIconData,
  IconOptionDescriptor,
  IconOptionValue,
  IconPackId,
  IconPackOptions,
  IconProvider,
  ResolvedIcon,
} from './types.js';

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
  readonly options?: readonly IconOptionDescriptor[];
  readonly defaultStrokeWidth?: number;
  readonly fallback?: IconProvider;
}

export function normalizeIconifyEntry(
  entry: IconifyIconData,
  width = 24,
  height = 24,
): IconifyIconData {
  return entry.width !== undefined && entry.height !== undefined
    ? entry
    : { ...entry, width: entry.width ?? width, height: entry.height ?? height };
}

/**
 * Wraps an Iconify icon map or JSON collection (e.g. `@iconify-icons/*`, `@iconify/json`, or custom packs)
 * as a pluggable KGX `IconProvider`.
 */
export function createIconifyProvider(options: CreateIconifyProviderOptions): IconProvider {
  const {
    id,
    label,
    license,
    icons,
    aliases,
    width,
    height,
    options: optionDescriptors,
    defaultStrokeWidth,
    fallback,
  } = options;
  return {
    id,
    label,
    license,
    options: optionDescriptors,
    defaultStrokeWidth,
    resolve(name: string, iconOptions?: IconPackOptions): ResolvedIcon | undefined {
      const key = aliases?.[name] ?? name;
      const entry = icons[key] ?? icons[name];
      if (entry) return normalizeIconifyEntry(entry, width, height);
      return fallback?.resolve(name, iconOptions);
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
  meta?: {
    readonly id?: IconPackId;
    readonly label?: string;
    readonly license?: string;
    readonly options?: readonly IconOptionDescriptor[];
    readonly defaultStrokeWidth?: number;
  },
): IconProvider {
  return {
    id: meta?.id ?? base.id,
    label: meta?.label ?? base.label,
    license: meta?.license ?? base.license,
    options: meta?.options ?? base.options,
    defaultStrokeWidth: meta?.defaultStrokeWidth ?? base.defaultStrokeWidth,
    resolve(name: string, options?: IconPackOptions): ResolvedIcon | undefined {
      return overrides[name] ?? base.resolve(name, options);
    },
  };
}

/** Binds default pack-specific options (e.g. Material Symbols `style`/`filled`) onto an existing provider. */
export function configureIconProvider(
  base: IconProvider,
  boundOptions: IconPackOptions,
  meta?: { readonly id?: IconPackId; readonly label?: string; readonly license?: string },
): IconProvider {
  return {
    id: meta?.id ?? base.id,
    label: meta?.label ?? base.label,
    license: meta?.license ?? base.license,
    options: base.options,
    defaultStrokeWidth:
      typeof boundOptions.strokeWidth === 'number'
        ? boundOptions.strokeWidth
        : base.defaultStrokeWidth,
    resolve(name: string, callOptions?: IconPackOptions): ResolvedIcon | undefined {
      return base.resolve(name, callOptions ? { ...boundOptions, ...callOptions } : boundOptions);
    },
  };
}

/** Returns the default option values declared by an `IconProvider`. */
export function getDefaultIconOptions(
  provider: IconProvider,
): Readonly<Record<string, IconOptionValue>> {
  const defaults: Record<string, IconOptionValue> = {};
  for (const descriptor of provider.options ?? []) {
    defaults[descriptor.key] = descriptor.defaultValue;
  }
  return defaults;
}

/** Merges caller options onto a provider's declared defaults, clamping numeric values and validating choices. */
export function resolveIconOptions(
  provider: IconProvider,
  raw?: IconPackOptions,
): Readonly<Record<string, IconOptionValue>> {
  const out: Record<string, IconOptionValue> = {};
  for (const descriptor of provider.options ?? []) {
    const candidate = raw?.[descriptor.key];
    if (descriptor.kind === 'select') {
      const valid =
        typeof candidate === 'string' &&
        descriptor.options.some((choice) => choice.value === candidate);
      out[descriptor.key] = valid ? candidate : descriptor.defaultValue;
    } else if (descriptor.kind === 'boolean') {
      out[descriptor.key] = typeof candidate === 'boolean' ? candidate : descriptor.defaultValue;
    } else {
      const num =
        typeof candidate === 'number' && Number.isFinite(candidate)
          ? Math.min(descriptor.max, Math.max(descriptor.min, candidate))
          : descriptor.defaultValue;
      out[descriptor.key] = num;
    }
  }
  if (raw) {
    for (const [key, value] of Object.entries(raw)) {
      if (value !== undefined && !(key in out)) out[key] = value;
    }
  }
  return out;
}

/** Evaluates whether a conditional option descriptor is active for the current option state. */
export function isIconOptionVisible(
  descriptor: IconOptionDescriptor,
  current: IconPackOptions,
): boolean {
  if (!descriptor.when) return true;
  return current[descriptor.when.key] === descriptor.when.equals;
}

/** Standard stroke-width slider descriptor for stroke-based icon packs. */
export function strokeWidthOption(
  defaultValue: number,
  options?: {
    readonly min?: number;
    readonly max?: number;
    readonly step?: number;
    readonly when?: IconOptionDescriptor['when'];
  },
): IconOptionDescriptor {
  return {
    kind: 'number',
    key: 'strokeWidth',
    label: 'Stroke',
    defaultValue,
    min: options?.min ?? 1,
    max: options?.max ?? 3,
    step: options?.step ?? 0.25,
    unit: 'px',
    ...(options?.when ? { when: options.when } : {}),
  };
}
