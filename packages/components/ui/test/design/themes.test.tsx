/*
 * KazumiGX
 * Licensed under the GNU General Public License v3.0 or later; see LICENSE.
 * SPDX-License-Identifier: GPL-3.0-or-later.
 *
 * With a `design`, the contracted components draw what the KGX theme declares.
 */

import * as React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { buttonContract } from '@kazumigx/contracts';
import { glassRimEffect, liquidGlassEffect, useEffect } from '@kazumigx/effects';
import { SolidMaterial, rgba, type ThemeMode } from '@kazumigx/ir';
import { NativeIrHostAdapter } from '@kazumigx/renderer-native/compilers';
import {
  defineComponentRecipe,
  extendTheme,
  resolveTheme,
  slot,
  type KgxTheme,
} from '@kazumigx/theme';
import { aero, aeroDark } from '@kazumigx/theme-aero';
import { base } from '@kazumigx/theme-base';
import { classic } from '@kazumigx/theme-classic';
import { heroui } from '@kazumigx/theme-heroui';
import { luna } from '@kazumigx/theme-luna';
import { metro } from '@kazumigx/theme-metro';
import { mizu } from '@kazumigx/theme-mizu';
import { shadcn } from '@kazumigx/theme-shadcn';
import * as ui from '../../src/index.js';
import { kitCases, renderCase, type KitEnvironment, type KitModules } from './corpus.js';

const m: KitModules = { React, renderToStaticMarkup, ui, NativeIrHostAdapter };
const cases = kitCases(m);
const h = React.createElement;
const RIM = 'data-haus-glass-rim';
const GLASS_SHADER = 'haus.liquid-glass';
const THEMES: readonly KgxTheme[] = [base, mizu, classic, luna, aero, metro, shadcn, heroui];

function render(
  name: keyof typeof cases,
  design: ui.DesignSource,
  env: Partial<KitEnvironment> & { readonly highContrast?: boolean } = {},
  designSelection?: ui.DesignSelection,
): string {
  const element = cases[name];
  if (!element) throw new Error(`no case ${name}`);
  const { highContrast, ...rest } = env;
  return renderCase(
    m,
    element,
    { mode: 'light', ...rest },
    {
      design,
      ...(designSelection ? { designSelection } : {}),
      ...(highContrast ? { viewport: { reducedMotion: true, highContrast: true } } : {}),
    },
  );
}

