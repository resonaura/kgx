/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import available from 'cldr-core/availableLocales.json' with { type: 'json' };
import data from 'cldr-core/supplemental/languageData.json' with { type: 'json' };
import { FIRST, NAMES } from './names.js';
import { OWN } from './own.js';
import { isDraft, packOf, WHOLE } from './words.js';

const languageData: Readonly<
  Record<
    string,
    { readonly _scripts?: readonly string[]; readonly _territories?: readonly string[] }
  >
> = data.supplemental.languageData;
const TAG = /^[a-z]{2,3}(-[A-Z][a-z]{3})?(-([A-Z]{2}|\d{3}))?(-valencia)?$/;

/** The names of languages in one of them, or nothing for those that have none there. */
export interface LanguageNames {
  of(tag: string): string | undefined;
}

/** Dari is what the people of Afghanistan call it, not a Persian of another country. */
const OWN_LANGUAGE: ReadonlySet<string> = new Set(['fa-AF']);

/**
 * Many languages write their names small in a sentence. In a list each begins a line. A capital
 * further on, as in isiZulu, is there on purpose, and Georgian begins no word with one.
 */
function capital(name: string, locale: string): string {
  if (/^(?:\p{Ll}+\p{Lu}|\p{Script=Georgian})/u.test(name)) return name;
  const [first = ''] = name;
  return first.toLocaleUpperCase(locale) + name.slice(first.length);
}

/** A variant of a country goes by the language and the country: "English (Canada)". */
export function languageNames(locale: string): LanguageNames {
  const plainly = new Intl.DisplayNames(locale, { type: 'language', fallback: 'none' });
  const byCountry = new Intl.DisplayNames(locale, {
    type: 'language',
    fallback: 'none',
    languageDisplay: 'standard',
  });
  return {
    of: (tag) => {
      const names = new Intl.Locale(tag).region && !OWN_LANGUAGE.has(tag) ? byCountry : plainly;
      const name = names.of(tag);
      return name && capital(name, locale);
    },
  };
}

const english = languageNames('en');
/** "Canadian English" and the like, by which people may look for them too. */
const spoken = new Intl.DisplayNames('en', { type: 'language', fallback: 'none' });

/**
 * Every language and variant of a country that CLDR knows, and those of the first peoples of
 * America that it leaves out. A language without any name is not offered: a code tells nobody much.
 */
export const LANGUAGES: readonly string[] = [
  ...new Set([
    'en-US',
    ...available.availableLocales.full,
    ...Object.keys(languageData),
    ...Object.keys(NAMES),
  ]),
].filter((tag) => tag !== 'en' && TAG.test(tag) && (NAMES[tag] ?? english.of(tag)));
const known: ReadonlySet<string> = new Set(LANGUAGES);
export const isLanguage = (tag: unknown): tag is string =>
  typeof tag === 'string' && known.has(tag);

/**
 * The nearest language that is known: the variant of the country, that of another script, as in Taiwan,
 * or the language itself.
 */
export function languageFor(tag: string): string | undefined {
  let asked: Intl.Locale;
  try {
    asked = new Intl.Locale(tag).maximize();
  } catch {
    // It is not a tag of a language.
    return undefined;
  }
  const { language, script, region } = asked;
  const usual = new Intl.Locale(language).maximize().script === script;
  return [
    tag,
    ...(usual ? [] : [`${language}-${script}-${region}`]),
    `${language}-${region}`,
    ...(usual ? [] : [`${language}-${script}`]),
    language,
  ].find(isLanguage);
}

const RIGHT_TO_LEFT =
  /^[\p{Script=Arabic}\p{Script=Hebrew}\p{Script=Syriac}\p{Script=Thaana}\p{Script=Nko}]/u;
const own = new Map<string, string>();
/** What its speakers call it. */
export function ownName(tag: string): string {
  const found = own.get(tag);
  if (found) return found;
  const written = OWN[tag];
  const name =
    (written && capital(written, tag)) ??
    (Intl.DisplayNames.supportedLocalesOf(tag).length > 0
      ? languageNames(tag).of(tag)
      : undefined) ??
    NAMES[tag] ??
    english.of(tag) ??
    tag;
  // The last bracket has no direction of its own, and would go with the text around it.
  const whole = RIGHT_TO_LEFT.test(name) && name.endsWith(')') ? `${name}\u200f` : name;
  own.set(tag, whole);
  return whole;
}

/** What it is called in the language of the person. */
export function nameIn(names: LanguageNames, tag: string): string {
  return names.of(tag) ?? NAMES[tag] ?? english.of(tag) ?? tag;
}

/** How much of the system speaks it: all of it, a part, a few words, or only dates and numbers. */
export type Coverage = 'full' | 'partial' | 'draft' | 'formats' | 'none';
export function coverageOf(tag: string): Coverage {
  const { language } = new Intl.Locale(tag);
  if (language === 'en' || language === 'ru') return 'full';
  const pack = packOf(tag);
  if (pack !== null && WHOLE.has(pack)) return 'full';
  if (pack !== null) return isDraft(pack) ? 'draft' : 'partial';
  return Intl.DateTimeFormat.supportedLocalesOf(tag).length > 0 ? 'formats' : 'none';
}

/** Whether people of the region speak it. */
export function spokenIn(region: string, tag: string): boolean {
  if (FIRST[region]?.includes(tag)) return true;
  const locale = new Intl.Locale(tag);
  if (locale.region) return locale.region === region;
  return [languageData[tag], languageData[`${tag}-alt-secondary`]].some((entry) =>
    entry?._territories?.includes(region),
  );
}

const plain = (text: string): string =>
  text
    .normalize('NFD')
    .replace(/[\u0300-\u036fʼʻ’']/g, '')
    .toLocaleLowerCase();
const terms = new Map<string, string>();
const termsOf = (tag: string): string => {
  const found = terms.get(tag);
  if (found !== undefined) return found;
  const made = plain([ownName(tag), english.of(tag), spoken.of(tag), NAMES[tag], tag].join(' '));
  terms.set(tag, made);
  return made;
};
/** The languages that answer to a query, those of the region before the others. */
export function searchLanguages(
  query: string,
  region: string,
  names: LanguageNames,
): readonly string[] {
  const parts = plain(query).trim().split(/\s+/);
  const near = new Map(LANGUAGES.map((tag) => [tag, spokenIn(region, tag) ? 0 : 1]));
  const called = new Map(LANGUAGES.map((tag) => [tag, plain(nameIn(names, tag))]));
  const at = (tag: string) => near.get(tag) ?? 1;
  const name = (tag: string) => called.get(tag) ?? tag;
  return LANGUAGES.filter((tag) => {
    if (query.trim() === '') return true;
    const text = `${name(tag)} ${termsOf(tag)}`;
    return parts.every((part) => text.includes(part));
  }).sort((a, b) => at(a) - at(b) || (name(a) < name(b) ? -1 : name(a) > name(b) ? 1 : 0));
}
