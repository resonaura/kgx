import type { EffectDefinition, EffectImplementation, EffectInstance } from './effect.js';
import { validateParams, type ParamIssue, type ParamSchema } from './params.js';
import type { RendererCapabilities } from './renderers.js';

export type EffectDecision =
  | {
      readonly mode: 'implementation';
      readonly implementation: EffectImplementation;
      readonly source: 'explicit' | 'portable';
    }
  | {
      readonly mode: 'fallback';
      readonly fallback: EffectDefinition['fallback'];
      readonly reason: string;
    };

export interface EffectResolution {
  readonly id: string;
  readonly decision: EffectDecision;
  readonly issues: readonly ParamIssue[];
}

export type CollisionPolicy = 'error' | 'keep-first' | 'replace';

export interface EffectRegistryOptions {
  readonly effects?: readonly EffectDefinition<ParamSchema>[];
  /** Additional ids that resolve to a registered effect (e.g. `kgx.glass-rim.v1`). */
  readonly aliases?: Readonly<Record<string, string>>;
  /** How duplicate ids are handled. Defaults to `error` so collisions are never silent. */
  readonly onCollision?: CollisionPolicy;
  readonly parent?: EffectRegistry;
}

/**
 * Application-scoped effect registry. There is no global mutable registry: each app or theme
 * scope creates its own, optionally chained to a parent for inherited definitions.
 */
export class EffectRegistry {
  private readonly effects = new Map<string, EffectDefinition<ParamSchema>>();
  private readonly aliases = new Map<string, string>();
  private readonly policy: CollisionPolicy;
  private readonly parent: EffectRegistry | undefined;

  constructor(options: EffectRegistryOptions = {}) {
    this.policy = options.onCollision ?? 'error';
    this.parent = options.parent;
    for (const effect of options.effects ?? []) this.register(effect);
    for (const [alias, target] of Object.entries(options.aliases ?? {})) this.alias(alias, target);
  }

  register(effect: EffectDefinition<ParamSchema>): this {
    const existing = this.effects.get(effect.id);
    if (existing && existing !== effect) {
      if (this.policy === 'error')
        throw new Error(`Effect "${effect.id}" is already registered in this scope`);
      if (this.policy === 'keep-first') return this;
    }
    if (this.aliases.has(effect.id))
      throw new Error(`Effect id "${effect.id}" is already used as an alias`);
    this.effects.set(effect.id, effect);
    return this;
  }

  alias(alias: string, target: string): this {
    if (this.effects.has(alias)) throw new Error(`Alias "${alias}" shadows a registered effect`);
    const previous = this.aliases.get(alias);
    if (previous && previous !== target)
      throw new Error(`Alias "${alias}" already points to "${previous}"`);
    this.aliases.set(alias, target);
    return this;
  }

  /** Looks up an effect by id or alias, following aliases and parent scopes. */
  get(id: string): EffectDefinition<ParamSchema> | undefined {
    const seen = new Set<string>();
    let current = id;
    while (this.aliases.has(current)) {
      if (seen.has(current)) throw new Error(`Alias cycle at "${current}"`);
      seen.add(current);
      current = this.aliases.get(current) ?? current;
    }
    return this.effects.get(current) ?? this.parent?.get(current);
  }

  has(id: string): boolean {
    return this.get(id) !== undefined;
  }

  ids(): readonly string[] {
    const own = [...this.effects.keys()];
    return [...new Set([...(this.parent?.ids() ?? []), ...own])].sort();
  }

  child(options: Omit<EffectRegistryOptions, 'parent'> = {}): EffectRegistry {
    return new EffectRegistry({ ...options, parent: this });
  }

  /** Picks the implementation a renderer will use, with the reason when it falls back. */
  resolve(
    instance: EffectInstance<ParamSchema> | string,
    caps: RendererCapabilities,
  ): EffectResolution {
    const id = typeof instance === 'string' ? instance : instance.effect.id;
    const effect = typeof instance === 'string' ? this.get(id) : instance.effect;
    if (!effect) throw new Error(`Unknown effect "${id}"`);
    const issues =
      typeof instance === 'string' ? [] : validateParams(effect.params, instance.params);
    return { id: effect.id, decision: decide(effect, caps), issues };
  }
}

function decide(effect: EffectDefinition<ParamSchema>, caps: RendererCapabilities): EffectDecision {
  if (caps.reducedTransparency && effect.accessibility?.reducedTransparency === 'fallback') {
    return {
      mode: 'fallback',
      fallback: effect.fallback,
      reason: 'reduced transparency requested',
    };
  }
  const explicit = effect.implementations?.[caps.backend];
  if (explicit) {
    if (explicit.kind === 'unsupported') {
      return { mode: 'fallback', fallback: effect.fallback, reason: explicit.reason };
    }
    if (explicit.kind !== 'shader' || shaderRuns(explicit, caps)) {
      return { mode: 'implementation', implementation: explicit, source: 'explicit' };
    }
    return {
      mode: 'fallback',
      fallback: effect.fallback,
      reason: `${caps.backend} cannot run the declared shader`,
    };
  }
  if (effect.portable && shaderRuns(effect.portable, caps)) {
    return { mode: 'implementation', implementation: effect.portable, source: 'portable' };
  }
  return {
    mode: 'fallback',
    fallback: effect.fallback,
    reason: `no implementation for ${caps.backend}`,
  };
}

function shaderRuns(
  shader: Extract<EffectImplementation, { kind: 'shader' }>,
  caps: RendererCapabilities,
): boolean {
  if (shader.samplesBackdrop && !caps.backdropSampling) return false;
  return (
    (shader.wgsl !== undefined && caps.customWgsl) || (shader.glsl !== undefined && caps.customGlsl)
  );
}
