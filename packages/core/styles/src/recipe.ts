import { StyleRecipe, mergeStyleSpecs, type UiStyleSpec } from '@kazumigx/ir';

/** Variant axes: axis name → option name → style. Option names are inferred from the literal. */
export type VariantShape = Readonly<Record<string, Readonly<Record<string, unknown>>>>;

/** A selection of one option per axis. Unknown axes and options are type errors. */
export type VariantSelection<V extends VariantShape> = {
  readonly [K in keyof V]?: keyof V[K] & string;
};

export type VariantStyles<V extends VariantShape> = {
  readonly [K in keyof V]: { readonly [O in keyof V[K]]: UiStyleSpec };
};

export interface CompoundVariant<V extends VariantShape> {
  readonly when: VariantSelection<V>;
  readonly style: UiStyleSpec;
}

export interface RecipeConfig<V extends VariantShape> {
  readonly base?: UiStyleSpec;
  readonly variants?: VariantStyles<V>;
  readonly defaultVariants?: NoInfer<VariantSelection<V>>;
  readonly compoundVariants?: readonly NoInfer<CompoundVariant<V>>[];
}

/**
 * Typed component recipe over the existing `UiStyleSpec` IR. Resolution order is
 * base → variants (axis declaration order) → matching compound variants (declaration order) →
 * overrides, merged with the IR's own `mergeStyleSpecs` so semantics match `StyleRecipe`.
 */
export class Recipe<V extends VariantShape = VariantShape> {
  readonly base: UiStyleSpec;
  readonly variants: VariantStyles<V>;
  readonly defaultVariants: VariantSelection<V>;
  readonly compoundVariants: readonly CompoundVariant<V>[];
  // Bounded: one entry per distinct selection, and the option space is finite.
  private readonly cache = new Map<string, UiStyleSpec>();

  constructor(config: RecipeConfig<V>) {
    this.base = config.base ?? {};
    this.variants = config.variants ?? ({} as VariantStyles<V>);
    this.defaultVariants = config.defaultVariants ?? {};
    this.compoundVariants = config.compoundVariants ?? [];
  }

  axes(): readonly (keyof V & string)[] {
    return Object.keys(this.variants) as (keyof V & string)[];
  }

  /** Fills defaults so callers and caches see one canonical selection. */
  select(selection: VariantSelection<V> = {}): VariantSelection<V> {
    const out: Record<string, string> = {};
    for (const axis of this.axes()) {
      const chosen = selection[axis] ?? this.defaultVariants[axis];
      if (chosen === undefined) continue;
      if (!(chosen in this.variants[axis])) {
        throw new Error(`Unknown option "${chosen}" for variant "${axis}"`);
      }
      out[axis] = chosen;
    }
    return out as VariantSelection<V>;
  }

  resolve(selection: VariantSelection<V> = {}, overrides?: UiStyleSpec): UiStyleSpec {
    const canonical = this.select(selection);
    const key = JSON.stringify(canonical);
    let resolved = this.cache.get(key);
    if (!resolved) {
      const layers: (UiStyleSpec | undefined)[] = [this.base];
      for (const axis of this.axes()) {
        const option = canonical[axis];
        if (option !== undefined) layers.push(this.variants[axis][option]);
      }
      for (const compound of this.compoundVariants) {
        if (matches(compound.when, canonical)) layers.push(compound.style);
      }
      resolved = Object.freeze(mergeStyleSpecs(...layers));
      this.cache.set(key, resolved);
    }
    return overrides ? mergeStyleSpecs(resolved, overrides) : resolved;
  }

  /** Produces the IR `StyleRecipe` consumed by `UiTheme` (compound variants are not representable there). */
  toStyleRecipe(name: string): StyleRecipe {
    if (this.compoundVariants.length > 0) {
      throw new Error(`Recipe "${name}" uses compound variants, which StyleRecipe cannot express`);
    }
    return new StyleRecipe({
      name,
      base: this.base,
      variants: this.variants as Readonly<Record<string, Readonly<Record<string, UiStyleSpec>>>>,
      defaultVariants: this.defaultVariants as Readonly<Record<string, string>>,
    });
  }
}

function matches(
  when: Readonly<Record<string, string | undefined>>,
  selection: Readonly<Record<string, string | undefined>>,
): boolean {
  return Object.entries(when).every(
    ([axis, option]) => option === undefined || selection[axis] === option,
  );
}

/** Declares a typed recipe. Option names, defaults, and compound conditions are checked by TypeScript. */
export function defineRecipe<const V extends VariantShape = {}>(
  config: RecipeConfig<V>,
): Recipe<V> {
  return new Recipe(config);
}
