import { describe, expect, it } from 'vitest';
import { buttonContract, cardContract, defineComponentContract } from '@kazumigx/contracts';
import { glassRimEffect, useEffect } from '@kazumigx/effects';
import { SolidMaterial, colorToken, px } from '@kazumigx/ir';
import { defineRecipe } from '@kazumigx/styles';
import {
  defineComponentRecipe,
  defineTheme,
  defineThemePreset,
  defineTokens,
  extendTheme,
  resolvePreset,
  resolveTheme,
  slot,
} from '../src/index.js';

const palettes = {
  neutral: {
    id: 'neutral',
    name: 'Neutral',
    neutral: { hue: 0, chroma: 0 },
    accent: { mode: 'monochrome' as const },
  },
  ocean: {
    id: 'ocean',
    name: 'Ocean',
    neutral: { hue: 230, chroma: 0.01 },
    accent: { mode: 'chromatic' as const, hue: 230, chroma: 0.12 },
  },
};
const rim = slot.effect(useEffect(glassRimEffect, { preset: 'pill', opacity: 0.6 }));

const root = defineTheme({
  id: 'root',
  tokens: defineTokens({ radius: { card: 8, control: 4 }, color: { brand: colorToken('accent') } }),
  palettes,
  geometry: { radii: { control: 4, field: 4, inset: 4, card: 8, panel: 12, pill: 999 } },
  materials: {
    solid: {
      card: new SolidMaterial(colorToken('card')),
      control: ({ ui }) => new SolidMaterial(ui.color('controlFill')),
    },
    glassy: { card: null },
  },
  defaults: { palette: 'neutral', material: 'solid' },
  variants: { compact: { tokens: { radius: { control: 2 } } } },
  components: {
    ...defineComponentRecipe(buttonContract, {
      slots: { decoration: rim, label: slot.style({ opacity: 1 }) },
      variantSlots: { variant: { filled: { decoration: slot.disabled } } },
    }),
  },
});

describe('theme definition and inheritance', () => {
  it('linearizes parents depth-first, left to right, once each', () => {
    const a = extendTheme(root, { id: 'a' });
    const b = extendTheme(root, { id: 'b' });
    const c = defineTheme({ id: 'c', extends: [a, b] });
    expect(c.lineage.map((t) => t.id)).toEqual(['root', 'a', 'b', 'c']);
    expect(c.family).toBe('root');
  });

  it('rejects ids that collide within one lineage and invalid ids', () => {
    const impostor = defineTheme({ id: 'root', palettes });
    expect(() => defineTheme({ id: 'x', extends: [root, impostor] })).toThrow(
      /two different themes/,
    );
    expect(() => defineTheme({ id: 'x', extends: root, palettes }).lineage).not.toThrow();
    expect(() => defineTheme({ id: 'Bad Id' })).toThrow(/kebab-case/);
    expect(() => defineTheme({ id: 'root', extends: root })).toThrow(/cycle/);
  });

  it('merges token groups deeply and replaces leaves atomically', () => {
    const child = extendTheme(root, { id: 'child', tokens: { radius: { card: 20 } } });
    const r = resolveTheme(child);
    expect(r.token('radius.card')).toBe(20);
    expect(r.token('radius.control')).toBe(4);
    expect(r.token('color.brand')).toEqual(colorToken('accent'));
    expect(() => r.token('radius.nope' as never)).toThrow(/no token/);
  });

  it('distinguishes inherited, explicitly disabled, and absent slots', () => {
    const noRim = extendTheme(root, {
      id: 'no-rim',
      components: { ...defineComponentRecipe(buttonContract, { slots: { decoration: null } }) },
    });
    expect(resolveTheme(root).component('button').slot('decoration')).toMatchObject({
      state: 'bound',
      from: 'root',
    });
    expect(resolveTheme(noRim).component('button').slot('decoration')).toEqual({
      state: 'disabled',
      from: 'no-rim',
    });
    expect(resolveTheme(noRim).component('button').slot('label')).toMatchObject({ state: 'bound' });
    expect(resolveTheme(noRim).component('button').slot('leading')).toEqual({ state: 'absent' });
  });

  it('drops inherited bindings when a component recipe replaces them', () => {
    const fresh = extendTheme(root, {
      id: 'fresh',
      components: {
        ...defineComponentRecipe(buttonContract, {
          replace: true,
          slots: { surface: slot.style({}) },
        }),
      },
    });
    const button = resolveTheme(fresh).component('button');
    expect(button.slot('decoration')).toEqual({ state: 'absent' });
    expect(button.slotNames()).toEqual(['surface']);
  });

  it('applies variant-specific slots over base slots', () => {
    const button = resolveTheme(root).component('button');
    expect(button.slot('decoration', { variant: 'filled' }).state).toBe('disabled');
    expect(button.slot('decoration', { variant: 'glass' }).state).toBe('bound');
  });

  it('rejects slots the contract does not declare', () => {
    expect(() => defineComponentRecipe(cardContract, { slots: { glow: rim } as never })).toThrow(
      /no slot "glow"/,
    );
  });
});

