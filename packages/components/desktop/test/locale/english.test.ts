/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { describe, expect, it } from 'vitest';
import { englishOf, spelled } from '../../src/locale/languages/english.js';
import { languageOf, translate } from '../../src/locale/messages.js';
import { readTimeLocale, TIME_LOCALE } from '../../src/locale/state.js';
import { systemLocale } from '../../src/locale/system.js';

describe('the Englishes', () => {
  it('spell the same message in their own way', () => {
    expect(translate('en-US', 'colorFilters')).toBe('Color Filters');
    expect(translate('en-GB', 'colorFilters')).toBe('Colour Filters');
    expect(translate('en-CA', 'colorFilters')).toBe('Colour Filters');
    expect(translate('en-GB', 'Empty Trash…')).toBe('Empty Bin…');
    expect(translate('en-CA', 'Empty Trash…')).toBe('Empty Trash…');
    expect(translate('en-GB', 'Minimize')).toBe('Minimise');
    expect(translate('en-CA', 'Minimize')).toBe('Minimize');
    expect(translate('en-CA', 'Control Center')).toBe('Control Centre');
  });

  it('keep capitals, names and the values of a message', () => {
    expect(spelled('COLOR Center {color} Colorado', 'en-GB')).toBe(
      'COLOUR Centre {color} Colorado',
    );
  });

  it('know a metre from what measures', () => {
    expect(spelled('Digital Color Meter: 3 meters', 'en-CA')).toBe(
      'Digital Colour Meter: 3 metres',
    );
  });

  it('follow the country, and the choice of the person before it', () => {
    expect(['US', 'CA', 'GB', 'AU', 'IN', 'DE'].map(englishOf)).toEqual([
      'en-US',
      'en-CA',
      'en-GB',
      'en-GB',
      'en-GB',
      'en-US',
    ]);
    const old = readTimeLocale({ region: 'CA', preferredLanguages: ['en', 'ru'] });
    expect(old.preferredLanguages).toEqual(['en-CA', 'ru']);
    const chosen = readTimeLocale({ region: 'CA', preferredLanguages: ['en-GB'] });
    expect(languageOf(chosen.preferredLanguages)).toBe('en-GB');
    // Dates and numbers stay those of the country.
    expect(systemLocale(chosen)).toBe('en-CA');
    expect(languageOf(['uk', 'ru', 'en-US'])).toBe('ru');
    expect(languageOf(TIME_LOCALE.preferredLanguages)).toMatch(/^(en-..|ru)$/);
  });
});
