/*
 * KazumiGX
 * Licensed under the Apache License, Version 2.0; see LICENSE.
 * SPDX-License-Identifier: Apache-2.0.
 */

import { describe, expect, it } from 'vitest';
import {
  DOM_RESET_STYLESHEET,
  HAUS_DOM_RESET_CSS,
  KGX_DOM_PLACEHOLDER_CSS,
  KGX_DOM_PULSE_CSS,
} from '../src/index.js';

describe('DOM reset stylesheet', () => {
  it('keeps the Haus reset first and unchanged, then adds the KGX placeholder and pulse rules', () => {
    expect(DOM_RESET_STYLESHEET).toBe(
      `${HAUS_DOM_RESET_CSS}\n${KGX_DOM_PLACEHOLDER_CSS}\n${KGX_DOM_PULSE_CSS}`,
    );
    expect(KGX_DOM_PULSE_CSS).toContain('@keyframes kgx-shadow-pulse');
    expect(KGX_DOM_PLACEHOLDER_CSS).toContain('[data-kgx-placeholder])::placeholder');
    expect(KGX_DOM_PLACEHOLDER_CSS).toContain('var(--kgx-placeholder)');
  });
});