describe('kit components styled by KGX themes', () => {
  it('renders every contracted case for every built-in theme on DOM and native hosts', () => {
    for (const theme of THEMES) {
      for (const [name, element] of Object.entries(cases)) {
        for (const native of [false, true]) {
          const out = renderCase(m, element, { mode: 'light', native }, { design: theme });
          expect(out.length, `${theme.id}/${name}`).toBeGreaterThan(20);
          if (native) expect(out).not.toMatch(/<(div|span|button|input)\b/);
        }
      }
    }
  });

  it('gives each theme its own button, card, input and switch', () => {
    for (const name of ['button-glass', 'card-plain', 'input-basic', 'switch-on'] as const) {
      const outputs = new Set(THEMES.map((theme) => render(name, theme)));
      expect(outputs.size, name).toBe(THEMES.length);
    }
  });

  it('draws Classic bevels, sizes and flat fills instead of Liquid Glass', () => {
    const button = render('button-glass', classic);
    expect(button).toContain('height:23px');
    expect(button).toContain('inset 1px 1px 0px 0px rgb(255, 255, 255)');
    expect(button).toContain('background-color:rgb(192, 192, 192)');
    expect(button).not.toContain(RIM);
    expect(button).not.toContain(GLASS_SHADER);
    const box = render('checkbox-on', classic);
    expect(box).toContain('background-color:rgb(255, 255, 255)');
    expect(box).toContain('inset 1px 1px 0px 0px rgb(128, 128, 128)');
    expect(box).toContain('stroke="rgb(0, 0, 0)"');
    const field = render('input-basic', classic);
    expect(field).toContain('inset 1px 1px 0px 0px rgb(128, 128, 128)');
    expect(field).not.toContain(RIM);
  });

  it('uses the overlay policy for the dialog scrim', () => {
    // Classic declares no scrim; Base declares black at 40%.
    expect(render('dialog', classic)).toMatch(/position:fixed[^"]*background-color:transparent/);
    expect(render('dialog', base)).toContain('background-color:rgba(0, 0, 0, 0.4)');
    expect(render('dialog', classic)).toContain('inset 1px 1px 0px 0px rgb(255, 255, 255)');
  });

  it('applies accessibility layers from the viewport', () => {
    expect(render('button-plain', classic, { highContrast: true })).toContain(
      'border:2px solid rgb(0, 0, 0)',
    );
    expect(render('button-glass', mizu, { mode: 'dark' })).toContain(RIM);
    expect(render('button-glass', mizu, { mode: 'dark', reducedTransparency: true })).not.toContain(
      RIM,
    );
  });

  it('renders Mizu as a design with its glass material, rim and pill corners', () => {
    const glass = render('button-glass', mizu, { mode: 'dark' });
    expect(glass).toContain(GLASS_SHADER);
    expect(glass).toContain('border-top-left-radius:999px');
    expect(glass).toContain('height:40px');
    const plain = render('button-plain', mizu, { mode: 'dark' });
    expect(plain).not.toContain(GLASS_SHADER);
    expect(render('card-plain', mizu, { mode: 'dark' })).toContain('border-top-left-radius:24px');
  });

  it('honours disabled decoration slots (Base, HeroUI switch)', () => {
    for (const name of [
      'button-glass',
      'card-glass',
      'input-basic',
      'switch-on',
      'dialog',
    ] as const)
      expect(render(name, base), name).not.toContain(RIM);
    expect(render('switch-on', heroui)).not.toContain(RIM);
  });

  it('follows design selection: palettes and presets', () => {
    const cobalt = render('button-filled', metro, {}, { palette: 'cobalt' });
    const crimson = render('button-filled', metro, {}, { palette: 'crimson' });
    expect(cobalt).not.toBe(crimson);
    // Aero Dark selects the dark appearance when the provider does not force one.
    const Probe = () => h('i', null, ui.useHausUi().theme.mode);
    const mode = (design: ui.DesignSource, provider: ThemeMode | 'auto') =>
      renderToStaticMarkup(h(ui.HausUiProvider, { mode: provider, design }, h(Probe)));
    expect(mode(aeroDark, 'auto')).toBe('<i>dark</i>');
    expect(mode(aero, 'auto')).toBe('<i>light</i>');
    expect(mode(classic, 'dark')).toBe('<i>dark</i>');
  });

  it("maps kit intents onto each theme's own button vocabulary", () => {
    // shadcn: destructive → its destructive variant; plain → ghost (no fill); md → its default size.
    const critical = render('button-destructive', shadcn);
    const ghost = render('button-plain', shadcn);
    expect(critical).not.toBe(render('button-filled', shadcn));
    expect(critical).toContain('height:40px');
    expect(ghost).not.toContain('background-color');
    expect(render('button-disabled', shadcn)).toContain('height:36px');
    // Disabled takes shadcn's disabled look; loading stays at full opacity.
    const dimmed = /<button[^>]*style="[^"]*opacity:0\.5;/;
    expect(render('button-disabled', shadcn)).toMatch(dimmed);
    expect(render('button-loading', shadcn)).not.toMatch(dimmed);
    // HeroUI: filled → solid accent; glass → bordered.
    expect(render('button-glass', heroui)).toContain('border:2px solid');
    expect(render('button-filled', heroui)).not.toBe(render('button-plain', heroui));
    // Classic: filled → the default-button frame.
    expect(render('button-filled', classic)).toContain('border:1px solid rgb(0, 0, 0)');
    expect(render('button-plain', classic)).not.toContain('border:1px solid rgb(0, 0, 0)');
  });

  it('re-resolves the design inside HausUiThemeScope', () => {
    const Probe = () => {
      const ctx = ui.useHausUi();
      return h('i', null, `${ctx.theme.mode}:${ctx.design?.resolved.appearance}`);
    };
    const out = renderToStaticMarkup(
      h(
        ui.HausUiProvider,
        { mode: 'light', design: aero },
        h(ui.HausUiThemeScope, { mode: 'dark', children: h(Probe) }),
      ),
    );
    expect(out).toBe('<i>dark:dark</i>');
  });

  it('keeps Liquid Glass shaders off native records for Classic', () => {
    const records = render('button-glass', classic, { native: true });
    expect(records).not.toContain(GLASS_SHADER);
    expect(render('button-glass', mizu, { native: true, mode: 'dark' })).toContain(GLASS_SHADER);
  });

  it('accepts third-party themes through the public API, with documented fallbacks', () => {
    const custom = extendTheme(base, {
      id: 'acme',
      components: defineComponentRecipe(buttonContract, {
        slots: {
          surface: slot.style({ material: new SolidMaterial(rgba(1, 2, 3)) }),
          label: slot.style({ typography: { weight: 700 } }),
          decoration: slot.effect(useEffect(glassRimEffect, { preset: 'pill', opacity: 0.3 })),
        },
      }),
    });
    const out = render('button-plain', custom);
    expect(out).toContain('background-color:rgb(1, 2, 3)');
    expect(out).toContain('font-weight:700');
    expect(out).toContain(RIM);
    // An effect the kit cannot draw falls back to the binding's style; assets keep the kit default.
    const other = resolveTheme(
      extendTheme(base, {
        id: 'acme-two',
        components: defineComponentRecipe(buttonContract, {
          slots: {
            decoration: slot.effect(useEffect(liquidGlassEffect), { opacity: 0.5 }),
            leading: slot.asset('icon.png'),
            surface: slot.effect(useEffect(liquidGlassEffect)),
          },
        }),
      }),
    ).component('button');
    expect(ui.slotSkin(other, 'decoration')).toEqual({ kind: 'skin', style: { opacity: 0.5 } });
    expect(ui.slotSkin(other, 'leading')).toEqual({ kind: 'default', unsupported: 'asset' });
    expect(ui.slotSkin(other, 'surface')).toEqual({ kind: 'default', unsupported: 'effect' });
  });
});