describe('independent dimensions', () => {
  it('composes any palette with either appearance through the existing OKLCH derivation', () => {
    const darkOcean = resolveTheme(root, { palette: 'ocean', appearance: 'dark' });
    const lightOcean = resolveTheme(root, { palette: 'ocean', appearance: 'light' });
    expect(darkOcean.palette.mode).toBe('dark');
    expect(lightOcean.palette.mode).toBe('light');
    expect(darkOcean.palette.colors.accent).not.toEqual(lightOcean.palette.colors.accent);
    expect(darkOcean.palette.radii.card).toBe(8);
    expect(resolveTheme(root, { appearance: 'system', systemAppearance: 'light' }).appearance).toBe(
      'light',
    );
  });

  it('applies family variants after the base theme', () => {
    expect(resolveTheme(root, { variant: 'compact' }).token('radius.control')).toBe(2);
    expect(() => resolveTheme(root, { variant: 'huge' })).toThrow(/no family variant/);
  });

  it('resolves material policies per role, including factories and explicit none', () => {
    const solid = resolveTheme(root);
    expect(solid.material('card')).toMatchObject({ kind: 'solid' });
    expect(solid.material('control')).toMatchObject({
      kind: 'solid',
      color: solid.palette.colors.controlFill,
    });
    expect(solid.material('window')).toBeUndefined();
    expect(resolveTheme(root, { material: 'glassy' }).material('card')).toBeNull();
    expect(() => resolveTheme(root, { material: 'chrome' })).toThrow(/no material policy "chrome"/);
  });

  it('applies accessibility layers last and reduces motion', () => {
    const t = defineTheme({
      id: 'a11y',
      palettes,
      motion: { enter: { animate: { opacity: 1 }, durationMs: 240, delayMs: 20 } },
      components: { ...defineComponentRecipe(buttonContract, { slots: { decoration: rim } }) },
      accessibility: {
        reducedTransparency: {
          components: { ...defineComponentRecipe(buttonContract, { slots: { decoration: null } }) },
        },
      },
    });
    expect(
      resolveTheme(t, { reducedTransparency: true }).component('button').slot('decoration').state,
    ).toBe('disabled');
    expect(resolveTheme(t, { reducedMotion: true }).motion('enter')).toMatchObject({
      durationMs: 0,
      delayMs: 0,
    });
    expect(resolveTheme(t).motion('enter')?.durationMs).toBe(240);
  });

  it('applies scoped overrides before accessibility', () => {
    const r = resolveTheme(root, { overrides: { tokens: { radius: { card: 99 } } } });
    expect(r.token('radius.card')).toBe(99);
    expect(r.layers).toEqual(['root', 'scoped-overrides']);
  });
});

