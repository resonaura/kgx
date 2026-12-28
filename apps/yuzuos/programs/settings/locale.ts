/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { readTimeLocale, type TimeLocale } from '@kgx/desktop';

type Command = 'timedatectl' | 'busctl' | 'localectl' | 'locale';
export type Run = (command: Command, ...args: string[]) => Promise<string>;
const execute = promisify(execFile);
const run: Run = async (command, ...args) => {
  const { stdout } = await execute(command, args, {
    timeout: 10000,
    maxBuffer: 256 * 1024,
    encoding: 'utf8',
  });
  return stdout.trim();
};

// Only the native Settings process can invoke this port, for a user edit.
// Never apply persisted JSON or a remote shell notification to the machine.
export async function applyTimeLocale(
  before: TimeLocale,
  requested: TimeLocale,
  call: Run = run,
  uid = process.getuid?.(),
): Promise<TimeLocale> {
  const next = readTimeLocale(requested, before);
  const timedate = (...args: string[]) => call('timedatectl', '--no-ask-password', ...args);
  const bus = (...args: string[]) =>
    call('busctl', '--system', '--allow-interactive-authorization=no', 'call', ...args);
  if (next.autoTime !== before.autoTime)
    await timedate('set-ntp', next.autoTime ? 'true' : 'false');
  if (next.autoTime && (next.ntpServer !== before.ntpServer || !before.autoTime)) {
    await bus(
      'org.freedesktop.timesync1',
      '/org/freedesktop/timesync1',
      'org.freedesktop.timesync1.Manager',
      'SetRuntimeNTPServers',
      'as',
      '1',
      next.ntpServer,
    );
  }
  if (!next.autoTimeZone && (next.timeZone !== before.timeZone || before.autoTimeZone)) {
    await timedate('set-timezone', next.timeZone);
  }
  if (next.autoTimeZone && !before.autoTimeZone) {
    const zone = await timedate('show', '--property=Timezone', '--value');
    return readTimeLocale({ ...next, timeZone: zone }, next);
  }
  if (!next.autoTime && next.manualDateTimeOffsetMs !== before.manualDateTimeOffsetMs) {
    const micros = (Date.now() + next.manualDateTimeOffsetMs) * 1000;
    if (!Number.isSafeInteger(micros)) throw new RangeError('Invalid timestamp');
    await bus(
      'org.freedesktop.timedate1',
      '/org/freedesktop/timedate1',
      'org.freedesktop.timedate1',
      'SetTime',
      'xbb',
      String(micros),
      'false',
      'false',
    );
    // Once the kernel clock has moved a virtual offset would apply the edit twice.
    return { ...next, manualDateTimeOffsetMs: 0 };
  }
  const language = next.preferredLanguages[0];
  const change = language !== before.preferredLanguages[0] || next.region !== before.region;
  if (change || (!before.applyLanguageToLoginWindow && next.applyLanguageToLoginWindow)) {
    const locales = (await call('locale', '-a'))
      .split(/\r?\n/)
      .filter((l) => /^[a-z]{2}_[A-Z]{2}\.utf-?8$/i.test(l));
    const preferred = new Intl.Locale(language).maximize().region;
    const { language: spoken } = new Intl.Locale(language);
    const match = (region: string | undefined) =>
      locales.find((l) => l.startsWith(spoken + '_' + region + '.'));
    const installed = match(next.region) ?? match(preferred);
    if (!installed || uid === undefined) throw new Error('Locale unavailable');
    if (change)
      await bus(
        'org.freedesktop.Accounts',
        '/org/freedesktop/Accounts/User' + uid,
        'org.freedesktop.Accounts.User',
        'SetLanguage',
        's',
        installed,
      );
    if (next.applyLanguageToLoginWindow)
      await call('localectl', '--no-ask-password', 'set-locale', 'LANG=' + installed);
  }
  return next;
}
