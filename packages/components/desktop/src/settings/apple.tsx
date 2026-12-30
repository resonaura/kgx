/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { Section, Text, Toggle } from '@kgx/ui';
import type { SettingsPort } from '../core/settings.js';
import { useTranslation } from '../locale/i18n.js';
import type { AppleWishes, ApplePart } from '../system/apple.js';
import { LinkRow } from './navigation.js';

const WORDS = {
  airplay: ['AirPlay', 'Show the screen and play sound on Apple TV, Mac, HomePod and speakers.'],
  headphones: [
    'AirPods and Beats',
    'Noise control, the charge of each part and pausing when they are taken out.',
  ],
  findMy: ['Find My Devices', 'Show devices, items and people of an Apple Account in Locator.'],
} as const satisfies Record<ApplePart, readonly [string, string]>;

/** One place for all that speaks with devices and services of Apple. */
export function AppleIntegration({
  apple,
  change,
  go,
}: {
  readonly apple: AppleWishes;
  readonly change: SettingsPort['change'];
  readonly go: (id: string) => void;
}): React.ReactElement {
  const t = useTranslation();
  const set = (patch: Partial<AppleWishes>): void =>
    change({ wishes: { apple: { ...apple, ...patch } } });
  const part = (id: ApplePart): React.ReactElement => {
    const [label, note] = WORDS[id];
    return (
      <Toggle
        key={id}
        label={t(label)}
        description={t(note)}
        isOn={apple.on && apple[id]}
        isDisabled={!apple.on}
        onIsOnChange={(on) => set({ [id]: on })}
      />
    );
  };
  return (
    <>
      <Section
        footer={t(
          'YuzuOS speaks with these devices by its own means. It is neither made nor endorsed by Apple, and an update from Apple can stop a part of it.',
        )}
      >
        <Toggle
          label={t('Work with Apple Devices and Services')}
          isOn={apple.on}
          onIsOnChange={(on) => set({ on })}
        />
      </Section>
      <Section>
        {part('airplay')}
        {part('headphones')}
        {part('findMy')}
      </Section>
      {apple.on && (
        <Section>
          {apple.airplay && (
            <LinkRow id="AirDrop & Handoff" onActivate={() => go('AirDrop & Handoff')} />
          )}
          {apple.headphones && <LinkRow id="Bluetooth" onActivate={() => go('Bluetooth')} />}
          <LinkRow id="Internet Accounts" onActivate={() => go('Internet Accounts')} />
        </Section>
      )}
      {!apple.on && (
        <Text size={12} tone="secondary">
          {t('Mail and calendars in Internet Accounts go on working: they use open standards.')}
        </Text>
      )}
    </>
  );
}
