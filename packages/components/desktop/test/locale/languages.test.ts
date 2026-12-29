/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { readdirSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';
import {
  coverageOf,
  languageNames,
  languageFor,
  LANGUAGES,
  nameIn,
  ownName,
  searchLanguages,
  spokenIn,
} from '../../src/locale/languages/list.js';
import { loadWords, PACK_TAGS, packOf, WHOLE, wordsOf } from '../../src/locale/languages/words.js';
import { ENGLISH, isMessage, say } from '../../src/locale/messages.js';
import { readTimeLocale } from '../../src/locale/state.js';
import { systemLocale } from '../../src/locale/system.js';

const english = languageNames('en');

describe('the languages', () => {
  it('are over a thousand, each with a name', () => {
    expect(LANGUAGES.length).toBeGreaterThan(1000);
    expect(new Set(LANGUAGES).size).toBe(LANGUAGES.length);
    for (const tag of LANGUAGES) expect(ownName(tag), tag).not.toBe(tag);
  });

  it('are found for a device by its country and script', () => {
    const found = (tag: string) => languageFor(new Intl.Locale(tag).maximize().toString());
    expect(['zh-TW', 'zh-HK', 'zh-CN'].map(found)).toEqual(['zh-Hant', 'zh-Hant-HK', 'zh']);
    expect(['pt-BR', 'pt-PT', 'es-MX', 'uk-UA', 'sr-RS'].map(found)).toEqual([
      'pt',
      'pt-PT',
      'es-MX',
      'uk',
      'sr',
    ]);
    expect(languageFor('not a language')).toBeUndefined();
    const { preferredLanguages } = readTimeLocale({
      preferredLanguages: ['pt-BR', 'zh-TW', 'xx-YY', 7],
    });
    expect(preferredLanguages).toEqual(['pt', 'zh-Hant']);
  });

  it('have the variants of the countries', () => {
    for (const tag of ['es-MX', 'es-AR', 'fr-CA', 'pt-PT', 'de-AT', 'en-AU', 'ar-EG', 'zh-Hant'])
      expect(LANGUAGES).toContain(tag);
  });

  it('of a country are called by the language and the country', () => {
    expect(['en-CA', 'en-GB', 'fr-CA', 'es-MX'].map(ownName)).toEqual([
      'English (Canada)',
      'English (United Kingdom)',
      'Français (Canada)',
      'Español (México)',
    ]);
    expect(nameIn(languageNames('ru'), 'en-CA')).toBe('Английский (Канада)');
    expect(['uk', 'zu', 'ka'].map(ownName)).toEqual(['Українська', 'isiZulu', 'ქართული']);
    expect(ownName('zh-Hans')).toBe('简体中文');
    expect(ownName('fa-AF')).toBe('دری');
    expect(ownName('ar-YE')).toBe('العربية (اليمن)\u200f');
    expect(searchLanguages('canadian english', 'US', english)).toEqual(['en-CA']);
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
    expect(['ru', 'uk', 'en-AU', 'es-MX', 'nv', 'sw'].map(coverageOf)).toEqual([
      'full',
      'full',
      'full',
      'full',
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
        expect(ENGLISH.has(word) || isMessage(word), `${tag}: ${word}`).toBe(true);
        expect(text.trim(), `${tag}: ${word}`).not.toBe('');
      }
  });

  it('are waited for by everybody who asks', async () => {
    vi.resetModules();
    const fresh = await import('../../src/locale/languages/words.js');
    const first = fresh.loadWords(['gn']);
    await fresh.loadWords(['gn']);
    expect(fresh.wordsOf('gn')).toBeDefined();
    await first;
  });

  it('give way to the next language of the person where they have no word', async () => {
    await loadWords(['nv', 'es-MX']);
    expect(say(['nv', 'es-MX', 'en-US'], 'Today')).toBe('Díí jį́');
    expect(say(['nv', 'es-MX', 'en-US'], 'Open')).toBe('Abrir');
    expect(say(['nv', 'es-MX', 'en-GB'], 'colorFilters')).toBe('Filtros de color');
    expect(say(['nv', 'en-GB'], 'colorFilters')).toBe('Colour Filters');
    expect(say(['nv', 'ru'], 'Open')).toBe('Открыть');
    expect(say(['nv'], 'colorFilters')).toBe('Color Filters');
  });

  it('tell apart one English word with several meanings', async () => {
    await loadWords(['uk']);
    const uk = (key: Parameters<typeof say>[1]) => say(['uk'], key);
    expect([uk('Clear'), uk('skyClear'), uk('glassClear')]).toEqual([
      'Очистити',
      'Ясно',
      'Прозорий',
    ]);
    expect([uk('initial Tuesday'), uk('initial Thursday')]).toEqual(['Вт', 'Чт']);
  });

  it('keep every name that is filled in, and leave out no word that another whole one has', async () => {
    await loadWords(PACK_TAGS);
    const names = (text: string) => (text.match(/\{\w+\}/g) ?? []).toSorted().join();
    for (const tag of PACK_TAGS)
      for (const [word, text] of Object.entries(wordsOf(tag) ?? {}))
        expect(names(text), `${tag}: ${word}`).toBe(
          names(isMessage(word) ? say(['en-US'], word) : word),
        );
    // A new feature falls back until its words are translated, but then in every one of them.
    const translated = (tag: string) =>
      Object.keys(wordsOf(tag) ?? {}).filter((word) => ENGLISH.has(word));
    const all = new Set([...WHOLE].flatMap(translated));
    expect(all.size).toBeGreaterThan(1900);
    for (const tag of WHOLE) {
      const words = new Set(translated(tag));
      expect(
        [...all].filter((word) => !words.has(word)),
        tag,
      ).toEqual([]);
    }
  });

  it('have no key that two sections explain differently', async () => {
    const seen = new Map<string, string>();
    for (const folder of ['../../src/locale/', '../../src/locale/connections/'])
      for (const file of readdirSync(new URL(folder, import.meta.url))) {
        if (!file.endsWith('.ts') || ['messages.ts', 'i18n.ts'].includes(file)) continue;
        const sections: unknown = await import(new URL(folder + file, import.meta.url).href);
        for (const section of Object.values(sections ?? {}))
          for (const [key, texts] of Object.entries(section ?? {})) {
            if (!isMessage(key) || !Array.isArray(texts)) continue;
            expect(texts.join(), `${file}: ${key}`).toBe(seen.get(key) ?? texts.join());
            seen.set(key, texts.join());
          }
      }
  });
});
