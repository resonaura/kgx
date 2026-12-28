/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { describe, expect, it, vi } from 'vitest';
import { PointerPresses } from '../src/pointer-presses.js';

const surface = () => ({ cancel: vi.fn() });
const nothing = (): void => undefined;

describe('PointerPresses', () => {
  it('takes the pointer from the boxes around the one that drags', () => {
    const presses = new PointerPresses();
    const [inner, outer] = [surface(), surface()];
    for (const each of [inner, outer]) presses.hear(1, each, { event: 1, run: nothing });
    expect(presses.claim(1, inner)).toBe(true);
    expect(outer.cancel).toHaveBeenCalledOnce();
    expect(presses.lost(1, outer)).toBe(true);
    expect(presses.claim(1, outer)).toBe(false);
    expect(inner.cancel).not.toHaveBeenCalled();
  });

  it('lets a box go that hears of a press which is taken already', () => {
    const presses = new PointerPresses();
    const [inner, outer] = [surface(), surface()];
    presses.hear(1, inner, { event: 1, run: () => void presses.claim(1, inner) });
    const down = vi.fn(() => void presses.claim(1, outer));
    presses.hear(1, outer, { event: 1, run: down });
    expect(down).toHaveBeenCalledOnce();
    expect(outer.cancel).toHaveBeenCalledOnce();
    expect(presses.lost(1, inner)).toBe(false);
  });

  it('keeps a press in a dialog from what is behind it', () => {
    const presses = new PointerPresses();
    const [dialog, behind] = [surface(), surface()];
    presses.hear(1, dialog, { event: 1, layer: true, run: nothing });
    presses.hear(1, behind, { event: 1, run: nothing });
    expect(presses.lost(1, dialog)).toBe(false);
    expect(presses.lost(1, behind)).toBe(true);
  });

  it('lets the frame that holds a dialog move it, and nothing behind the frame', () => {
    const presses = new PointerPresses();
    const [dialog, frame, behind] = [surface(), surface(), surface()];
    presses.hear(1, dialog, { event: 1, layer: true, run: nothing });
    presses.hear(1, frame, { event: 1, frame: true, run: nothing });
    presses.hear(1, behind, { event: 1, frame: true, run: nothing });
    expect(presses.claim(1, frame)).toBe(true);
    expect(presses.lost(1, behind)).toBe(true);
  });

  it('leaves a press in a field to the field, unless the surface takes it at once', () => {
    const presses = new PointerPresses();
    const [card, editor] = [surface(), surface()];
    presses.hear(1, card, { event: 1, inField: true, run: nothing });
    expect(presses.lost(1, card)).toBe(true);
    const run = (): void => void presses.claim(2, editor);
    presses.hear(2, editor, { event: 1, inField: true, run });
    expect(presses.lost(2, editor)).toBe(false);
  });

  it('starts anew with the next press', () => {
    const presses = new PointerPresses();
    const [inner, outer] = [surface(), surface()];
    presses.hear(1, inner, { event: 1, run: () => void presses.claim(1, inner) });
    presses.hear(1, outer, { event: 1, run: nothing });
    presses.hear(1, outer, { event: 2, run: nothing });
    expect(presses.lost(1, outer)).toBe(false);
  });
});
