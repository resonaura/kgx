/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { resolveColorToRgbaTuple } from '@kgx/host';
import { colorToken } from '@kgx/ir';
import { LabeledContent, Picker, Section, Slider, Toggle, useKgxUi } from '@kgx/ui';
import { formatSystemTime, useSystemNow, useSystemTimeLocale } from '../locale/system.js';
import { useTranslation, type Message } from '../locale/i18n.js';
import { TintPicker } from '../lock/avatar.js';
import { SWATCHES, type Swatch } from '../lock/colors.js';
import type { PageProps } from '../programs/settings.js';
import { FILTERS, type FilterKind, type Rgb } from '../system/colors.js';
import {
  INVERTS,
  NIGHT_MODES,
  nightNow,
  switchNight,
  type Invert,
  type NightMode,
  type SightWishes,
} from '../system/sight.js';

type SightProps = PageProps & { readonly can: boolean };

function useSight({ state, change }: PageProps) {
  const { sight } = state.wishes;
  return {
    sight,
    see: (next: Partial<SightWishes>): void => change({ wishes: { sight: { ...sight, ...next } } }),
  };
}

const NIGHTS: Readonly<Record<NightMode, Message>> = {
  off: 'invertOff',
  custom: 'nightCustom',
  sun: 'nightSun',
};
const HALF_HOURS = Array.from({ length: 48 }, (_, index) => index * 30);

function Hour({
  label,
  value,
  onChange,
}: {
  readonly label: string;
  readonly value: number;
  readonly onChange: (minutes: number) => void;
}) {
  const system = useSystemTimeLocale();
  const all = HALF_HOURS.includes(value)
    ? HALF_HOURS
    : [...HALF_HOURS, value].sort((a, b) => a - b);
  // Any day does, as only the hour is shown; UTC has no hour that is left out.
  const name = (minutes: number): string =>
    formatSystemTime({ ...system, timeZone: 'UTC' }, new Date(minutes * 60_000));
  return (
    <Picker
      label={label}
      selection={String(value)}
      options={all.map((minutes) => ({ value: String(minutes), label: name(minutes) }))}
      onSelectionChange={(next) => onChange(Number(next))}
    />
  );
}

export function NightShift(props: SightProps) {
  const t = useTranslation();
  const system = useSystemTimeLocale();
  const now = useSystemNow(false);
  const { sight, see } = useSight(props);
  const { solar } = props.state.wishes;
  const { night } = sight;
  const set = (next: Partial<typeof night>): void =>
    see({ night: { ...night, byHand: null, ...next } });
  const { on, next } = nightNow(night, solar, now);
  if (!props.can) return <Section header={t('nightShift')} footer={t('notHere')} />;
  return (
    <Section header={t('nightShift')} footer={t('nightHint')}>
      <Picker<NightMode>
        label={t('schedule')}
        selection={night.mode}
        options={NIGHT_MODES.map((mode) => ({ value: mode, label: t(NIGHTS[mode]) }))}
        onSelectionChange={(mode) => set({ mode })}
      />
      {night.mode === 'custom' && (
        <>
          <Hour label={t('nightFrom')} value={night.from} onChange={(from) => set({ from })} />
          <Hour label={t('nightTo')} value={night.to} onChange={(to) => set({ to })} />
        </>
      )}
      <Toggle
        label={t('nightNow')}
        {...(on ? { description: t('nightUntil', { time: formatSystemTime(system, next) }) } : {})}
        isOn={on}
        onIsOnChange={(wanted) => see({ night: switchNight(night, solar, wanted) })}
      />
      <Slider
        label={t('warmth')}
        min={0}
        max={1}
        step={0.05}
        value={night.warmth}
        onChange={(warmth) => see({ night: { ...night, warmth } })}
      />
    </Section>
  );
}

const FILTER_NAMES: Readonly<Record<FilterKind, Message>> = {
  none: 'filterNone',
  grayscale: 'filterGrayscale',
  protanopia: 'filterProtanopia',
  deuteranopia: 'filterDeuteranopia',
  tritanopia: 'filterTritanopia',
  tint: 'filterTint',
};
const INVERT_NAMES: Readonly<Record<Invert, Message>> = {
  off: 'invertOff',
  smart: 'invertSmart',
  classic: 'invertClassic',
};
const TINTS = SWATCHES.filter((token) => token !== 'textSecondary' && token !== 'infoForeground');

export function ColorFilters(props: SightProps) {
  const t = useTranslation();
  const { theme } = useKgxUi();
  const { sight, see } = useSight(props);
  const { filter } = sight;
  const set = (next: Partial<typeof filter>): void => see({ filter: { ...filter, ...next } });
  const rgb = (token: Swatch): Rgb => {
    const [r, g, b] = resolveColorToRgbaTuple(colorToken(token), theme);
    return [r, g, b];
  };
  const near = (token: Swatch): number =>
    rgb(token).reduce((sum, part, i) => sum + Math.abs(part - (filter.tint[i] ?? 0)), 0);
  if (!props.can) return <Section header={t('colorFilters')} footer={t('notHere')} />;
  return (
    <Section header={t('colorFilters')} footer={t('filterHint')}>
      <Picker<FilterKind>
        label={t('filterType')}
        selection={filter.kind}
        options={FILTERS.map((kind) => ({ value: kind, label: t(FILTER_NAMES[kind]) }))}
        onSelectionChange={(kind) =>
          set({ kind, ...(kind === 'tint' ? { tint: rgb('hueOrange'), strength: 0.5 } : {}) })
        }
      />
      {filter.kind !== 'none' && (
        <Slider
          label={t('strength')}
          min={0}
          max={1}
          step={0.05}
          value={filter.strength}
          onChange={(strength) => set({ strength })}
        />
      )}
      {filter.kind === 'tint' && (
        <LabeledContent label={t('filterTint')}>
          <TintPicker
            colours={TINTS}
            value={TINTS.reduce((best, token) => (near(token) < near(best) ? token : best))}
            change={(token) => set({ tint: rgb(token) })}
          />
        </LabeledContent>
      )}
      <Picker<Invert>
        label={t('invertColors')}
        selection={sight.invert}
        options={INVERTS.map((kind) => ({ value: kind, label: t(INVERT_NAMES[kind]) }))}
        onSelectionChange={(invert) => see({ invert })}
      />
      <Toggle label={t('dimScreen')} isOn={sight.dim} onIsOnChange={(dim) => see({ dim })} />
    </Section>
  );
}
