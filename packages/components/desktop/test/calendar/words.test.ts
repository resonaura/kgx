/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */
import { describe, expect, it } from 'vitest';
import { say } from '../../src/locale/i18n.js';
import { readGeo, geoLink } from '../../src/programs/geo.js';
import { whenIn } from '../../src/programs/calendar/time/when.js';
import { DAY, HOUR, MINUTE } from '../../src/programs/calendar/time/zone.js';

/** A Wednesday, at ten. */
const TODAY = Date.UTC(2026, 11, 30);
const NOW = TODAY + 10 * HOUR;
const LANGUAGES = 'en-US ru uk pl de es fr it pt-BR pt-PT ja ko zh-Hans zh-Hant'.split(' ');
const at = (text: string) => {
  const found = whenIn(text, NOW);
  return found && [new Date(found.start).toISOString().slice(0, 16), found.rest];
};

describe('a time in plain words', () => {
  it.each(LANGUAGES)('is read from what the field of %s proposes', (language) => {
    const text = say([language], 'Lunch tomorrow at 1 pm');
    const found = whenIn(text, NOW);
    expect(found?.start, text).toBe(TODAY + DAY + 13 * HOUR);
    expect(found?.allDay).toBe(false);
    expect(found?.rest, text).not.toMatch(/\d|^$/);
  });

  it('knows the days and months of many languages', () => {
    expect(at('Zahnarzt am Freitag um 9:30')).toEqual(['2027-01-01T09:30', 'Zahnarzt']);
    expect(at('Kino w sobotę o 20:15')).toEqual(['2027-01-02T20:15', 'Kino']);
    expect(at('Cena el 5 de mayo a las 21')).toEqual(['2027-05-05T21:00', 'Cena']);
    expect(at('Dentiste lundi à 9h15')).toEqual(['2027-01-04T09:15', 'Dentiste']);
    expect(at('Reunião segunda-feira às 10')).toEqual(['2027-01-04T10:00', 'Reunião']);
    expect(at('1月5日 午後3時半 会議')).toEqual(['2027-01-05T15:30', '会議']);
    expect(at('金曜日 映画')).toEqual(['2027-01-01T00:00', '映画']);
    expect(at('星期五晚上8点电影')).toEqual(['2027-01-01T20:00', '电影']);
  });

  it('leaves words alone that only look like one', () => {
    expect(at('Mail 5 people')).toBeNull();
    expect(at('Lunch 10 am friday')).toEqual(['2027-01-01T10:00', 'Lunch']);
  });

  it('takes the day that is given for a time without one', () => {
    const found = whenIn('Tea 9:15', NOW, TODAY + 3 * DAY);
    expect(found?.start).toBe(TODAY + 3 * DAY + 9 * HOUR + 15 * MINUTE);
    expect(whenIn('Tea tomorrow 9:15', NOW, TODAY + 3 * DAY)?.start).toBe(
      TODAY + DAY + 9 * HOUR + 15 * MINUTE,
    );
  });
});

describe('a link to a place', () => {
  it('goes there and back', () => {
    expect(readGeo(geoLink('Café & Bar, Rue 5'))).toEqual({ query: 'Café & Bar, Rue 5' });
  });
  it('is a point, words, or nothing', () => {
    expect(readGeo('geo:48.86,2.35;u=20')).toEqual({ at: [2.35, 48.86] });
    expect(readGeo('geo:48.86,2.35?z=12&q=Louvre')).toEqual({ at: [2.35, 48.86], query: 'Louvre' });
    expect(readGeo('geo:0,0?q=')).toEqual({ at: [0, 0] });
    for (const bad of ['geo:99,0', 'geo:x', 'https://example.org']) expect(readGeo(bad)).toBeNull();
  });
});
