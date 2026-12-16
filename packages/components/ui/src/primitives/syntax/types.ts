/*
 * KazumiGX.
 * Licensed under the Apache License, Version 2.0; see LICENSE.
 * SPDX-License-Identifier: Apache-2.0.
 */

import type { ColorValue } from '@kgx/ir';

/** Semantic syntax token role mapped cleanly onto KGX global palette colors. */
export type SyntaxTokenRole =
  | 'plain'
  | 'comment'
  | 'keyword'
  | 'operator'
  | 'string'
  | 'number'
  | 'type'
  | 'function'
  | 'property'
  | 'variable'
  | 'constant'
  | 'macro'
  | 'tag'
  | 'regexp'
  | 'punctuation'
  | 'added'
  | 'removed';

export interface SyntaxToken {
  readonly role: SyntaxTokenRole;
  readonly text: string;
}

export interface SyntaxTokenAppearance {
  readonly color: ColorValue;
  readonly weight?: 400 | 500 | 600 | 700;
}

/** Token theme mapping semantic syntax roles to global theme tokens or custom colors. */
export type SyntaxTheme = Readonly<Record<SyntaxTokenRole, SyntaxTokenAppearance>>;

export interface HighlightResult {
  readonly language: string | undefined;
  readonly lines: readonly (readonly SyntaxToken[])[];
}
