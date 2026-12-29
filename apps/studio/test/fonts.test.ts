/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { fontBatches, preferredLanguages, type FontManifest } from '../src/fonts.js';

const manifest = JSON.parse(
  readFileSync(new URL('../public/fonts/manifest.json', import.meta.url), 'utf8'),
) as FontManifest;
const every = (manifest.families ?? [])
  .flatMap((family) => family.faces ?? [])
  .flatMap((face) => face.file ?? [])
  .concat(manifest.emojiFont ?? []);
const han = (files: readonly string[] = []): string[] =>
  files.filter((file) => file.startsWith('cjk/'));

describe('the order of the fonts', () => {
  it.each([
    ['ja', 'jp'],
    ['ko-KR', 'kr'],
    ['zh-CN', 'sc'],
    ['zh-Hans', 'sc'],
    ['zh-TW', 'tc'],
    ['zh-Hant-HK', 'tc'],
  ])('brings the font of %s before the first frame', (language, font) => {
    const [first] = fontBatches(manifest, [language, 'en-US']);
    expect(han(first)).toEqual([`cjk/noto-sans-${font}-400.ttf`]);
  });

  it('leaves the large ones for later where the first language does without', () => {
    const [first, second, third] = fontBatches(manifest, ['uk', 'zh-TW', 'ko']);
    expect(first?.length).toBeGreaterThan(0);
    expect(han([...(first ?? []), ...(second ?? [])])).toEqual([]);
    expect(third?.slice(0, 2)).toEqual(['cjk/noto-sans-tc-400.ttf', 'cjk/noto-sans-kr-400.ttf']);
  });

  it.each([[['ja']], [['en-US']], [[]], [['not a language']]])(
    'brings every file once for %j',
    (languages) => {
      expect(fontBatches(manifest, languages).flat().toSorted()).toEqual(every.toSorted());
    },
  );
});

it('takes the languages of the system before those of the browser', () => {
  expect(preferredLanguages('{"a":{"preferredLanguages":["ja","en-US"],"region":"JP"}}')).toEqual([
    'ja',
    'en-US',
  ]);
  expect(preferredLanguages(null)).toEqual(navigator.languages);
});
