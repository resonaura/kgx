import { Theme } from '@kgx/ir';
import { resolveTheme } from '@kgx/theme';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { isDeepStrictEqual } from 'node:util';
import { describe, expect, it } from 'vitest';
import {
  createControlGlassMaterial,
  createGlassSurfaceMaterial,
  mizu,
  systemColor,
} from '../src/index.js';

const FIXTURE = resolve(import.meta.dirname, 'fixtures/materials.json');
const HAUS_ROOT = process.env.KGX_CAPTURE_HAUS_ROOT;

interface ControlsModule {
  createControlGlassMaterial: typeof createControlGlassMaterial;
  createGlassSurfaceMaterial: typeof createGlassSurfaceMaterial;
}
interface IrModule {
  Theme: typeof Theme;
}

function capture(controls: ControlsModule, ir: IrModule): unknown {
  const out: Record<string, unknown> = {};
  for (const preset of ['kazumi', 'graphite', 'warm', 'ocean'] as const) {
    for (const mode of ['dark', 'light'] as const) {
      const ui = ir.Theme.preset(preset).forAppearance(mode);
      for (const reduced of [false, true]) {
        out[`${preset}/${mode}/${reduced}`] = {
          control: controls.createControlGlassMaterial(ui, undefined, reduced).toIR(),
          card: controls
            .createGlassSurfaceMaterial(ui, {
              variant: 'regular',
              rimPreset: 'none',
              reducedTransparency: reduced,
            })
            .toIR(),
        };
      }
    }
  }
  return JSON.parse(JSON.stringify(out));
}

describe('Mizu preservation (Haus 93580b8f)', () => {
  it.runIf(Boolean(HAUS_ROOT))('captures the Haus reference materials', async () => {
    const root = HAUS_ROOT ?? '';
    const controls = (await import(
      pathToFileURL(resolve(root, 'packages/ui/src/tokens/controls.ts')).href
    )) as ControlsModule;
    const ir = (await import(
      pathToFileURL(resolve(root, 'packages/ui/src/ir/index.ts')).href
    )) as IrModule;
    writeFileSync(FIXTURE, `${JSON.stringify(capture(controls, ir), null, 1)}\n`);
  });

  it('produces the same control and card glass materials as Haus for every palette, mode, and transparency setting', () => {
    expect(existsSync(FIXTURE)).toBe(true);
    expect(capture({ createControlGlassMaterial, createGlassSurfaceMaterial }, { Theme })).toEqual(
      JSON.parse(readFileSync(FIXTURE, 'utf8')),
    );
  });

  it('routes the theme material policy through the same functions', () => {
    for (const reducedTransparency of [false, true]) {
      const r = resolveTheme(mizu, { appearance: 'dark', reducedTransparency });
      const ui = Theme.preset('kazumi').forAppearance('dark');
      expect(r.material('control')).toEqual(
        createControlGlassMaterial(ui, undefined, reducedTransparency).toIR(),
      );
    }
  });

  it('derives the exact Haus palette and geometry, but for the vivid hues of the system', () => {
    for (const preset of ['kazumi', 'graphite', 'warm', 'ocean'] as const) {
      for (const mode of ['dark', 'light'] as const) {
        const { colors, chartSeries, ...rest } = resolveTheme(mizu, {
          palette: preset,
          appearance: mode,
        }).palette;
        const {
          colors: haus,
          chartSeries: series,
          ...hausRest
        } = Theme.preset(preset).palette(mode);
        const changed = Object.keys(haus).filter(
          (name) => !isDeepStrictEqual(Reflect.get(colors, name), Reflect.get(haus, name)),
        );
        const ofSystem = /^(hue|chart\d|critical$|success$|warning$)/;
        expect(changed.filter((name) => !ofSystem.test(name))).toEqual([]);
        expect(Object.keys(colors).toSorted()).toEqual(Object.keys(haus).toSorted());
        expect(rest).toEqual(hausRest);
        expect(chartSeries).toHaveLength(series.length);
        expect(colors.hueBlue).toEqual(systemColor('Blue', mode));
        expect(chartSeries[0]).toEqual(systemColor('Blue', mode));
      }
    }
  });

  it('exposes the native caret and selection defaults as design tokens', () => {
    const resolved = resolveTheme(mizu, { appearance: 'dark' });
    expect(resolved.token('caret.variant')).toBe('plain');
    expect(resolved.token('caret.glowRadius')).toBe(6);
    expect(resolved.token('caret.glowIntensity')).toBe(0.55);
    expect(resolved.token('caret.width')).toBe(2);
    expect(resolved.token('caret.animation')).toBe('pulse');
    expect(resolved.token('caret.periodMs')).toBe(1060);
    expect(resolved.token('caret.minOpacity')).toBe(0);
    expect(resolved.token('caret.cycleMs')).toBe(2400);
    expect(resolved.token('caret.hueStart')).toBe(240);
    expect(resolved.token('caret.hueSpan')).toBe(-160);
    expect(resolved.token('caret.saturation')).toBe(0.85);
    expect(resolved.token('caret.angle')).toBe(180);
    expect(resolved.token('selection.color')).toEqual({
      kind: 'token',
      name: 'accent',
      alpha: 0.35,
    });
  });

  it('keeps the Haus button decoration rules', () => {
    const button = resolveTheme(mizu).component('button');
    const rimOf = (variant: string) => {
      const s = button.slot('decoration', { variant });
      return s.state === 'bound' && s.binding.kind === 'effect' ? s.binding.effect.params : s.state;
    };
    expect(rimOf('glass')).toEqual({ preset: 'pill', opacity: 0.6 });
    expect(rimOf('plain')).toEqual({ preset: 'pill', opacity: 0.42 });
    expect(rimOf('filled')).toBe('disabled');
    const reduced = resolveTheme(mizu, { reducedTransparency: true }).component('button');
    expect(reduced.slot('decoration', { variant: 'glass' }).state).toBe('disabled');
    expect(button.recipe?.resolve({ size: 'lg' }).layout?.height).toEqual({
      unit: 'px',
      value: 40,
    });
  });
});
