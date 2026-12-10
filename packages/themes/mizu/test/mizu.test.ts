import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { describe, expect, it } from 'vitest';
import { Theme } from '@kazumigx/ir';
import { resolveTheme } from '@kazumigx/theme';
import { createControlGlassMaterial, createGlassSurfaceMaterial, mizu } from '../src/index.js';

const FIXTURE = resolve(import.meta.dirname, 'fixtures/haus-materials.json');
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
  for (const preset of ['haus', 'graphite', 'warm', 'ocean'] as const) {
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
      const ui = Theme.preset('haus').forAppearance('dark');
      expect(r.material('control')).toEqual(
        createControlGlassMaterial(ui, undefined, reducedTransparency).toIR(),
      );
    }
  });

  it('derives the exact Haus palette and geometry', () => {
    for (const preset of ['haus', 'graphite', 'warm', 'ocean'] as const) {
      for (const mode of ['dark', 'light'] as const) {
        expect(resolveTheme(mizu, { palette: preset, appearance: mode }).palette).toEqual(
          Theme.preset(preset).palette(mode),
        );
      }
    }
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
