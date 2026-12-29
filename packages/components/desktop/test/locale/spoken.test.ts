/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { loadWords, WHOLE, wordsOf } from '../../src/locale/languages/words.js';
import { isMessage } from '../../src/locale/messages.js';

/** The shared parts that the system shows, which speak its language. */
const PARTS = [
  'shell/src',
  'ui/src/primitives/navigation/files',
  'ui/src/primitives/pro/data/agenda',
  'ui/src/primitives/pro/editor',
];
const ROOT = join(import.meta.dirname, '../../..');
/** Called the same everywhere. */
const NAMES = new Set(['Dock']);
/** A text in quotes that is given to `t` or `say`. */
const SAID = /\b(?:t|say)\(\s*(?:'((?:[^'\\]|\\.)*)'|"([^"]*)")/g;

const files = (path: string): string[] =>
  statSync(path).isDirectory()
    ? readdirSync(path).flatMap((name) => files(join(path, name)))
    : /\.tsx?$/.test(path)
      ? [path]
      : [];
const said = (part: string): string[] =>
  files(join(ROOT, part)).flatMap((path) =>
    [...readFileSync(path, 'utf8').matchAll(SAID)].map(([, one, other]) =>
      (one ?? other ?? '').replaceAll(/\\(.)/g, '$1'),
    ),
  );

describe('the texts of the shared parts', () => {
  it.each(PARTS)('of %s are all in the dictionary', (part) => {
    const texts = said(part);
    expect(texts.length).toBeGreaterThan(5);
    expect([...new Set(texts)].filter((text) => !isMessage(text))).toEqual([]);
  });

  it('are translated in every whole language', async () => {
    const tags = [...WHOLE].filter((tag) => tag !== 'en' && tag !== 'ru');
    await loadWords(tags);
    const texts = [...new Set(PARTS.flatMap(said))].filter((text) => !NAMES.has(text));
    for (const tag of tags)
      expect(
        texts.filter((text) => wordsOf(tag)?.[text] === undefined),
        tag,
      ).toEqual([]);
  });
});
