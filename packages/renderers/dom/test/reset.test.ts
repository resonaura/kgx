// @vitest-environment happy-dom
/*
 * KazumiGX
 * Licensed under the Apache License, Version 2.0; see LICENSE.
 * SPDX-License-Identifier: Apache-2.0.
 */

import { describe, expect, it } from 'vitest';
import {
  DOM_RESET_STYLESHEET,
  ensureDomResetStyle,
  KGX_DOM_NORMALIZE_CSS,
  KGX_DOM_RESET_CSS,
  KGX_DOM_PLACEHOLDER_CSS,
  KGX_DOM_PULSE_CSS,
} from '../src/index.js';

describe('DOM reset stylesheet', () => {
  it('keeps the Haus reset first and unchanged, then adds the KGX placeholder and pulse rules', () => {
    expect(DOM_RESET_STYLESHEET).toBe(
      `${KGX_DOM_RESET_CSS}\n${KGX_DOM_PLACEHOLDER_CSS}\n${KGX_DOM_PULSE_CSS}`,
    );
    expect(KGX_DOM_PULSE_CSS).toContain('@keyframes kgx-shadow-pulse');
    expect(KGX_DOM_PLACEHOLDER_CSS).toContain('[data-kgx-placeholder])::placeholder');
    expect(KGX_DOM_PLACEHOLDER_CSS).toContain('var(--kgx-placeholder)');
  });

  it('provides zero-specificity cross-renderer UA normalization and injects styles idempotently', () => {
    expect(KGX_DOM_NORMALIZE_CSS).toContain('display: flex');
    expect(KGX_DOM_NORMALIZE_CSS).toContain('flex-direction: column');
    expect(KGX_DOM_NORMALIZE_CSS).toContain('outline: none');
    expect(KGX_DOM_NORMALIZE_CSS).toContain(':focus-visible');
    expect(KGX_DOM_NORMALIZE_CSS).toContain('-webkit-tap-highlight-color: transparent');
    expect(KGX_DOM_NORMALIZE_CSS).toContain('appearance: none');
    expect(KGX_DOM_NORMALIZE_CSS).toContain('-moz-focus-inner');
    expect(KGX_DOM_NORMALIZE_CSS).toContain('font-synthesis: style;');
    expect(KGX_DOM_NORMALIZE_CSS).toContain(':where(th, td, caption)');
    expect(KGX_DOM_NORMALIZE_CSS).toContain(':where(dialog)');
    expect(KGX_DOM_NORMALIZE_CSS).toContain(':where(code, kbd, samp, pre)');
    expect(KGX_DOM_NORMALIZE_CSS).toContain("[hidden]:not([hidden='until-found'])");
    expect(KGX_DOM_NORMALIZE_CSS).toContain('caret-color: var(--kgx-caret-color, currentColor)');
    expect(KGX_DOM_NORMALIZE_CSS).toContain('::selection');
    expect(KGX_DOM_NORMALIZE_CSS).toContain('var(--kgx-selection-color');

    ensureDomResetStyle(document);
    ensureDomResetStyle(document);
    expect(document.head.querySelectorAll('style[data-kgx-ui-reset]').length).toBe(1);
    expect(document.head.querySelectorAll('style[data-kgx-dom-normalize]').length).toBe(1);
    expect(document.head.querySelectorAll('style[data-kgx-scrollbar-css]').length).toBe(1);

    const normalizeTag = document.head.querySelector('style[data-kgx-dom-normalize]');
    if (normalizeTag) {
      normalizeTag.textContent = '/* stale */';
      ensureDomResetStyle(document);
      expect(normalizeTag.textContent).toBe(KGX_DOM_NORMALIZE_CSS);
    }
  });
});