describe('presets, caching, and inspection', () => {
  it('exposes presets as selections, not new themes', () => {
    const dark = defineThemePreset({
      id: 'root-dark',
      name: 'Root Dark',
      theme: root,
      selection: { appearance: 'dark', palette: 'ocean' },
    });
    const r = resolvePreset(dark);
    expect(r.theme).toBe(root);
    expect([r.appearance, r.paletteId]).toEqual(['dark', 'ocean']);
  });

  it('caches by theme and selection', () => {
    expect(resolveTheme(root, { appearance: 'dark' })).toBe(
      resolveTheme(root, { appearance: 'dark' }),
    );
    expect(resolveTheme(root, { appearance: 'dark' })).not.toBe(
      resolveTheme(root, { appearance: 'light' }),
    );
  });

  it('reports where every slot came from', () => {
    const child = extendTheme(root, {
      id: 'child2',
      components: { ...defineComponentRecipe(buttonContract, { slots: { decoration: null } }) },
    });
    expect(resolveTheme(child).inspect()).toMatchObject({
      lineage: ['root', 'child2'],
      components: {
        button: {
          decoration: { kind: 'disabled', from: 'child2' },
          label: { kind: 'style', from: 'root' },
        },
      },
    });
  });
});

describe('custom components and recipes', () => {
  it('lets applications declare their own component contracts for themes', () => {
    const tile = defineComponentContract({
      name: 'acme.device-tile',
      slots: ['surface', 'state-indicator'],
    });
    const t = extendTheme(root, {
      id: 'acme',
      components: {
        ...defineComponentRecipe(tile, {
          slots: {
            'state-indicator': slot.style({ border: { width: 2, color: colorToken('accent') } }),
          },
        }),
      },
    });
    expect(resolveTheme(t).component('acme.device-tile').slot('state-indicator').state).toBe(
      'bound',
    );
  });

  it('carries typed recipes through themes', () => {
    const recipe = defineRecipe({ variants: { size: { sm: { layout: { height: px(20) } } } } });
    const t = extendTheme(root, {
      id: 'with-recipe',
      components: { ...defineComponentRecipe(buttonContract, { recipe }) },
    });
    expect(
      resolveTheme(t).component('button').recipe?.resolve({ size: 'sm' }).layout?.height,
    ).toEqual(px(20));
  });
});

describe('component intents', () => {
  const root = defineTheme({ id: 'intent-root', palettes, defaults: { palette: 'neutral' } });

  it('translates contract intents to recipe options; mapped intents beat pass-through', () => {
    const theme = extendTheme(root, {
      id: 'intent-child',
      components: defineComponentRecipe(buttonContract, {
        intents: {
          variant: { filled: { tone: 'accent' } },
          size: { md: { size: 'default' } },
        },
      }),
    });
    const button = resolveTheme(theme).component('button');
    // `filled` is consumed by its mapping; the pass-through `tone: neutral` loses to it.
    expect(button.select({ variant: 'filled', tone: 'neutral', size: 'md' })).toEqual({
      tone: 'accent',
      size: 'default',
    });
    expect(button.select({ variant: 'plain', size: undefined })).toEqual({ variant: 'plain' });
    // A child theme replaces one mapping and inherits the rest.
    const grandchild = extendTheme(theme, {
      id: 'intent-grandchild',
      components: defineComponentRecipe(buttonContract, {
        intents: { variant: { filled: { tone: 'strong' } } },
      }),
    });
    expect(
      resolveTheme(grandchild).component('button').select({ variant: 'filled', size: 'md' }),
    ).toEqual({
      tone: 'strong',
      size: 'default',
    });
  });

  it('rejects intents the contract does not declare', () => {
    expect(() =>
      defineComponentRecipe(buttonContract, { intents: { shape: { round: { corners: 'x' } } } }),
    ).toThrow(/no intent "shape"/);
    expect(() =>
      defineComponentRecipe(buttonContract, { intents: { variant: { ghost: { v: 'x' } } } }),
    ).toThrow(/no option "ghost"/);
    expect(() =>
      defineComponentContract({ name: 'bad', slots: ['a'], intents: { size: ['sm', 'sm'] } }),
    ).toThrow(/distinct options/);
  });
});
