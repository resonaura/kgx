/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { useTranslation, useLocalize } from '../locale/i18n.js';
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
import { GlassPreview } from '../settings/glass.js';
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
  const t = useTranslation();

  const { caret } = wishes;
  const [text, setText] = React.useState('');
  const set = (next: Partial<CaretWish>): void =>
    change({ wishes: { caret: { ...caret, ...next } } });
  return (
    <>
      <Section footer={t('It grows with the letters beside it.')}>
        <Picker
          label={t('Style')}
          selection={caret.variant}
          options={typedKeys(CARETS).map((value) => ({ value, label: t(CARETS[value]) }))}
          onSelectionChange={(variant) => set({ variant })}
        />
        <Picker
          label={t('Movement')}
          selection={caret.animation}
          options={typedKeys(MOTIONS).map((value) => ({ value, label: t(MOTIONS[value]) }))}
          onSelectionChange={(animation) => set({ animation })}
        />
        <Picker
          label={t('Colour')}
          selection={caret.color}
          options={[
            { value: 'accent', label: t('Accent') },
            { value: 'text', label: t('Text') },
          ]}
          onSelectionChange={(color) => set({ color })}
        />
        <Slider
          label={t('Width')}
          min={1}
          max={6}
          step={0.5}
          value={caret.width}
          onChange={(width) => set({ width })}
        />
      </Section>
      <Section header={t('Try it')}>
        <Input
          aria-label={t('Try the caret')}
          placeholder={t('Write here')}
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
  const t = useTranslation();
  const localize = useLocalize();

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
            ? t('autoSchedule', {
                rise: formatSolarMinutes(solarState.sunriseMinutes),
                set: formatSolarMinutes(solarState.sunsetMinutes),
              })
            : t('Choose Light, Dark, or Auto to follow sunrise and sunset.')
        }
      >
        <LabeledContent label={t('Appearance')}>
          <AppearanceCards mode={appearanceMode} onSelect={selectAppearance} />
        </LabeledContent>

        <GlassPreview
          wallpaper={activeWallpaper}
          strength={wishes.strength}
          change={(strength) => wish({ strength })}
        />
        {wishes.autoAppearance && (
          <>
            <Picker<'solar' | 'custom'>
              label={t('Schedule')}
              selection={wishes.solar.mode}
              options={[
                { value: 'solar', label: t('Sunrise to Sunset (Solar)') },
                { value: 'custom', label: t('Custom Schedule') },
              ]}
              onSelectionChange={(mode) => updateSolar({ mode })}
            />
            {wishes.solar.mode === 'solar' ? (
              <Picker
                label={t('Location')}
                selection={selectedCity}
                options={[
                  { value: 'auto', label: t('Automatic (Time Zone)') },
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
                          label: localize(preset.label),
                        }
                      : undefined,
                  });
                }}
              />
            ) : (
              <>
                <Slider
                  label={`${t('Sunrise')} (${formatSolarMinutes(wishes.solar.sunriseHour * 60)})`}
                  min={4}
                  max={10}
                  step={0.25}
                  value={wishes.solar.sunriseHour}
                  onChange={(sunriseHour) => updateSolar({ sunriseHour })}
                />
                <Slider
                  label={`${t('Sunset')} (${formatSolarMinutes(wishes.solar.sunsetHour * 60)})`}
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
          subtitle={t(
            'Scrub time of day to test automatic Light/Dark switching around sunrise and sunset.',
          )}
        />
      )}

      <Section>
        <LabeledContent label={t('Accent')}>
          <Accents
            chosen={wishes.accent}
            dark={wishes.dark}
            onChoose={(accent) => wish({ accent })}
          />
        </LabeledContent>
        <Picker
          label={t('Text on the accent')}
          selection={wishes.onAccent}
          options={ACCENT_INKS.map((value) => ({ value, label: t(INKS[value]) }))}
          onSelectionChange={(onAccent) => wish({ onAccent })}
        />
        <Slider
          label={t('Contrast')}
          min={0}
          max={1}
          step={0.05}
          minLabel={t('Soft')}
          maxLabel={t('Deep')}
          value={wishes.contrast}
          onChange={(contrast) => wish({ contrast })}
        />
        <Toggle
          label={t('Tint windows with the colour of the wallpaper')}
          isOn={wishes.tintWindows}
          onIsOnChange={(tintWindows) => wish({ tintWindows })}
        />
      </Section>

      <Section header={t('Materials')}>
        <Picker
          label={t('Sidebars')}
          selection={wishes.material}
          options={WINDOW_MATERIALS.map((value) => ({ value, label: SIDEBARS[value] }))}
          onSelectionChange={(material) => wish({ material })}
        />
        <Picker
          label={t('Menu Bar')}
          selection={wishes.bar}
          options={BAR_MATERIALS.map((value) => ({ value, label: BARS[value] }))}
          onSelectionChange={(bar) => wish({ bar })}
        />
      </Section>
      <Section header={t('Wallpaper')}>
        <LabeledContent
          label={activeWallpaper.variant.fullName ?? localize(activeWallpaper.variant.name)}
        >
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
                {t('Manage Wallpaper…')}
              </Button>
            )}
          </Row>
        </LabeledContent>
      </Section>

      <Section header={t('Icons')}>
        <Picker
          label={t('Icons')}
          selection={wishes.icons}
          options={ICON_APPEARANCES.map(({ value, title }) => ({ value, label: localize(title) }))}
          onSelectionChange={(icons) => wish({ icons })}
        />
        {wishes.icons === 'tinted' && (
          <Picker
            label={t('Tint')}
            selection={wishes.tint}
            options={ICON_TINT_COLORS.map(({ value, title }) => ({
              value,
              label: localize(title),
            }))}
            onSelectionChange={(tint) => wish({ tint })}
          />
        )}
        {(wishes.icons === 'clear' || wishes.icons === 'tinted') && (
          <Picker
            label={t('Icon Variation')}
            selection={wishes.shade}
            options={ICON_VARIATIONS.map(({ value, title }) => ({ value, label: localize(title) }))}
            onSelectionChange={(shade) => wish({ shade })}
          />
        )}
      </Section>
    </>
  );
}
