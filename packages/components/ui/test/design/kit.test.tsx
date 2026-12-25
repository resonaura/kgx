/*
 * KazumiGX
 * Licensed under the Apache License, Version 2.0; see LICENSE.
 * SPDX-License-Identifier: Apache-2.0.
 *
 * The extended kit (slider, select, popover, segmented, tabs, menu, sheet, stepper, progress,
 * toolbar, alert, sidebar) under KGX themes, the input placeholder slot, and Liquid Glass settings
 * reaching theme material factories.
 */

import * as React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import {
  inputContract,
  popoverContract,
  selectContract,
  sheetContract,
  sliderContract,
} from '@kgx/contracts';
import {
  SolidMaterial,
  Theme,
  colorToken,
  corners,
  rgba,
  type PersistentBarGlassConfig,
} from '@kgx/ir';
import { NativeIrHostAdapter } from '@kgx/renderer-mobile/compilers';
import { defineComponentRecipe, extendTheme, resolveTheme, slot } from '@kgx/theme';
import { base } from '@kgx/theme-base';
import { classic } from '@kgx/theme-classic';
import { mizu, vividColors } from '@kgx/theme-mizu';
import * as ui from '../../src/index.js';
import { KIT_ENVIRONMENTS, kitCases, renderCase, type KitModules } from './corpus.js';

const m: KitModules = { React, renderToStaticMarkup, ui, NativeIrHostAdapter };
const cases = kitCases(m);
const RIM = /data-kgx-glass-rim/g;
const GLASS_SHADER = 'haus.liquid-glass';
const RAISED = 'inset 1px 1px 0px 0px rgb(255, 255, 255)';
const SUNKEN = 'inset 1px 1px 0px 0px rgb(128, 128, 128)';
const NAVY = 'rgb(0, 0, 128)';
const GLASS: PersistentBarGlassConfig = {
  enabled: true,
  recipe: 'dock',
  sliderMode: 1,
  blurPx: 31,
};

/** Extended-kit cases with no Button inside (buttons carry Mizu's own recipe). */
const BUTTONLESS = [
  'slider',
  'select-closed',
  'select-open',
  'combobox-open',
  'segmented',
  'tabs',
  'sheet',
  'stepper',
  'progress',
  'toolbar-group',
  'alert',
  'sidebar',
] as const;
const EXTENDED = [...BUTTONLESS, 'menu-open', 'toolbar'] as const;

function render(
  name: string,
  design: ui.DesignSource,
  mode: 'dark' | 'light' = 'dark',
  extra: Readonly<Record<string, unknown>> = {},
): string {
  const element = cases[name];
  if (!element) throw new Error(`no case ${name}`);
  return renderCase(m, element, { mode }, { design, ...extra });
}

const rims = (out: string) => (out.match(RIM) ?? []).length;

