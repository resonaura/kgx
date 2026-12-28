/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { describe, expect, it } from 'vitest';
import { cities } from '../../src/locale/cities.js';
import { clock } from '../../src/locale/clock.js';
import { controls } from '../../src/locale/controls.js';
import { isMessage, translate } from '../../src/locale/messages.js';
import { privacy } from '../../src/locale/privacy.js';
import { shortcuts } from '../../src/locale/shortcuts.js';
import { weather } from '../../src/locale/weather.js';
import { widgets } from '../../src/locale/widgets.js';
import { describeWmo, WMO_CODES } from '../../src/programs/weather/codes.js';

const places = (text: string): readonly string[] => (text.match(/\{\w+\}/g) ?? []).toSorted();

describe.each(Object.entries({ cities, clock, controls, privacy, shortcuts, weather, widgets }))(
  'the words of %s',
  (_, words) => {
    it('are there in both languages, with the same places to fill', () => {
      for (const [key, [english, russian]] of Object.entries(words)) {
        expect(russian.trim(), key).not.toBe('');
        expect(places(russian), key).toEqual(places(english));
      }
    });
  },
);

it('fills in what a sentence is about', () => {
  expect(translate('ru', 'H:{high}  L:{low}', { high: '7°', low: '3°' })).toBe(
    'Макс.: 7°  мин.: 3°',
  );
  expect(translate('en-US', 'UV Low')).toBe('Low');
});

it('has a name for every kind of weather', () => {
  for (const code of WMO_CODES) {
    const { label, short } = describeWmo(code);
    expect(
      [label, short].filter((name) => !isMessage(name)),
      String(code),
    ).toEqual([]);
  }
});
