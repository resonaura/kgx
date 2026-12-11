import {
  Theme,
  UiTheme,
  type MaterialIR,
  type PersistentBarGlassConfig,
  type ThemePalette,
  type UiMotionSpec,
} from '@kgx/ir';
import type { ComponentRecipeSpec, SlotBinding } from './slots.js';
import type {
  Appearance,
  DensitySpec,
  KgxTheme,
  MaterialPolicy,
  MaterialSource,
  OverlayPolicy,
  PaletteSpec,
  ThemeLayer,
  ThemeSelectionDefaults,
} from './theme.js';
import {
  mergeTokens,
  readToken,
  type TokenAt,
  type TokenLeaf,
  type TokenPath,
  type TokenTree,
} from './tokens.js';

export interface ThemeSelection extends Omit<ThemeSelectionDefaults, 'appearance'> {
  readonly appearance?: Appearance | 'system';
  /** Used when appearance is `system`. */
  readonly systemAppearance?: Appearance;
  readonly reducedTransparency?: boolean;
  readonly reducedMotion?: boolean;
  readonly highContrast?: boolean;
  /** Host Liquid Glass tuning handed to material factories (Mizu's control glass reads it). */
  readonly liquidGlass?: PersistentBarGlassConfig;
  /** Application-scoped layer applied after the theme and before accessibility. */
  readonly overrides?: ThemeLayer;
}

export type SlotResolution =
  | { readonly state: 'bound'; readonly binding: SlotBinding; readonly from: string }
  | { readonly state: 'disabled'; readonly from: string }
  | { readonly state: 'absent' };

export interface ResolvedComponent {
  readonly name: string;
  readonly recipe: ComponentRecipeSpec['recipe'];
  readonly motion: Readonly<Record<string, UiMotionSpec>>;
  /** Resolves a slot; variant-specific bindings win over base bindings (axes in declaration order). */
  slot(name: string, selection?: Readonly<Record<string, string | undefined>>): SlotResolution;
  /**
   * Translates contract intents into this theme's selection: mapped intents expand to their
   * recipe options and win over intents that pass through unchanged.
   */
  select(intents: Readonly<Record<string, string | undefined>>): Readonly<Record<string, string>>;
  slotNames(): readonly string[];
}

/** Layers in precedence order; later layers win. Each carries a label for inspection. */
interface LabeledLayer {
  readonly label: string;
  readonly layer: ThemeLayer;
}

interface ComponentAccumulator {
  recipe?: ComponentRecipeSpec['recipe'];
  motion: Record<string, UiMotionSpec>;
  slots: Map<string, { value: SlotBinding | null; from: string }>;
  /** Key: `${axis}=${option}`; later layers replace a mapping. */
  intents: Map<string, Readonly<Record<string, string>>>;
  /** Key: `${axis}=${option}`. */
  variantSlots: Map<string, Map<string, { value: SlotBinding | null; from: string }>>;
}

export class ResolvedTheme<T extends TokenTree = TokenTree> {
  readonly theme: KgxTheme<T>;
  readonly variant: string | undefined;
  readonly appearance: Appearance;
  readonly paletteId: string;
  readonly materialPolicyId: string | undefined;
  readonly overlayId: string | undefined;
  readonly densityId: string | undefined;
  /** Palette + geometry definition (the IR `Theme`), for hosts that derive CSS variables from it. */
  readonly definition: Theme;
  readonly palette: ThemePalette;
  readonly ui: UiTheme;
  readonly tokens: TokenTree;
  readonly layers: readonly string[];
  private readonly materials: Readonly<Record<string, MaterialSource>>;
  private readonly reducedTransparency: boolean;
  private readonly liquidGlass: PersistentBarGlassConfig | undefined;
  private readonly overlay: OverlayPolicy | undefined;
  private readonly densitySpec: DensitySpec | undefined;
  private readonly motionTable: Readonly<Record<string, UiMotionSpec>>;
  private readonly components = new Map<string, ComponentAccumulator>();
  private readonly reducedMotion: boolean;

