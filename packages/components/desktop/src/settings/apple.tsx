/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { Section, Text, Toggle } from '@kgx/ui';
import type { SettingsPort } from '../core/settings.js';
import { useTranslation } from '../locale/i18n.js';
import type { AppleWishes, ApplePart } from '../system/apple.js';
import { AppleAccountCard } from '../system/apple-account.js';
import type { AppleAccount } from '../programs/sync/index.js';
import type { ContinuityPort } from '../continuity/types.js';
import { ContinuitySettingsCard } from './continuity-card.js';
import { LinkRow } from './navigation.js';

const WORDS = {
  airplay: ['AirPlay', 'Show the screen and play sound on Apple TV, Mac, HomePod and speakers.'],
  headphones: [
    'AirPods and Beats',
    'Noise control, the charge of each part and pausing when they are taken out.',
  ],
  photos: ['Photos', 'Show the photos and videos of iCloud in Photos.'],
  notes: ['Notes', 'Sync notes and attachments two-way with iCloud Notes.'],
  reminders: ['Reminders', 'Sync lists and reminders two-way with iCloud Reminders.'],
  drive: ['iCloud Drive', 'Browse, cache, and edit your iCloud Drive files inside Files.'],
  calendar: ['Calendar', 'Sync iCloud calendars and events in Calendar.'],
  findMy: ['Find My Devices', 'Show the devices of an Apple Account and of its family in Locator.'],
  backgroundSync: [
    'Background Sync',
    'Keep iCloud services, calendars, notes, and photos refreshed in the background.',
  ],
} as const satisfies Record<ApplePart, readonly [string, string]>;

/** One place for all that speaks with devices and services of Apple. */
export function AppleIntegration({
  account,
  continuity,
  apple,
  change,
  go,
}: {
  /** Left out where nothing reaches Apple. */
  readonly account: AppleAccount | undefined;
  readonly continuity?: ContinuityPort | undefined;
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
      </Section>
      {account && apple.on && <AppleAccountCard account={account} />}
      {continuity && <ContinuitySettingsCard continuity={continuity} account={account} />}
      <Section
        footer={t(
          'With Advanced Data Protection on, Apple gives photos and notes to your Apple devices only. People and AirTags are never told to other computers.',
        )}
      >
        {part('photos')}
        {part('notes')}
        {part('reminders')}
        {part('drive')}
        {part('calendar')}
        {part('findMy')}
      </Section>
      <Section>{part('backgroundSync')}</Section>
      {apple.on && (
        <Section
          footer={t(
            'Mail and calendars of iCloud are added in their programs with an app-specific password, which you make at account.apple.com.',
          )}
        >
          {apple.airplay && (
            <LinkRow id="Nearby & Casting" onActivate={() => go('Nearby & Casting')} />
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
