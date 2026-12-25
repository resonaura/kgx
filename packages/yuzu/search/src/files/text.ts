/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { plainText } from '@kgx/shell/match';

const TEXT =
  /\.(txt|md|markdown|csv|tsv|json|ya?ml|toml|ini|conf|log|html?|css|s[ac]ss|[cm]?[jt]sx?|py|rs|go|c|h|cpp|java|kt|swift|sh|ics|tex|srt)$/i;

/** Whether the name of a file says that it is a text. */
export const isText = (name: string): boolean => TEXT.test(name);

/** The words around the first of `words`, on one line. */
export function excerptAt(text: string, words: readonly string[]): string {
  const plain = plainText(text);
  const at = Math.min(...words.map((word) => plain.indexOf(word)).filter((place) => place >= 0));
  const from = Number.isFinite(at) ? Math.max(0, at - 40) : 0;
  return text
    .slice(from, from + 160)
    .replaceAll(/\s+/g, ' ')
    .trim();
}
