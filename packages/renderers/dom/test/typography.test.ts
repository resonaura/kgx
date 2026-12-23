/* SPDX-License-Identifier: Apache-2.0. */

import type * as React from 'react';
import { describe, expect, it } from 'vitest';
import { Theme, type TypographyStyle } from '@kgx/ir';
import { applyTypographyCss } from '../src/dom-css.js';

function css(typography: TypographyStyle): React.CSSProperties {
  const target: React.CSSProperties = {};
  applyTypographyCss(typography, Theme.default.forAppearance('dark'), target);
  return target;
}

describe('text that has room for a number of lines', () => {
  it('ends one line with an ellipsis, as the native renderer does', () => {
    expect(css({ maxLines: 1 })).toEqual(css({ truncate: true }));
    expect(css({ maxLines: 1 })).toMatchObject({ whiteSpace: 'nowrap', textOverflow: 'ellipsis' });
  });

  it('clamps several lines and leaves wrapping alone', () => {
    const clamped = css({ maxLines: 3 });
    expect(clamped).toMatchObject({ WebkitLineClamp: 3, overflow: 'hidden' });
    expect(clamped.whiteSpace).toBeUndefined();
    expect(css({ size: 12 })).toEqual({ fontSize: '0.75rem' });
  });
});
