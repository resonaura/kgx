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

it('commits region and language changes even when glibc lacks a matching locale or localectl denies access', async () => {
  const s = {
    ...TIME_LOCALE,
    region: 'US',
    preferredLanguages: ['en-US'],
    applyLanguageToLoginWindow: true,
  };
  const call = vi.fn(async (cmd: string) => {
    if (cmd === 'locale') return 'C\nen_US.utf8\nen_CA.utf8';
    if (cmd === 'localectl') throw new Error('Access denied');
    return '';
  });
  const ca = await applyTimeLocale(s, { ...s, region: 'CA' }, call, 1000);
  expect(ca.region).toBe('CA');
  expect(call).not.toHaveBeenCalledWith('localectl', expect.anything(), expect.anything(), expect.anything());

  // Region/language with no generated glibc locale still updates YuzuOS Intl preferences cleanly.
  const de = await applyTimeLocale(ca, { ...ca, region: 'DE', preferredLanguages: ['de-DE'] }, call, 1000);
  expect(de.region).toBe('DE');
  expect(de.preferredLanguages).toEqual(['de']);
});
