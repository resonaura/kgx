/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

/** The languages that the voice speaks. */
export const TONGUES = [
  'ar',
  'bg',
  'cs',
  'da',
  'de',
  'el',
  'en',
  'es',
  'et',
  'fi',
  'fr',
  'hi',
  'hr',
  'hu',
  'id',
  'it',
  'ja',
  'ko',
  'lt',
  'lv',
  'nl',
  'pl',
  'pt',
  'ro',
  'ru',
  'sk',
  'sl',
  'sv',
  'tr',
  'uk',
  'vi',
] as const;
export type Tongue = (typeof TONGUES)[number];
export const tongueOf = (language: string): Tongue | undefined => {
  const [tongue = ''] = language.toLowerCase().split(/[-_]/);
  return TONGUES.find((one) => one === tongue);
};

const SIGNS: Readonly<Record<string, string>> = {
  '–': '-',
  '—': '-',
  '‑': '-',
  '“': '"',
  '”': '"',
  '‘': "'",
  '’': "'",
  '´': "'",
  '`': "'",
};
const ENDS = /[.!?;:,'")\]}…。」』】»]$/u;

/** The text as the voice knows it: letters apart from their marks, plain signs, and an end. */
export function plainText(text: string): string {
  const plain = text
    .normalize('NFKD')
    .replace(
      /\p{Extended_Pictographic}|\p{Regional_Indicator}|\p{Emoji_Modifier}|\u200D|\uFE0F/gu,
      '',
    )
    .replace(/[–—‑“”‘’´`]/gu, (sign) => SIGNS[sign] ?? sign)
    .replace(/[_[\]|/#→←\\©♥♡☆<>]/gu, ' ')
    .replace(/\s+(?=[,.!?;:'])/gu, '')
    .replace(/\s+/gu, ' ')
    .trim();
  if (plain === '') return '';
  return ENDS.test(plain) ? plain : `${plain}.`;
}

/** The numbers of the signs, within the marks of the language. A sign that is unknown is left out. */
export function signsOf(text: string, tongue: Tongue, index: readonly number[]): readonly number[] {
  return [...`<${tongue}>${text}</${tongue}>`].flatMap((sign) => {
    const id = index[sign.codePointAt(0) ?? -1];
    return id === undefined || id < 0 ? [] : [id];
  });
}

const splitLong = (sentence: string, most: number): readonly string[] => {
  const parts: string[] = [];
  let rest = sentence;
  while (rest.length > most) {
    // Best at a comma, else between two words, and within one only when there is nothing else.
    const head = rest.slice(0, most);
    const at = Math.max(...[', ', '; ', ': ', '、'].map((sign) => head.lastIndexOf(sign)));
    const cut = at > most / 3 ? at + 1 : head.lastIndexOf(' ') > 0 ? head.lastIndexOf(' ') : most;
    parts.push(rest.slice(0, cut).trim());
    rest = rest.slice(cut).trim();
  }
  if (rest !== '') parts.push(rest);
  return parts;
};

/**
 * What is spoken in one breath. The first piece is short, so that the voice begins soon; the later
 * ones are made while it speaks.
 */
export function breathsOf(text: string, tongue: Tongue): readonly string[] {
  const most = tongue === 'ja' || tongue === 'ko' ? 110 : 260;
  const sentences = text
    .split(/\n\s*\n+/u)
    .flatMap((part) => [
      ...new Intl.Segmenter(tongue, { granularity: 'sentence' }).segment(
        part.replace(/\s+/gu, ' '),
      ),
    ])
    .flatMap(({ segment }) => splitLong(segment.trim(), most));
  const breaths: string[] = [];
  for (const sentence of sentences) {
    const last = breaths.at(-1);
    if (last !== undefined && breaths.length > 1 && last.length + sentence.length < most)
      breaths[breaths.length - 1] = `${last} ${sentence}`;
    else breaths.push(sentence);
  }
  return breaths.map(plainText).filter((breath) => /[\p{L}\p{N}]/u.test(breath));
}
