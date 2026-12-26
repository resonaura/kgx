/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { ICON_APPEARANCES, ICON_TINT_COLORS, ICON_VARIATIONS } from '@kgx/icons';
import { colorToken, corners, GradientMaterial, insets, px, rgba, SolidMaterial } from '@kgx/ir';
import { systemColor, type SwatchTint } from '@kgx/theme-mizu';
import { Box, Input, LabeledContent, Picker, Pressable, Section, Slider, Toggle } from '@kgx/ui';
import {
  ACCENT_INKS,
  ACCENTS,
  BAR_MATERIALS,
  WINDOW_MATERIALS,
  type Accent,
  type CaretWish,
  type Wishes,
} from '../core/wishes.js';
import { useColorTint } from '../view/themed.js';
import { WALLPAPERS } from '../core/wallpapers.js';
import type { PageProps } from './settings.js';

const typedKeys = <Name extends string>(names: Readonly<Record<Name, string>>): readonly Name[] =>
  Object.keys(names).filter((name): name is Name => Object.hasOwn(names, name));

const SIDEBARS = { glass: 'Glass', vibrancy: 'Vibrancy', solid: 'Solid' } as const;
const BARS = { none: 'None', glass: 'Glass', solid: 'Solid' } as const;

const INKS = { auto: 'Automatic', white: 'White', black: 'Black' } as const;
const CARETS = { plain: 'Plain', glow: 'Glow', prismatic: 'Prismatic' } as const;
const MOTIONS = { pulse: 'Pulse', blink: 'Blink', steady: 'Steady' } as const;

/** The colours that go through the whole desktop, as dots; the ring is around the chosen one. */
function Accents({
  chosen,
  dark,
  tint,
  onChoose,
}: {
  readonly chosen: Accent;
  readonly dark: boolean;
  readonly tint: SwatchTint | undefined;
  readonly onChoose: (accent: Accent) => void;
}) {
  return (
    <Box
      role="radiogroup"
      ariaLabel="Accent"
      style={{ layout: { display: 'flex', direction: 'row', gap: px(4) } }}
    >
      {ACCENTS.map((name) => {
        const label = name === 'theme' ? 'Of the theme' : name;
        return (
          <Pressable
            key={name}
            role="radio"
            ariaLabel={label}
            title={label}
            ariaChecked={name === chosen}
            onActivate={() => onChoose(name)}
            style={{
              layout: {
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                width: px(22),
                height: px(22),
                padding: insets(0),
              },
              corners: corners(11, 'round'),
              material: new SolidMaterial(rgba(0, 0, 0, 0)),
              border: {
                width: 2,
                style: 'solid',
                color: name === chosen ? colorToken('textSecondary') : rgba(0, 0, 0, 0),
              },
            }}
          >
            <Box
              ariaHidden
              style={{
                layout: { width: px(14), height: px(14) },
                corners: corners(7, 'round'),
                material:
                  name === 'theme'
                    ? new GradientMaterial(
                        [
                          { offset: 0, color: colorToken('textPrimary') },
                          { offset: 1, color: colorToken('textMuted') },
                        ],
                        135,
                      )
                    : new SolidMaterial(systemColor(name, dark ? 'dark' : 'light', tint)),
              }}
            />
          </Pressable>
        );
      })}
    </Box>
  );
}

/** One caret for all fields and programs. The field on the page shows it. */
export function CaretPage({ state: { wishes }, change }: PageProps) {
  const { caret } = wishes;
  const [text, setText] = React.useState('');
  const set = (next: Partial<CaretWish>): void =>
    change({ wishes: { caret: { ...caret, ...next } } });
  return (
    <>
      <Section footer="It grows with the letters beside it.">
        <Picker
          label="Style"
          selection={caret.variant}
          options={typedKeys(CARETS).map((value) => ({ value, label: CARETS[value] }))}
          onSelectionChange={(variant) => set({ variant })}
        />
        <Picker
          label="Movement"
          selection={caret.animation}
          options={typedKeys(MOTIONS).map((value) => ({ value, label: MOTIONS[value] }))}
          onSelectionChange={(animation) => set({ animation })}
        />
        <Picker
          label="Colour"
          selection={caret.color}
          options={[
            { value: 'accent', label: 'Accent' },
            { value: 'text', label: 'Text' },
          ]}
          onSelectionChange={(color) => set({ color })}
        />
        <Slider
          label="Width"
          min={1}
          max={6}
          step={0.5}
          value={caret.width}
          onChange={(width) => set({ width })}
        />
      </Section>
      <Section header="Try it">
        <Input
          aria-label="Try the caret"
          placeholder="Write here"
          value={text}
          onChange={setText}
          style={{ layout: { height: px(48) }, typography: { size: 24 } }}
        />
      </Section>
    </>
  );
}

/** Colours, wallpaper and icons. */
export function Appearance({ state: { wishes }, change }: PageProps) {
  const wish = (next: Partial<Wishes>): void => change({ wishes: next });
  const tint = useColorTint();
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
      <LabeledContent label="Accent">
        <Accents
          chosen={wishes.accent}
          dark={wishes.dark}
          tint={tint}
          onChoose={(accent) => wish({ accent })}
        />
      </LabeledContent>
      <Picker
        label="Text on the accent"
        selection={wishes.onAccent}
        options={ACCENT_INKS.map((value) => ({ value, label: INKS[value] }))}
        onSelectionChange={(onAccent) => wish({ onAccent })}
      />
      {wishes.dark && (
        <Slider
          label="Contrast"
          minLabel="Low"
          maxLabel="Maximum"
          min={0}
          max={1}
          step={0.01}
          value={wishes.contrast}
          onChange={(contrast) => wish({ contrast })}
        />
      )}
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
      <Toggle
        label="Tint accents and tags with the colour of the wallpaper"
        isOn={wishes.tintColors}
        onIsOnChange={(tintColors) => wish({ tintColors })}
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