  constructor(theme: KgxTheme<T>, selection: ThemeSelection) {
    this.theme = theme;
    const base = collectLayers(theme);
    const defaults = mergeDefaults(base.map((l) => l.layer));
    this.variant = selection.variant ?? defaults.variant;
    const variantLayers = this.variant ? variantLayersFor(theme, this.variant) : [];
    const accessibility: LabeledLayer[] = [];
    for (const ancestor of theme.lineage) {
      const a11y = ancestor.spec.accessibility;
      if (selection.reducedTransparency && a11y?.reducedTransparency)
        accessibility.push({
          label: `${ancestor.id}:a11y:reduced-transparency`,
          layer: a11y.reducedTransparency,
        });
      if (selection.highContrast && a11y?.highContrast)
        accessibility.push({
          label: `${ancestor.id}:a11y:high-contrast`,
          layer: a11y.highContrast,
        });
    }
    const scoped = selection.overrides
      ? [{ label: 'scoped-overrides', layer: selection.overrides }]
      : [];
    const all = [...base, ...variantLayers, ...scoped, ...accessibility];
    this.layers = all.map((l) => l.label);
    const merged = mergeDefaults(all.map((l) => l.layer));

    const requested = selection.appearance ?? merged.appearance ?? 'dark';
    this.appearance = requested === 'system' ? (selection.systemAppearance ?? 'dark') : requested;
    const palettes = mergeMaps(all, (l) => l.palettes);
    this.paletteId = selection.palette ?? merged.palette ?? Object.keys(palettes)[0] ?? 'default';
    const paletteSpec = palettes[this.paletteId];
    if (!paletteSpec)
      throw new Error(
        `Theme "${theme.id}" has no palette "${this.paletteId}" (available: ${Object.keys(palettes).join(', ') || 'none'})`,
      );
    const geometry = all.reduce<ThemeLayer['geometry']>(
      (acc, l) => (l.layer.geometry ? { ...acc, ...l.layer.geometry } : acc),
      undefined,
    );
    this.definition = new Theme({ ...geometry, ...paletteSpec });
    this.palette = this.definition.palette(this.appearance);
    this.ui = new UiTheme(this.palette);

    this.tokens = all.reduce<TokenTree>(
      (acc, l) => mergeTokens(acc, l.layer.tokens as TokenTree | undefined),
      {},
    );
    const materialPolicies = mergePolicies(all);
    this.materialPolicyId = selection.material ?? merged.material;
    this.materials = this.materialPolicyId
      ? requireKey(materialPolicies, this.materialPolicyId, 'material policy', theme.id)
      : {};
    const overlays = mergeMaps(all, (l) => l.overlays);
    this.overlayId = selection.overlay ?? merged.overlay;
    this.overlay = this.overlayId
      ? requireKey(overlays, this.overlayId, 'overlay policy', theme.id)
      : undefined;
    const densities = mergeMaps(all, (l) => l.density);
    this.densityId = selection.density ?? merged.density;
    this.densitySpec = this.densityId
      ? requireKey(densities, this.densityId, 'density', theme.id)
      : undefined;
    this.motionTable = mergeMaps(all, (l) => l.motion);
    this.reducedMotion = selection.reducedMotion ?? false;
    this.reducedTransparency = selection.reducedTransparency ?? false;
    this.liquidGlass = selection.liquidGlass;

    for (const { label, layer } of all) {
      for (const [name, spec] of Object.entries(layer.components ?? {})) {
        const prev = spec.replace ? undefined : this.components.get(name);
        const next: ComponentAccumulator = prev
          ? {
              recipe: prev.recipe,
              motion: { ...prev.motion },
              slots: new Map(prev.slots),
              intents: new Map(prev.intents),
              variantSlots: new Map([...prev.variantSlots].map(([k, v]) => [k, new Map(v)])),
            }
          : { motion: {}, slots: new Map(), intents: new Map(), variantSlots: new Map() };
        if (spec.recipe) next.recipe = spec.recipe;
        Object.assign(next.motion, spec.motion);
        for (const [axis, options] of Object.entries(spec.intents ?? {})) {
          for (const [option, mapped] of Object.entries(options))
            next.intents.set(`${axis}=${option}`, mapped);
        }
        for (const [slotName, value] of Object.entries(spec.slots ?? {})) {
          if (value !== undefined) next.slots.set(slotName, { value, from: label });
        }
        for (const [axis, options] of Object.entries(spec.variantSlots ?? {})) {
          for (const [option, slots] of Object.entries(options)) {
            const key = `${axis}=${option}`;
            const target = next.variantSlots.get(key) ?? new Map();
            for (const [slotName, value] of Object.entries(slots)) {
              if (value !== undefined) target.set(slotName, { value, from: label });
            }
            next.variantSlots.set(key, target);
          }
        }
        this.components.set(name, next);
      }
    }
  }

  token<P extends TokenPath<T>>(path: P): TokenAt<T, P> {
    const value = readToken(this.tokens, path);
    if (value === undefined) throw new Error(`Theme "${this.theme.id}" has no token "${path}"`);
    // Invariant: `tokens` is the merge of layers typed by T, and `path` is a TokenPath<T>.
    return value as TokenAt<T, P>;
  }

  hasToken(path: string): boolean {
    return readToken(this.tokens, path) !== undefined;
  }

  /** Material roles declared in the active material policy. */
  materialRoles(): readonly string[] {
    return Object.keys(this.materials);
  }

  /** Material for a surface role: `undefined` = not specified, `null` = explicitly none. */
  material(role: string): MaterialIR | null | undefined {
    if (!(role in this.materials)) return undefined;
    const source = this.materials[role];
    const value =
      typeof source === 'function'
        ? source({
            ui: this.ui,
            appearance: this.appearance,
            reducedTransparency: this.reducedTransparency,
            ...(this.liquidGlass ? { liquidGlass: this.liquidGlass } : {}),
          })
        : source;
    if (value === null) return null;
    return 'toIR' in value ? value.toIR() : value;
  }

