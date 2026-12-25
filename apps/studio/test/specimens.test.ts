/* SPDX-License-Identifier: Apache-2.0. */
// @vitest-environment happy-dom
import * as React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { KgxUiProvider } from '@kgx/ui';
import { mizu } from '@kgx/theme-mizu';
import { studioCategories } from '../src/gallery/index.js';

function stripTags(html: string): string {
  return html.replace(/<[^>]+>/g, '').trim();
}

describe('Studio specimen render audit', () => {
  it('renders every Studio specimen with visible content (no blank shells)', () => {
    const cats = studioCategories('filled');
    const blank: string[] = [];
    let total = 0;

    for (const cat of cats) {
      for (const spec of cat.specimens) {
        total++;
        const html = renderToStaticMarkup(
          React.createElement(KgxUiProvider, { design: mizu, mode: 'dark' }, spec.render()),
        );
        const text = stripTags(html);
        const visibleTagCount = (html.match(/<[a-z]+/gi) ?? []).length;
        const hasVisibleControl =
          /<(svg|canvas|img|textarea|button|select|hr)\b/i.test(html) ||
          /<input\b[^>]*type="range"/i.test(html) ||
          /<input\b(?![^>]*opacity:\s*0(?:[;"]|$))/i.test(html);
        const isVisualPrimitive =
          /data-kgx-kind="(shape-|linear-gradient|radial-gradient|angular-gradient|mesh-gradient|skeleton|divider|separator|color-swatch|spinner|progress|slider-track|color-area|color-wheel|color-slider|color-field|color-swatch-picker|switch|checkbox|waveform)/i.test(
            html,
          ) || /role="slider"/i.test(html);
        const isBareEmptyShell = text.length === 0 && !hasVisibleControl && !isVisualPrimitive;
        const isEmptyDivWrapper = /^<div\b[^>]*><\/div>$/i.test(html.trim());
        if (isBareEmptyShell || isEmptyDivWrapper) {
          blank.push(
            `${cat.id}/${spec.name} (tags=${visibleTagCount}, html=${html.slice(0, 220)})`,
          );
        }
      }
    }

    expect(total).toBeGreaterThan(200);
    expect(blank, `Blank specimens found:\n${blank.join('\n')}`).toEqual([]);
  });
});
