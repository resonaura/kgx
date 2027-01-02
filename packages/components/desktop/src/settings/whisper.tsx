/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { Section, Text, Toggle } from '@kgx/ui';
import type { WhisperModelId, WhisperPriority, WhisperWishes } from '../core/wishes.js';
import { useTranslation } from '../locale/i18n.js';
import type { PageProps } from '../programs/settings.js';
import { Choice } from './controls.js';

const MODELS: readonly WhisperModelId[] = ['tiny', 'base', 'small'];
const PRIORITIES: readonly WhisperPriority[] = ['eco', 'balanced', 'fast'];
const LANGUAGES = ['auto', 'en', 'ru', 'uk', 'de', 'fr', 'es'] as const;

const MODEL_LABELS = {
  tiny: 'Tiny (~75 MB · Fastest)',
  base: 'Base (~142 MB · Balanced)',
  small: 'Small (~466 MB · Accurate)',
} as const satisfies Readonly<Record<WhisperModelId, string>>;

const PRIORITY_LABELS = {
  eco: 'Background (Eco · Yields to active apps)',
  balanced: 'Balanced',
  fast: 'Fast',
} as const satisfies Readonly<Record<WhisperPriority, string>>;

const LANGUAGE_LABELS: Readonly<Record<(typeof LANGUAGES)[number], string>> = {
  auto: 'Automatic',
  en: 'English',
  ru: 'Русский',
  uk: 'Українська',
  de: 'Deutsch',
  fr: 'Français',
  es: 'Español',
};

/** System Settings section controlling local low-priority Whisper speech transcription. */
export function WhisperSettingsSection({ state, change }: PageProps): React.ReactElement {
  const t = useTranslation();
  const w = state.wishes.whisper;
  const set = (patch: Partial<WhisperWishes>): void =>
    change({ wishes: { whisper: { ...w, ...patch } } });

  return (
    <Section header={t('Speech Transcription (Whisper)')}>
      <Toggle
        label={t('Background Transcription')}
        isOn={w.enabled}
        onIsOnChange={(enabled) => set({ enabled })}
      />
      <Choice
        label={t('Model')}
        value={w.model}
        items={MODELS}
        name={(id) => t(MODEL_LABELS[id])}
        select={(model) => set({ model })}
      />
      <Choice
        label={t('Language')}
        value={(LANGUAGES.includes(w.language as (typeof LANGUAGES)[number])
          ? w.language
          : 'auto') as (typeof LANGUAGES)[number]}
        items={LANGUAGES}
        name={(lang) => (lang === 'auto' ? t('Automatic') : LANGUAGE_LABELS[lang])}
        select={(language) => set({ language })}
      />
      <Choice
        label={t('CPU Priority')}
        value={w.priority}
        items={PRIORITIES}
        name={(id) => t(PRIORITY_LABELS[id])}
        select={(priority) => set({ priority })}
      />
      <Toggle
        label={t('Pause on Battery')}
        isOn={w.pauseOnBattery}
        onIsOnChange={(pauseOnBattery) => set({ pauseOnBattery })}
      />
      <Text size={11.5} tone="muted">
        {t(
          'Runs locally in the background at low CPU and I/O priority, automatically yielding to foreground apps. Models download once on demand.',
        )}
      </Text>
    </Section>
  );
}
