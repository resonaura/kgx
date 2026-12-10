import type { MaterialIR } from '@kazumigx/ir';
import type { ParamSchema, ParamValues } from './params.js';
import type { RendererBackend } from './renderers.js';

/** How one backend executes an effect. Every variant is explicit; nothing is dropped silently. */
export type EffectImplementation =
  /** The backend ships a built-in implementation addressed by the effect's wire id. */
  | { readonly kind: 'builtin'; readonly fidelity: 'exact' | 'reduced'; readonly note?: string }
  /** A portable shader program; the backend must report the matching capability. */
  | {
      readonly kind: 'shader';
      readonly wgsl?: string;
      readonly glsl?: string;
      readonly samplesBackdrop?: boolean;
    }
  /** A texture/sprite or nine-slice asset produced by the theme or effect author. */
  | {
      readonly kind: 'texture';
      readonly asset: string;
      readonly nineSlice?: readonly [number, number, number, number];
    }
  /** A renderer-native approximation (CSS mask, compositor blur, ...). */
  | { readonly kind: 'approximation'; readonly description: string }
  | { readonly kind: 'unsupported'; readonly reason: string };

/** What renders when no implementation applies. Must be declared so behavior stays predictable. */
export type EffectFallback =
  | { readonly kind: 'material'; readonly material: MaterialIR }
  | { readonly kind: 'none'; readonly reason: string };

export interface EffectDefinition<S extends ParamSchema = ParamSchema> {
  /** Stable namespaced id, e.g. `haus.glass-rim.v1` or `acme.sparkle.v1`. */
  readonly id: string;
  readonly version: number;
  readonly description?: string;
  readonly params: S;
  /** Per-backend implementations. Absent backends use `portable`, then `fallback`. */
  readonly implementations?: Readonly<Partial<Record<RendererBackend, EffectImplementation>>>;
  /** Shader used on any backend that reports the capability and has no explicit entry. */
  readonly portable?: Extract<EffectImplementation, { kind: 'shader' }>;
  readonly fallback: EffectFallback;
  readonly accessibility?: {
    /** `fallback` swaps to the declared fallback when the user requests reduced transparency. */
    readonly reducedTransparency?: 'fallback' | 'keep';
    /** `static` asks the implementation to freeze time-driven motion. */
    readonly reducedMotion?: 'static' | 'keep';
  };
}

/** A configured use of an effect: the definition plus typed parameter values. */
export interface EffectInstance<S extends ParamSchema = ParamSchema> {
  readonly effect: EffectDefinition<S>;
  readonly params: ParamValues<S>;
}

const EFFECT_ID = /^[a-z0-9][a-z0-9-]*(\.[a-z0-9][a-z0-9-]*)+\.v[0-9]+$/;

/** Declares an effect. Ids must be namespaced and versioned so registries never collide by accident. */
export function defineEffect<const S extends ParamSchema>(
  definition: EffectDefinition<S>,
): EffectDefinition<S> {
  if (!EFFECT_ID.test(definition.id)) {
    throw new Error(`Effect id "${definition.id}" must look like "<namespace>.<name>.v<version>"`);
  }
  if (!definition.id.endsWith(`.v${definition.version}`)) {
    throw new Error(`Effect id "${definition.id}" does not match version ${definition.version}`);
  }
  return Object.freeze(definition);
}

/** Binds typed parameters to an effect for use in a style, slot, or material. */
export function useEffect<S extends ParamSchema>(
  effect: EffectDefinition<S>,
  params: ParamValues<S> = {},
): EffectInstance<S> {
  return Object.freeze({ effect, params });
}
