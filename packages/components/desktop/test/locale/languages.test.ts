/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { readdirSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  coverageOf,
  LANGUAGES,
  nameIn,
  ownName,
  searchLanguages,
  spokenIn,
} from '../../src/locale/languages/list.js';
import { loadWords, PACK_TAGS, packOf, wordsOf } from '../../src/locale/languages/words.js';
import { ENGLISH, say } from '../../src/locale/messages.js';
import { readTimeLocale } from '../../src/locale/state.js';
import { systemLocale } from '../../src/locale/system.js';

const english = new Intl.DisplayNames('en', { type: 'language', fallback: 'none' });

describe('the languages', () => {
  it('are over a thousand, each with a name', () => {
    expect(LANGUAGES.length).toBeGreaterThan(1000);
    expect(new Set(LANGUAGES).size).toBe(LANGUAGES.length);
    for (const tag of LANGUAGES) expect(ownName(tag), tag).not.toBe(tag);
  });

  it('have the variants of the countries', () => {
    for (const tag of ['es-MX', 'es-AR', 'fr-CA', 'pt-PT', 'de-AT', 'en-AU', 'ar-EG', 'zh-Hant'])
      expect(LANGUAGES).toContain(tag);
  });

  it('have those of the first peoples under the names they gave them', () => {
    expect(ownName('nv')).toBe('Diné bizaad');
    expect(ownName('chr')).toBe('ᏣᎳᎩ');
    expect(ownName('iu')).toBe('ᐃᓄᒃᑎᑐᑦ');
    for (const tag of 'nv chr iu cr crk oj moh lkt dak osa mus cho hop see one esu ik haw nah yua qu gn ay arn'.split(
      ' ',
    ))
      expect(LANGUAGES).toContain(tag);
    expect(spokenIn('US', 'nv')).toBe(true);
  });

  it('are found by any of their names, without the marks over the letters', () => {
    const find = (query: string) => searchLanguages(query, 'US', english)[0];
    expect(find('dine bizaad')).toBe('nv');
    expect(find('navajo')).toBe('nv');
    expect(find('ᏣᎳᎩ')).toBe('chr');
    expect(searchLanguages('espanol', 'MX', english)[0]).toBe('es-MX');
    expect(nameIn(english, 'yua')).toBe('Yucatec Maya');
  });

  it('say how much of the system speaks them', () => {
    expect(['ru', 'en-AU', 'es-MX', 'nv', 'sw'].map(coverageOf)).toEqual([
      'full',
      'full',
      'partial',
      'draft',
      'formats',
    ]);
  });

  it('are kept, and formats go by the first one the engine knows', () => {
    const chosen = readTimeLocale({ region: 'US', preferredLanguages: ['nv', 'es-MX', 'xx-YY'] });
    expect(chosen.preferredLanguages).toEqual(['nv', 'es-MX']);
    expect(systemLocale(chosen)).toBe('es-US');
    expect(systemLocale(readTimeLocale({ region: 'TW', preferredLanguages: ['zh-Hant'] }))).toBe(
      'zh-Hant-TW',
    );
  });
});

describe('the packs of words', () => {
  it('fit the country', () => {
    expect(['es-MX', 'pt-BR', 'pt-PT', 'zh-TW', 'zh-Hans', 'zh-Hant-HK', 'sw'].map(packOf)).toEqual(
      ['es', 'pt', 'pt-PT', 'zh-Hant', 'zh', 'zh-Hant', null],
    );
  });

  it('all come, and translate only messages that there are', async () => {
    const files = readdirSync(new URL('../../src/locale/packs', import.meta.url));
    expect(PACK_TAGS).toHaveLength(files.length);
    await loadWords(PACK_TAGS);
    for (const tag of PACK_TAGS)
      for (const [word, text] of Object.entries(wordsOf(tag) ?? { [`no ${tag}`]: '' })) {
        expect(ENGLISH.has(word), `${tag}: ${word}`).toBe(true);
        expect(text.trim(), `${tag}: ${word}`).not.toBe('');
      }
  });

  it('give way to the next language of the person where they have no word', async () => {
    await loadWords(['nv', 'es-MX']);
    expect(say(['nv', 'es-MX', 'en-US'], 'Today')).toBe('Díí jį́');
    expect(say(['nv', 'es-MX', 'en-US'], 'Open')).toBe('Abrir');
    expect(say(['nv', 'es-MX', 'en-GB'], 'colorFilters')).toBe('Colour Filters');
    expect(say(['nv', 'ru'], 'Open')).toBe('Открыть');
    expect(say(['nv'], 'colorFilters')).toBe('Color Filters');
  });
});
