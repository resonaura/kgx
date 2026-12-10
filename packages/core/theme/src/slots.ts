import type { EffectInstance, ParamSchema } from '@kazumigx/effects';
import type { MaterialIR, UiMotionSpec, UiStyleSpec } from '@kazumigx/ir';
import type { Recipe, VariantShape } from '@kazumigx/styles';
import type { ComponentContract } from '@kazumigx/contracts';

/**
 * What a theme puts into a component's visual slot. Renderer-specific components are opaque here
 * (`unknown`) because the theme core has no React or renderer dependency; renderer packages narrow
 * them. A slot set to `null` is explicitly disabled and never inherits.
 */
export type SlotBinding =
  | { readonly kind: 'style'; readonly style: UiStyleSpec }
  | { readonly kind: 'material'; readonly material: MaterialIR }
  | {
      readonly kind: 'effect';
      readonly effect: EffectInstance<ParamSchema>;
      readonly style?: UiStyleSpec;
    }
  | {
      readonly kind: 'asset';
      readonly src: string;
      readonly nineSlice?: readonly [number, number, number, number];
      readonly states?: Readonly<Record<string, string>>;
    }
  | { readonly kind: 'component'; readonly component: unknown; readonly renderer?: string };

/** `null` disables, absence inherits. */
export type SlotValue = SlotBinding | null;

export const slot = {
  style(style: UiStyleSpec): SlotBinding {
    return { kind: 'style', style };
  },
  material(material: MaterialIR): SlotBinding {
    return { kind: 'material', material };
  },
  effect(effect: EffectInstance<ParamSchema>, style?: UiStyleSpec): SlotBinding {
    return { kind: 'effect', effect, style };
  },
  asset(
    src: string,
    options: {
      nineSlice?: readonly [number, number, number, number];
      states?: Readonly<Record<string, string>>;
    } = {},
  ): SlotBinding {
    return { kind: 'asset', src, ...options };
  },
  component(component: unknown, renderer?: string): SlotBinding {
    return { kind: 'component', component, renderer };
  },
  disabled: null,
} as const;

export type IntentMap = Readonly<
  Record<string, Readonly<Record<string, Readonly<Record<string, string>>>>>
>;

/** A theme's visual implementation of one component. */
export interface ComponentRecipeSpec<S extends string = string> {
  readonly recipe?: Recipe<VariantShape>;
  readonly slots?: { readonly [K in S]?: SlotValue };
  /** Slot bindings that apply only for a component variant option: axis → option → slots. */
  readonly variantSlots?: Readonly<
    Record<string, Readonly<Record<string, { readonly [K in S]?: SlotValue }>>>
  >;
  readonly motion?: Readonly<Record<string, UiMotionSpec>>;
  /**
   * Maps the contract's intents onto this theme's recipe options: axis → intent option → recipe
   * selection, e.g. `{ variant: { filled: { tone: 'accent' } } }`. Unmapped intents pass through.
   */
  readonly intents?: IntentMap;
  /** Drop everything inherited for this component instead of merging slot by slot. */
  readonly replace?: boolean;
}

/**
 * Declares a theme's recipe for one component, checked against the component's contract. Returns
 * `{ [name]: spec }` so a theme composes components with object spread.
 */
export function defineComponentRecipe<N extends string, S extends string>(
  contract: ComponentContract<N, S>,
  spec: ComponentRecipeSpec<NoInfer<S>>,
): { readonly [K in N]: ComponentRecipeSpec<S> } {
  const variantKeys = Object.values(spec.variantSlots ?? {}).flatMap((options) =>
    Object.values(options).flatMap((slots) => Object.keys(slots)),
  );
  for (const key of [...Object.keys(spec.slots ?? {}), ...variantKeys]) {
    if (!contract.slots.some((name) => name === key)) {
      throw new Error(
        `Component "${contract.name}" has no slot "${key}" (slots: ${contract.slots.join(', ')})`,
      );
    }
  }
  for (const [axis, options] of Object.entries(spec.intents ?? {})) {
    const declared = contract.intents?.[axis];
    if (!declared) throw new Error(`Component "${contract.name}" declares no intent "${axis}"`);
    for (const option of Object.keys(options)) {
      if (!declared.includes(option))
        throw new Error(
          `Component "${contract.name}" intent "${axis}" has no option "${option}" (options: ${declared.join(', ')})`,
        );
    }
  }
  const out: Partial<Record<N, ComponentRecipeSpec<S>>> = {};
  out[contract.name] = spec;
  // Invariant: `out` has exactly the single key N = contract.name.
  return out as { readonly [K in N]: ComponentRecipeSpec<S> };
}
