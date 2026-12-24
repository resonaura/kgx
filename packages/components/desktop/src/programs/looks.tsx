/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { ICON_APPEARANCES, ICON_TINT_COLORS, ICON_VARIATIONS } from '@kgx/icons';
import { Picker, Section, Slider, Toggle } from '@kgx/ui';
import { BAR_MATERIALS, WINDOW_MATERIALS, type Wishes } from '../core/wishes.js';
import { WALLPAPERS } from '../core/wallpapers.js';
import type { PageProps } from './settings.js';

const SIDEBARS = { glass: 'Glass', vibrancy: 'Vibrancy', solid: 'Solid' } as const;
const BARS = { none: 'None', glass: 'Glass', solid: 'Solid' } as const;

/** Colours, wallpaper and icons. */
export function Appearance({ state: { wishes }, change }: PageProps) {
  const wish = (next: Partial<Wishes>): void => change({ wishes: next });
  return (
    <Section>
      <Picker
        label="Appearance"
        selection={wishes.dark ? 'dark' : 'light'}
        options={[
          { value: 'light', label: 'Light' },
          { value: 'dark', label: 'Dark' },
        ]}
        onSelectionChange={(mode) => wish({ dark: mode === 'dark' })}
      />
      <Picker
        label="Wallpaper"
        selection={wishes.wallpaper}
        options={WALLPAPERS.map(({ id, name }) => ({ value: id, label: name }))}
        onSelectionChange={(wallpaper) => wish({ wallpaper })}
      />
      <Toggle
        label="Tint windows with the colour of the wallpaper"
        isOn={wishes.tintWindows}
        onIsOnChange={(tintWindows) => wish({ tintWindows })}
      />
      <Picker
        label="Icons"
        selection={wishes.icons}
        options={ICON_APPEARANCES.map(({ value, title }) => ({ value, label: title }))}
        onSelectionChange={(icons) => wish({ icons })}
      />
      {wishes.icons === 'tinted' && (
        <Picker
          label="Tint"
          selection={wishes.tint}
          options={ICON_TINT_COLORS.map(({ value, title }) => ({ value, label: title }))}
          onSelectionChange={(tint) => wish({ tint })}
        />
      )}
      {(wishes.icons === 'clear' || wishes.icons === 'tinted') && (
        <Picker
          label="Icon Variation"
          selection={wishes.shade}
          options={ICON_VARIATIONS.map(({ value, title }) => ({ value, label: title }))}
          onSelectionChange={(shade) => wish({ shade })}
        />
      )}
    </Section>
  );
}

/** The glass of the shell. */
export function GlassPage({ state: { wishes }, change }: PageProps) {
  const wish = (next: Partial<Wishes>): void => change({ wishes: next });
  return (
    <>
      <Section footer="Blur and backing of the Dock, the menus, the panels and the sidebars.">
        <Slider
          label="Blur strength"
          minLabel="Low"
          maxLabel="Frosted"
          min={0}
          max={1}
          step={0.01}
          value={wishes.strength}
          onChange={(strength) => wish({ strength })}
        />
      </Section>
      <Section header="Windows">
        <Picker
          label="Sidebars"
          selection={wishes.material}
          options={WINDOW_MATERIALS.map((value) => ({ value, label: SIDEBARS[value] }))}
          onSelectionChange={(material) => wish({ material })}
        />
      </Section>
      <Section>
        <Picker
          label="Menu Bar"
          selection={wishes.bar}
          options={BAR_MATERIALS.map((value) => ({ value, label: BARS[value] }))}
          onSelectionChange={(bar) => wish({ bar })}
        />
      </Section>
    </>
  );
}
