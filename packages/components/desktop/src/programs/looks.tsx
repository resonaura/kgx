/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { ICON_APPEARANCES, ICON_TINT_COLORS, ICON_VARIATIONS } from '@kgx/icons';
import { colorToken, corners, px } from '@kgx/ir';
import {
  Box,
  Button,
  computeSolarState,
  formatSolarMinutes,
  Input,
  LabeledContent,
  Picker,
  Row,
  Section,
  Slider,
  SOLAR_LOCATION_PRESETS,
  SOLAR_PHASE_LABELS,
  Toggle,
  WallpaperSurface,
  type AppearanceMode,
} from '@kgx/ui';
import { resolveDesktopWallpaper } from '../core/wallpapers.js';
import {
  ACCENT_INKS,
  BAR_MATERIALS,
  WINDOW_MATERIALS,
  type CaretWish,
  type Wishes,
} from '../core/wishes.js';
import { Accents, AppearanceCards } from './looks-controls.js';
import type { PageProps } from './settings.js';
import { SolarPreviewBar } from './wallpaper/index.js';

const typedKeys = <Name extends string>(names: Readonly<Record<Name, string>>): readonly Name[] =>
  Object.keys(names).filter((name): name is Name => Object.hasOwn(names, name));

const SIDEBARS = { glass: 'Glass', vibrancy: 'Vibrancy', solid: 'Solid' } as const;
const BARS = { none: 'None', glass: 'Glass', solid: 'Solid' } as const;

const INKS = { auto: 'Automatic', white: 'White', black: 'Black' } as const;
const CARETS = { plain: 'Plain', glow: 'Glow', prismatic: 'Prismatic' } as const;
const MOTIONS = { pulse: 'Pulse', blink: 'Blink', steady: 'Steady' } as const;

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

