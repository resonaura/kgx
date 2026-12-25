/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { StorePort } from '../../core/ports.js';
import { openKept } from './kept.js';
import { CalculatorSession, type CalculatorHost } from './session.js';

export { CalculatorApp } from './app.js';
export { calculatorMenus } from './menus.js';
export type { CalculatorRates } from './model/units.js';
export { CalculatorSession, type CalculatorHost } from './session.js';

/** With the history and the wishes that were kept. */
export const openCalculator = (host: CalculatorHost, store: StorePort): CalculatorSession =>
  new CalculatorSession(host, openKept(store));
