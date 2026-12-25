/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { plainText } from '@kgx/shell/match';

/** The words of a query without accents and small letters, for a search in texts. */
export const wordsIn = (query: string): readonly string[] =>
  plainText(query)
    .split(/[^\p{L}\p{N}]+/u)
    .filter((word) => word.length > 1);
