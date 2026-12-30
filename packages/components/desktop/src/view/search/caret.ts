/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { colorToken, type CaretStyleSpec } from '@kgx/ir';

/** The caret of the search of the shell: a bar of the colour of the text in the light of a prism. */
export const SEARCH_CARET: CaretStyleSpec = {
  variant: 'prismatic',
  color: colorToken('textPrimary'),
  glowRadius: 9,
  glowIntensity: 0.85,
};