/** Colours, solar Light/Dark Auto schedule, wallpaper shortcut, and icons. */
export function Appearance({
  state: { wishes },
  change,
  onOpenPage,
}: PageProps & { readonly onOpenPage?: (id: string) => void }) {
  const wish = (next: Partial<Wishes>): void => change({ wishes: next });
  const appearanceMode: AppearanceMode = wishes.autoAppearance
    ? 'auto'
    : wishes.dark
      ? 'dark'
      : 'light';
  const solarState = React.useMemo(
    () => computeSolarState(new Date(), wishes.solar),
    [wishes.solar],
  );
  const activeWallpaper = React.useMemo(
    () =>
      resolveDesktopWallpaper(wishes.wallpaper, {
        dark: wishes.dark,
        behavior: wishes.wallpaperBehavior,
        fit: wishes.wallpaperFit,
        solar: solarState,
      }),
    [wishes.wallpaper, wishes.dark, wishes.wallpaperBehavior, wishes.wallpaperFit, solarState],
  );

  const selectAppearance = (next: AppearanceMode): void => {
    if (next === 'auto') {
      wish({ autoAppearance: true, dark: solarState.isDark });
    } else {
      wish({ autoAppearance: false, dark: next === 'dark' });
    }
  };

  const updateSolar = (patch: Partial<Wishes['solar']>): void => {
    const nextSolar = { ...wishes.solar, ...patch };
    const nextDark = wishes.autoAppearance
      ? computeSolarState(new Date(), nextSolar).isDark
      : wishes.dark;
    wish({ solar: nextSolar, dark: nextDark });
  };

  const selectedCity =
    wishes.solar.location === undefined
      ? 'auto'
      : (SOLAR_LOCATION_PRESETS.find((city) => city.label === wishes.solar.location?.label)?.id ??
        'auto');

  return (
    <>
      <Section
        footer={
          wishes.autoAppearance
            ? `Auto switches to Light at sunrise (${formatSolarMinutes(solarState.sunriseMinutes)}) and Dark at sunset (${formatSolarMinutes(solarState.sunsetMinutes)}). Currently ${SOLAR_PHASE_LABELS[solarState.phase]}.`
            : 'Choose Light, Dark, or Auto to follow sunrise and sunset.'
        }
      >
        <LabeledContent label="Appearance">
          <AppearanceCards mode={appearanceMode} onSelect={selectAppearance} />
        </LabeledContent>

        {wishes.autoAppearance && (
          <>
            <Picker<'solar' | 'custom'>
              label="Schedule"
              selection={wishes.solar.mode}
              options={[
                { value: 'solar', label: 'Sunrise to Sunset (Solar)' },
                { value: 'custom', label: 'Custom Schedule' },
              ]}
              onSelectionChange={(mode) => updateSolar({ mode })}
            />
            {wishes.solar.mode === 'solar' ? (
              <Picker
                label="Location"
                selection={selectedCity}
                options={[
                  { value: 'auto', label: 'Automatic (Time Zone)' },
                  ...SOLAR_LOCATION_PRESETS.map((city) => ({
                    value: city.id,
                    label: city.label ?? city.id,
                  })),
                ]}
                onSelectionChange={(id) => {
                  const preset = SOLAR_LOCATION_PRESETS.find((city) => city.id === id);
                  updateSolar({
                    location: preset
                      ? {
                          latitude: preset.latitude,
                          longitude: preset.longitude,
                          label: preset.label,
                        }
                      : undefined,
                  });
                }}
              />
            ) : (
              <>
                <Slider
                  label={`Sunrise (${formatSolarMinutes(wishes.solar.sunriseHour * 60)})`}
                  min={4}
                  max={10}
                  step={0.25}
                  value={wishes.solar.sunriseHour}
                  onChange={(sunriseHour) => updateSolar({ sunriseHour })}
                />
                <Slider
                  label={`Sunset (${formatSolarMinutes(wishes.solar.sunsetHour * 60)})`}
                  min={15}
                  max={23}
                  step={0.25}
                  value={wishes.solar.sunsetHour}
                  onChange={(sunsetHour) => updateSolar({ sunsetHour })}
                />
              </>
            )}
          </>
        )}
      </Section>

      {wishes.autoAppearance && (
        <SolarPreviewBar
          solar={wishes.solar}
          onChange={updateSolar}
          subtitle="Scrub time of day to test automatic Light/Dark switching around sunrise and sunset."
        />
      )}

      <Section>
        <LabeledContent label="Accent">
          <Accents
            chosen={wishes.accent}
            dark={wishes.dark}
            onChoose={(accent) => wish({ accent })}
          />
        </LabeledContent>
        <Picker
          label="Text on the accent"
          selection={wishes.onAccent}
          options={ACCENT_INKS.map((value) => ({ value, label: INKS[value] }))}
          onSelectionChange={(onAccent) => wish({ onAccent })}
        />
        <Slider
          label="Contrast"
          min={0}
          max={1}
          step={0.05}
          minLabel="Soft"
          maxLabel="Deep"
          value={wishes.contrast}
          onChange={(contrast) => wish({ contrast })}
        />
        <Toggle
          label="Tint windows with the colour of the wallpaper"
          isOn={wishes.tintWindows}
          onIsOnChange={(tintWindows) => wish({ tintWindows })}
        />
      </Section>

      <Section header="Wallpaper">
        <LabeledContent label={activeWallpaper.variant.fullName ?? activeWallpaper.variant.name}>
          <Row gapPx={10} style={{ layout: { alignItems: 'center' } }}>
            <Box
              ariaHidden
              style={{
                layout: { position: 'relative', width: px(54), height: px(34), overflow: 'hidden' },
                corners: corners(6, 'round'),
                border: { width: 1, style: 'solid', color: colorToken('border') },
              }}
            >
              <WallpaperSurface wallpaper={activeWallpaper} thumbnail transitionMs={0} />
            </Box>
            {onOpenPage && (
              <Button size="sm" variant="secondary" onClick={() => onOpenPage('Wallpaper')}>
                Manage Wallpaper…
              </Button>
            )}
          </Row>
        </LabeledContent>
      </Section>

      <Section header="Icons">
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
    </>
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