  overlayPolicy(): OverlayPolicy | undefined {
    return this.overlay;
  }

  density(): DensitySpec {
    return this.densitySpec ?? { scale: 1 };
  }

  motion(name: string): UiMotionSpec | undefined {
    const spec = this.motionTable[name];
    return spec && this.reducedMotion ? reduceMotion(spec) : spec;
  }

  component(name: string): ResolvedComponent {
    const acc = this.components.get(name);
    const reduced = this.reducedMotion;
    return {
      name,
      recipe: acc?.recipe,
      motion: Object.fromEntries(
        Object.entries(acc?.motion ?? {}).map(([k, v]) => [k, reduced ? reduceMotion(v) : v]),
      ),
      slot(slotName, selection = {}) {
        let entry = acc?.slots.get(slotName);
        for (const [axis, option] of Object.entries(selection)) {
          const specific =
            option === undefined
              ? undefined
              : acc?.variantSlots.get(`${axis}=${option}`)?.get(slotName);
          if (specific) entry = specific;
        }
        if (!entry) return { state: 'absent' };
        return entry.value === null
          ? { state: 'disabled', from: entry.from }
          : { state: 'bound', binding: entry.value, from: entry.from };
      },
      slotNames: () => [...(acc?.slots.keys() ?? [])],
      select(intents) {
        const passed: Record<string, string> = {};
        const mapped: Record<string, string> = {};
        for (const [axis, option] of Object.entries(intents)) {
          if (option === undefined) continue;
          const target = acc?.intents.get(`${axis}=${option}`);
          if (target) Object.assign(mapped, target);
          else passed[axis] = option;
        }
        return { ...passed, ...mapped };
      },
    };
  }

  /** Serializable summary for devtools and Theme Studio. */
  inspect(): Readonly<Record<string, unknown>> {
    return {
      theme: this.theme.id,
      family: this.theme.family,
      lineage: this.theme.lineage.map((t) => t.id),
      layers: this.layers,
      variant: this.variant,
      appearance: this.appearance,
      palette: this.paletteId,
      material: this.materialPolicyId,
      overlay: this.overlayId,
      density: this.densityId,
      tokens: this.tokens,
      components: Object.fromEntries(
        [...this.components].map(([name, acc]) => [
          name,
          Object.fromEntries(
            [...acc.slots].map(([slotName, { value, from }]) => [
              slotName,
              { kind: value?.kind ?? 'disabled', from },
            ]),
          ),
        ]),
      ),
    };
  }
}

function collectLayers(theme: KgxTheme): LabeledLayer[] {
  return theme.lineage.map((t) => ({ label: t.id, layer: t.spec }));
}

function variantLayersFor(theme: KgxTheme, variant: string): LabeledLayer[] {
  const layers = theme.lineage.flatMap((t) => {
    const layer = t.spec.variants?.[variant];
    return layer ? [{ label: `${t.id}:${variant}`, layer }] : [];
  });
  if (layers.length === 0)
    throw new Error(`Theme "${theme.id}" has no family variant "${variant}"`);
  return layers;
}

function mergeDefaults(layers: readonly ThemeLayer[]): ThemeSelectionDefaults {
  return layers.reduce<ThemeSelectionDefaults>((acc, layer) => ({ ...acc, ...layer.defaults }), {});
}

function mergeMaps<V>(
  layers: readonly LabeledLayer[],
  pick: (layer: ThemeLayer) => Readonly<Record<string, V>> | undefined,
): Record<string, V> {
  const out: Record<string, V> = {};
  for (const { layer } of layers) Object.assign(out, pick(layer));
  return out;
}

/** Material policies merge per role, so a variant or child theme can patch one role (`null` = none). */
function mergePolicies(layers: readonly LabeledLayer[]): Record<string, MaterialPolicy> {
  const out: Record<string, MaterialPolicy> = {};
  for (const { layer } of layers) {
    for (const [id, policy] of Object.entries(layer.materials ?? {})) {
      out[id] = { ...out[id], ...policy };
    }
  }
  return out;
}

function requireKey<V>(
  map: Readonly<Record<string, V>>,
  key: string,
  what: string,
  themeId: string,
): V {
  if (!(key in map))
    throw new Error(
      `Theme "${themeId}" has no ${what} "${key}" (available: ${Object.keys(map).join(', ') || 'none'})`,
    );
  return map[key];
}

/** Reduced motion: jump to the final state with no delay, repetition, or per-property timing. */
function reduceMotion(spec: UiMotionSpec): UiMotionSpec {
  return { ...spec, durationMs: 0, delayMs: 0, repeat: 0, propertyDurationsMs: undefined };
}

export type { PaletteSpec, TokenLeaf };