describe('extended kit under KGX themes', () => {
  it('Mizu reproduces the kit exactly where no Button is involved, in its own hues', () => {
    const theme = Theme.default.extend({
      overrides: { light: vividColors('light'), dark: vividColors('dark') },
    });
    for (const name of BUTTONLESS) {
      const element = cases[name];
      if (!element) throw new Error(name);
      for (const [env, spec] of Object.entries(KIT_ENVIRONMENTS)) {
        expect(renderCase(m, element, spec, { design: mizu }), `${name}@${env}`).toBe(
          renderCase(m, element, spec, { theme, caret: { color: colorToken('accent') } }),
        );
      }
    }
  });

  it('Base draws every extended component flat: no rim, no glass shader', () => {
    for (const name of EXTENDED) {
      const out = render(name, base);
      expect(rims(out), name).toBe(0);
      expect(out, name).not.toContain(GLASS_SHADER);
    }
  });

  it('Base modal surfaces sit on the overlay-policy scrim', () => {
    expect(render('alert', base)).toContain('background-color:rgba(0, 0, 0, 0.4)');
  });

  it('Classic bevels wells and panels and selects in navy', () => {
    for (const name of ['progress', 'stepper', 'select-closed', 'slider', 'segmented', 'sidebar']) {
      expect(render(name, classic, 'light'), name).toContain(SUNKEN);
    }
    for (const name of ['sheet', 'menu-open', 'select-open']) {
      expect(render(name, classic, 'light'), name).toContain(RAISED);
    }
    for (const name of ['progress', 'sidebar', 'select-open']) {
      expect(render(name, classic, 'light'), name).toContain(NAVY);
    }
    for (const name of EXTENDED) {
      expect(render(name, classic, 'light'), name).not.toBe(render(name, base, 'light'));
    }
  });

  it('grouped plain buttons leave the decoration to their group', () => {
    expect(rims(render('toolbar', mizu))).toBe(
      rims(renderCase(m, cases.toolbar!, { mode: 'dark' })),
    );
  });

  it('honours bound, disabled and per-state slots of a custom theme', () => {
    const red = new SolidMaterial(rgba(201, 1, 2));
    const custom = extendTheme(mizu, {
      id: 'acme-kit',
      components: {
        ...defineComponentRecipe(sliderContract, {
          slots: { rail: slot.style({ material: red }) },
        }),
        ...defineComponentRecipe(sheetContract, { slots: { decoration: slot.disabled } }),
        ...defineComponentRecipe(popoverContract, {
          variantSlots: {
            state: {
              selected: { option: slot.style({ material: new SolidMaterial(rgba(3, 4, 5)) }) },
            },
          },
        }),
      },
    });
    expect(render('slider', custom)).toContain('background-color:rgb(201, 1, 2)');
    expect(render('slider', mizu)).not.toContain('rgb(201, 1, 2)');
    expect(rims(render('sheet', custom))).toBe(0);
    expect(rims(render('sheet', mizu))).toBe(1);
    const open = render('select-open', custom);
    expect(open.match(/rgb\(3, 4, 5\)/g)).toHaveLength(1);
  });
});

describe('input placeholder slot', () => {
  const tinted = extendTheme(base, {
    id: 'acme-placeholder',
    components: defineComponentRecipe(inputContract, {
      slots: { placeholder: slot.style({ typography: { color: rgba(9, 8, 7) } }) },
    }),
  });

  it('passes a bound placeholder colour to the DOM input', () => {
    const out = render('input-basic', tinted);
    expect(out).toContain('data-kgx-placeholder=""');
    expect(out).toContain('--kgx-placeholder:rgb(9, 8, 7)');
  });

  it('leaves the host default without a theme, and binds the placeholder of the base theme', () => {
    expect(render('input-basic', base)).toContain('data-kgx-placeholder=""');
    expect(renderCase(m, cases['input-basic']!, { mode: 'dark' })).not.toContain('kgx-placeholder');
  });
});

describe('Liquid Glass settings reach theme materials', () => {
  it('Mizu control glass follows the provided settings', () => {
    const plain = resolveTheme(mizu).material('control');
    const tuned = resolveTheme(mizu, { liquidGlass: GLASS }).material('control');
    expect(tuned).not.toEqual(plain);
  });

  it('the kit hands the provider settings to policy materials', () => {
    const policyField = extendTheme(mizu, {
      id: 'acme-policy',
      components: defineComponentRecipe(selectContract, {
        slots: { field: slot.style({ corners: corners(4, 'round') }) },
      }),
    });
    const without = render('select-closed', policyField);
    const withGlass = render('select-closed', policyField, 'dark', { liquidGlass: GLASS });
    expect(withGlass).not.toBe(without);
    expect(render('select-closed', mizu, 'dark', { liquidGlass: GLASS })).toBe(
      renderCase(m, cases['select-closed']!, { mode: 'dark' }, { liquidGlass: GLASS }),
    );
  });
});
