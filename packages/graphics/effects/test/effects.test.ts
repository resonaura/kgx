import { describe, expect, it } from 'vitest';
import { COMPILED_GLASS_RIM_WGSL } from '@kazumigx/shaders';
import {
  EffectRegistry,
  createBuiltinEffectRegistry,
  defineEffect,
  glassRimEffect,
  liquidGlassEffect,
  param,
  useEffect,
  type RendererCapabilities,
} from '../src/index.js';

const metal: RendererCapabilities = {
  backend: 'kazumigx-metal',
  customWgsl: true,
  customGlsl: false,
  backdropSampling: true,
};
const sm2: RendererCapabilities = {
  backend: 'legacy-d3d9-sm2',
  customWgsl: false,
  customGlsl: false,
  backdropSampling: true,
};
const webkit: RendererCapabilities = {
  backend: 'dom-webkit',
  customWgsl: false,
  customGlsl: false,
  backdropSampling: false,
};
const rnCore: RendererCapabilities = {
  backend: 'native-core',
  customWgsl: false,
  customGlsl: false,
  backdropSampling: false,
};
const rnSkia: RendererCapabilities = {
  backend: 'native-skia',
  customWgsl: false,
  customGlsl: true,
  backdropSampling: false,
};

describe('built-in effects', () => {
  const registry = createBuiltinEffectRegistry();

  it('keeps the native wire ids and resolves kgx aliases to them', () => {
    expect(glassRimEffect.id).toBe('haus.glass-rim.v1');
    expect(registry.get('kgx.glass-rim.v1')).toBe(glassRimEffect);
    expect(registry.get('kgx.liquid-glass.v1')).toBe(liquidGlassEffect);
  });

  it('uses the extracted canonical WGSL as the portable program', () => {
    expect(glassRimEffect.portable?.wgsl).toBe(COMPILED_GLASS_RIM_WGSL);
  });

  it('chooses the existing native implementation on KazumiGX and legacy backends', () => {
    expect(registry.resolve('haus.glass-rim.v1', metal).decision).toMatchObject({
      mode: 'implementation',
      source: 'explicit',
      implementation: { kind: 'builtin', fidelity: 'exact' },
    });
    expect(registry.resolve('haus.liquid-glass.v1', sm2).decision).toMatchObject({
      implementation: { fidelity: 'reduced' },
    });
  });

  it('reports DOM approximations explicitly instead of pretending exactness', () => {
    expect(registry.resolve('haus.liquid-glass.v1', webkit).decision).toMatchObject({
      mode: 'implementation',
      implementation: { kind: 'approximation' },
    });
  });

  it('falls back with a reason when no implementation can run', () => {
    const decision = registry.resolve('haus.liquid-glass.v1', rnCore).decision;
    expect(decision.mode).toBe('fallback');
    if (decision.mode === 'fallback') {
      expect(decision.reason).toContain('native-core');
      expect(decision.fallback.kind).toBe('material');
    }
  });

  it('runs the portable GLSL where only GLSL is available and backdrop sampling is not needed', () => {
    expect(registry.resolve('haus.glass-rim.v1', rnSkia).decision).toMatchObject({
      mode: 'implementation',
      source: 'portable',
    });
    expect(registry.resolve('haus.liquid-glass.v1', rnSkia).decision.mode).toBe('fallback');
  });

  it('honors reduced transparency for optical materials but keeps decorative rims', () => {
    const reduced = { ...metal, reducedTransparency: true };
    expect(registry.resolve('haus.liquid-glass.v1', reduced).decision.mode).toBe('fallback');
    expect(registry.resolve('haus.glass-rim.v1', reduced).decision.mode).toBe('implementation');
  });

  it('validates typed parameters and reports unknown keys', () => {
    const good = registry.resolve(
      useEffect(glassRimEffect, { preset: 'pill', effectMotion: 'aurora' }),
      metal,
    );
    expect(good.issues).toEqual([]);
    const bad = registry.resolve(
      { effect: glassRimEffect, params: { opacity: 3, wobble: true } as never },
      metal,
    );
    expect(bad.issues.map((i) => i.param).sort()).toEqual(['opacity', 'wobble']);
  });
});

describe('custom effects', () => {
  const sparkle = defineEffect({
    id: 'acme.sparkle.v1',
    version: 1,
    params: { density: param.number(0.5, { min: 0, max: 1 }) },
    portable: {
      kind: 'shader',
      wgsl: 'fn shade(input: ShaderInput) -> vec4<f32> { return vec4<f32>(1.0); }',
    },
    implementations: { 'legacy-soft': { kind: 'texture', asset: 'sparkle.png' } },
    fallback: { kind: 'none', reason: 'decorative' },
  });

  it('registers without touching framework internals and composes with built-ins', () => {
    const app = createBuiltinEffectRegistry().child({ effects: [sparkle] });
    expect(app.ids()).toContain('acme.sparkle.v1');
    expect(app.ids()).toContain('haus.glass-rim.v1');
    expect(app.resolve('acme.sparkle.v1', metal).decision).toMatchObject({ source: 'portable' });
    expect(
      app.resolve('acme.sparkle.v1', { ...sm2, backend: 'legacy-soft' }).decision,
    ).toMatchObject({ implementation: { kind: 'texture' } });
    expect(app.resolve('acme.sparkle.v1', sm2).decision.mode).toBe('fallback');
  });

  it('keeps registries isolated per application scope', () => {
    const a = new EffectRegistry({ effects: [sparkle] });
    const b = new EffectRegistry();
    expect(a.has('acme.sparkle.v1')).toBe(true);
    expect(b.has('acme.sparkle.v1')).toBe(false);
  });

  it('makes collisions deterministic', () => {
    const twin = defineEffect({ ...sparkle, description: 'other' });
    expect(() => new EffectRegistry({ effects: [sparkle, twin] })).toThrow(/already registered/);
    expect(
      new EffectRegistry({ effects: [sparkle, twin], onCollision: 'keep-first' }).get(sparkle.id),
    ).toBe(sparkle);
    expect(
      new EffectRegistry({ effects: [sparkle, twin], onCollision: 'replace' }).get(sparkle.id),
    ).toBe(twin);
    expect(
      () => new EffectRegistry({ effects: [sparkle], aliases: { 'acme.sparkle.v1': 'x.y.v1' } }),
    ).toThrow(/shadows/);
  });

  it('rejects unversioned or unnamespaced ids', () => {
    expect(() => defineEffect({ ...sparkle, id: 'sparkle' })).toThrow(/namespace/);
    expect(() => defineEffect({ ...sparkle, id: 'acme.sparkle.v2' })).toThrow(/version/);
  });
});
