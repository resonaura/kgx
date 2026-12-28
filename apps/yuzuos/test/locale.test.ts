/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { it, expect, vi } from 'vitest';
import { TIME_LOCALE } from '@kgx/desktop';
import { applyTimeLocale } from '../programs/settings/locale.js';

it('invokes timedated only for explicit host edits and does not duplicate manual offsets', async () => {
  const call = vi.fn(async () => '');
  const s = { ...TIME_LOCALE, autoTime: false, autoTimeZone: false, timeZone: 'Asia/Tokyo' };
  await applyTimeLocale(s, { ...s, is24HourTime: !s.is24HourTime }, call);
  expect(call).not.toHaveBeenCalled();
  await applyTimeLocale(s, { ...s, timeZone: 'America/Vancouver' }, call);
  expect(call).toHaveBeenCalledWith(
    'timedatectl',
    '--no-ask-password',
    'set-timezone',
    'America/Vancouver',
  );
  const next = await applyTimeLocale(s, { ...s, manualDateTimeOffsetMs: 60000 }, call);
  expect(next.manualDateTimeOffsetMs).toBe(0);
  expect(call).toHaveBeenLastCalledWith(
    'busctl',
    '--system',
    '--allow-interactive-authorization=no',
    'call',
    'org.freedesktop.timedate1',
    '/org/freedesktop/timedate1',
    'org.freedesktop.timedate1',
    'SetTime',
    'xbb',
    expect.stringMatching(/^\d+$/),
    'false',
    'false',
  );
});
it('restricts system locale updates to installed locales and surfaces service errors', async () => {
  const s = {
    ...TIME_LOCALE,
    region: 'CA',
    preferredLanguages: ['en'],
    applyLanguageToLoginWindow: false,
  };
  const call = vi.fn(async () => 'ru_RU.utf8');
  await applyTimeLocale(s, { ...s, preferredLanguages: ['ru', 'en'] }, call, 1000);
  expect(call).toHaveBeenCalledWith(
    'busctl',
    '--system',
    '--allow-interactive-authorization=no',
    'call',
    'org.freedesktop.Accounts',
    '/org/freedesktop/Accounts/User1000',
    'org.freedesktop.Accounts.User',
    'SetLanguage',
    's',
    'ru_RU.utf8',
  );
  expect(call).toHaveBeenCalledTimes(2);
  await expect(
    applyTimeLocale(s, { ...s, autoTime: false }, async () => {
      throw Error('denied');
    }),
  ).rejects.toThrow('denied');
});
