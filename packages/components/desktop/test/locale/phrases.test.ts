/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { beforeAll, describe, expect, it } from 'vitest';
import { loadWords } from '../../src/locale/languages/words.js';
import { say, type Message } from '../../src/locale/messages.js';
import { phrase, phraseWords } from '../../src/locale/phrase.js';
import { TIME_LOCALE } from '../../src/locale/state.js';
import { alarmWords, ruleWords } from '../../src/programs/calendar/library/words.js';
import { buildTimerNotification, labelOf } from '../../src/programs/clock/storage.js';

const speaking = (...preferredLanguages: string[]) => ({
  ...TIME_LOCALE,
  preferredLanguages,
});
const [us, ru, de, ja] = ['en-US', 'ru', 'de', 'ja'].map((tag) => speaking(tag));

beforeAll(() => loadWords(['de', 'ja']));

describe('what a program has to say', () => {
  const told = (languages: string[]) => (key: Message, values?: Record<string, string | number>) =>
    say(languages, key, values);

  it('is told in the language of the person, and the words of others are left', () => {
    const failed = phrase('Not saved: {reason}', { reason: 'EROFS' });
    expect(phraseWords(failed, told(['en-US']))).toBe('Not saved: EROFS');
    expect(phraseWords(failed, told(['ru']))).toBe('Не сохранено: EROFS');
    expect(phraseWords('EROFS', told(['ru']))).toBe('EROFS');
    expect(phraseWords('Page removed', told(['ru']))).toBe('Страница удалена');
  });
});

describe('the rules of a calendar in words', () => {
  const rule = {
    every: 'weekly',
    interval: 2,
    weekStart: 1,
    days: [{ day: 1 }],
    count: 5,
  } as const;

  it('take the endings of the language', () => {
    expect(ruleWords(rule, us)).toBe('Every 2 weeks · Monday · Times: 5');
    expect(ruleWords(rule, ru)).toBe('Каждые 2 недели · понедельник · Повторов: 5');
    expect(ruleWords(rule, de)).toBe('Alle 2 Wochen · Montag · Anzahl: 5');
  });

  it('name the last and the second day of a month', () => {
    const monthly = { every: 'monthly', interval: 1, weekStart: 1 } as const;
    expect(ruleWords({ ...monthly, days: [{ day: 5, nth: -1 }] }, us)).toBe(
      'Every Month · Friday (the last)',
    );
    expect(ruleWords({ ...monthly, days: [{ day: 0, nth: 2 }] }, us)).toBe(
      'Every Month · Sunday (no. 2)',
    );
    expect(ruleWords({ ...monthly, monthDays: [1, -1] }, us)).toBe(
      'Every Month · Days of the month: 1, the last',
    );
  });

  it('tell when an alarm comes', () => {
    expect(alarmWords(0, us)).toBe('At time of event');
    expect(alarmWords(60, us)).toBe('1 hour before');
    expect(alarmWords(2880, ru)).toBe('2 дня до начала');
    expect(alarmWords(-15, us)).toBe('15 minutes after');
  });
});

describe('the names of alarms and timers', () => {
  it('are translated only when the system gave them', () => {
    expect(labelOf('Tea', 'Timer', ja ?? TIME_LOCALE)).toBe('お茶');
    expect(labelOf('Сварить борщ', 'Timer', ja ?? TIME_LOCALE)).toBe('Сварить борщ');
    expect(labelOf('  ', 'Alarm', ru ?? TIME_LOCALE)).toBe('Будильник');
  });

  it('come with the buttons of the language', () => {
    const spec = buildTimerNotification(
      {
        id: 't',
        label: '',
        durationMs: 60_000,
        remainingMs: 0,
        endsAt: null,
        running: false,
        createdAt: 0,
        sound: 'furin',
      },
      ru ?? TIME_LOCALE,
    );
    expect(spec.title).toBe('Таймер');
    expect(spec.actions.map(({ label }) => label)).toEqual(['Повтор', 'Стоп']);
  });
});
