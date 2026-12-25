/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { WINDOW_HEADER_HEIGHT } from '@kgx/ui';
import type { CalculatorKept } from '../kept.js';
import { GAP, KEY } from './key.js';

type Rows = readonly (readonly string[])[];
const rows = (...lines: readonly string[]): Rows => lines.map((line) => line.split(' '));

export const PAD = rows('⌫ AC % ÷', '7 8 9 ×', '4 5 6 −', '1 2 3 +', '± 0 . =');
export const FUNCTION_KEYS = rows(
  '( ) mc m+ m− mr',
  '2nd ² ³ ^ eˣ 10ˣ',
  '⁻¹ √ ∛ ʸ√ ln log₁₀',
  '! sin cos tan e EE',
  'Rand sinh cosh tanh π Rad',
);
export const CODE_KEYS = rows(
  '⌫ ( )',
  'AND OR XOR',
  'NOR << >>',
  'NOT X<<Y X>>Y',
  'NEG RoL RoR',
  'mod flip₈ flip₁₆',
);
export const CODE_PAD = rows('D E F AC', 'A B C ÷', '7 8 9 ×', '4 5 6 −', '1 2 3 +', 'FF 0 00 =');

/** What a key is while the other functions are on. */
export const SECOND: Readonly<Record<string, string>> = {
  eˣ: 'ʸˣ',
  '10ˣ': '2ˣ',
  ln: 'logᵧ',
  'log₁₀': 'log₂',
  sin: 'sin⁻¹',
  cos: 'cos⁻¹',
  tan: 'tan⁻¹',
  sinh: 'sinh⁻¹',
  cosh: 'cosh⁻¹',
  tanh: 'tanh⁻¹',
};
/** How a key is written where that is not its name. */
export const LABELS: Readonly<Record<string, string>> = {
  '2nd': '2^{nd}',
  '²': 'x^{2}',
  '³': 'x^{3}',
  '^': 'x^{y}',
  eˣ: 'e^{x}',
  '10ˣ': '10^{x}',
  '2ˣ': '2^{x}',
  ʸˣ: 'y^{x}',
  '⁻¹': '1/x',
  '!': 'x!',
  '√': '^{2}√x',
  '∛': '^{3}√x',
  'ʸ√': '^{y}√x',
  'log₁₀': 'log_{10}',
  'log₂': 'log_{2}',
  logᵧ: 'log_{y}',
  'sin⁻¹': 'sin^{−1}',
  'cos⁻¹': 'cos^{−1}',
  'tan⁻¹': 'tan^{−1}',
  'sinh⁻¹': 'sinh^{−1}',
  'cosh⁻¹': 'cosh^{−1}',
  'tanh⁻¹': 'tanh^{−1}',
  'flip₈': 'flip_{8}',
  'flip₁₆': 'flip_{16}',
  swap: 'x ↔ y',
  down: 'R↓',
  up: 'R↑',
  drop: 'drop',
};
export const NAMES: Readonly<Record<string, string>> = {
  '⌫': 'Delete',
  AC: 'All Clear',
  C: 'Clear',
  '±': 'Change Sign',
  '%': 'Percent',
  '÷': 'Divide',
  '×': 'Multiply',
  '−': 'Subtract',
  '+': 'Add',
  '=': 'Equals',
  '.': 'Point',
  '²': 'Square',
  '³': 'Cube',
  '^': 'Power',
  '⁻¹': 'Reciprocal',
  '√': 'Square Root',
  '∛': 'Cube Root',
  'ʸ√': 'Root',
  '!': 'Factorial',
  '(': 'Open Bracket',
  ')': 'Close Bracket',
  mc: 'Clear Memory',
  'm+': 'Add to Memory',
  'm−': 'Subtract from Memory',
  mr: 'Recall Memory',
  '2nd': 'Second Functions',
  EE: 'Exponent',
  Rand: 'Random Number',
  swap: 'Swap',
  down: 'Roll Down',
  up: 'Roll Up',
  drop: 'Drop',
  NOT: 'Not',
  NEG: 'Change Sign',
  'flip₈': 'Swap Bytes',
  'flip₁₆': 'Swap Words',
};

export const EDGE = 10;
export const HISTORY = 220;
const NUMBER = 82;
export const CONVERTER = 132;
/** Four numbers one above the other, with the keys that turn them beside. */
export const STACK = 146;
export const TOOLS = 36;
export const BITS = 86;
const WIDER = 60;
export const FORMULAS = { width: 780, height: 500 };

const wide = (columns: number, key: number): number =>
  columns * key + (columns - 1) * GAP + 2 * EDGE;
const high = (rowsOfKeys: number): number =>
  WINDOW_HEADER_HEIGHT + rowsOfKeys * (KEY + GAP) - GAP + EDGE;

/** How large the window is for all that is in it. */
export function sizeOf({ mode, stacked, converting, history, bits }: CalculatorKept): {
  readonly width: number;
  readonly height: number;
} {
  if (mode === 'formulas') return FORMULAS;
  const programmer = mode === 'programmer';
  const number = stacked ? STACK : converting && !programmer ? CONVERTER : NUMBER;
  if (programmer) {
    return { width: 488, height: high(6) + number + TOOLS + (bits ? BITS : 0) };
  }
  return {
    width: (mode === 'basic' ? wide(4, KEY) : wide(10, WIDER)) + (history ? HISTORY : 0),
    height: high(5) + number + (stacked && converting ? CONVERTER - NUMBER : 0),
  };
}
