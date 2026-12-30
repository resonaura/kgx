/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { describe, expect, it } from 'vitest';
import { ShortcutManager } from '../../src/shortcuts/manager.js';
import {
  exportSettings,
  FIRST,
  importSettings,
  parseSettings,
} from '../../src/voiceover/settings.js';
import { brailleLines, brailleOf } from '../../src/voiceover/speak/braille.js';
import { CUES, cueFile, cueWave, earsOf, panOf } from '../../src/voiceover/speak/cues.js';
import { spokenText } from '../../src/voiceover/speak/text.js';
import { screenOf } from '../../src/voiceover/view/layer.js';
import { touchOf } from '../../src/voiceover/view/touch.js';
import { english } from './screen.js';

const speak = (text: string, change: Partial<typeof FIRST> = {}, app: string | null = null) =>
  spokenText(text, { ...FIRST, ...change }, app, english);

describe('what the voice gets', () => {
  it('names as many signs as the person wants', () => {
    expect(speak('a & b (c), 3.5', { punctuation: 'none' })).toBe('a b c , 3.5');
    expect(speak('a & b (c)', { punctuation: 'some' })).toBe('a and b (c)');
    expect(speak('(c)', { punctuation: 'most' })).toBe('left parenthesis c right parenthesis');
    expect(speak("it's 3.5", { punctuation: 'all' })).toBe("it's 3.5");
  });

  it('replaces only whole words, in the program they are for', () => {
    const own = { id: '1', text: 'KGX', say: 'kay gee ex', app: null, exact: false };
    expect(speak('kgx and KGXes', { pronunciations: [own] })).toBe('kay gee ex and KGXes');
    expect(speak('kgx', { pronunciations: [{ ...own, exact: true }] })).toBe('kgx');
    const only = { ...own, app: 'notes' };
    expect(speak('KGX', { pronunciations: [only] }, 'mail')).toBe('KGX');
    expect(speak('KGX', { pronunciations: [only] }, 'notes')).toBe('kay gee ex');
    expect(speak('KGX', { pronunciations: [{ ...own, say: '$& $1' }] })).toContain('$1');
  });
});

describe('braille', () => {
  it('writes letters, capitals and numbers', () => {
    expect(brailleOf('abc', 6)).toBe('⠁⠃⠉');
    expect(brailleOf('Ab', 6)).toBe('⠠⠁⠃');
    expect(brailleOf('AB', 6)).toBe('⠠⠠⠁⠃');
    expect(brailleOf('A', 8)).toBe('⡁');
    expect(brailleOf('27', 6)).toBe('⠼⠃⠛');
    expect(brailleOf('да', 6)).toBe('⠙⠁');
  });

  it('breaks lines between words', () => {
    const lines = brailleLines(brailleOf('ab cd ef', 6), 5);
    expect(lines).toEqual([brailleOf('ab cd', 6), brailleOf('ef', 6)]);
    expect(brailleLines(brailleOf('abcdefg', 6), 3)).toHaveLength(3);
  });
});

describe('the sounds', () => {
  it('are loud enough to hear and never clip', () => {
    for (const cue of CUES) {
      const loudest = cueWave(cue, 8000).reduce((most, one) => Math.max(most, Math.abs(one)), 0);
      expect(loudest, cue).toBeGreaterThan(0.1);
      expect(loudest, cue).toBeLessThanOrEqual(1);
    }
  });

  it('lie where the thing is, with the same loudness everywhere', () => {
    expect(panOf(500, 0, 1000)).toBe(0);
    expect(panOf(2500, 2000, 1000)).toBe(0);
    expect(panOf(0, 0, 1000)).toBe(-0.9);
    for (const pan of [-1, -0.3, 0, 0.8]) {
      const [left, right] = earsOf(pan);
      expect(left ** 2 + right ** 2).toBeCloseTo(1);
    }
  });

  it('become a sound file for two ears', () => {
    const file = cueFile('area', 1, 8000);
    const view = new DataView(file.buffer);
    expect(new TextDecoder().decode(file.slice(0, 4))).toBe('RIFF');
    expect(view.getUint32(4, true)).toBe(file.length - 8);
    let [left, right] = [0, 0];
    for (let at = 44; at < file.length; at += 4) {
      left = Math.max(left, Math.abs(view.getInt16(at, true)));
      right = Math.max(right, Math.abs(view.getInt16(at + 2, true)));
    }
    expect(left).toBeLessThan(5);
    expect(right).toBeGreaterThan(5000);
  });
});

describe('the settings', () => {
  it('survive what is broken and what is too much', () => {
    expect(parseSettings('nonsense')).toEqual(FIRST);
    const read = parseSettings(JSON.stringify({ rate: 900, speech: 'loud', on: 'yes', dots: 8 }));
    expect(read).toMatchObject({ rate: 100, speech: 'high', on: false, dots: 8 });
  });

  it('travel in a file without what belongs to one computer', () => {
    const mine = { ...FIRST, on: true, rate: 70, output: 'usb', captionAt: { x: 1, y: 2 } };
    const file = exportSettings(mine);
    expect(file).not.toContain('usb');
    const there = { ...FIRST, output: 'hdmi' };
    expect(importSettings(file, there)).toMatchObject({ rate: 70, on: false, output: 'hdmi' });
    expect(importSettings('{"rate":70}', there)).toBeNull();
    expect(importSettings('no', there)).toBeNull();
  });
});

describe('the keys', () => {
  it('go to who lies over the system first, and back when it is gone', () => {
    const shortcuts = new ShortcutManager();
    const heard: string[] = [];
    let changed = 0;
    shortcuts.subscribe(() => (changed += 1));
    const end = shortcuts.over(['ctrl-alt-right', 'left'], (stroke) => {
      heard.push(stroke);
      return stroke !== 'left';
    });
    expect(changed).toBe(1);
    expect(shortcuts.compositorKeys()).toContain('left');
    expect(shortcuts.dispatch('ctrl-alt-right')).toBe(true);
    expect(shortcuts.dispatch('left'), 'what it does not want goes on').toBe(false);
    expect(heard).toEqual(['ctrl-alt-right', 'left']);
    end();
    end();
    expect(changed).toBe(2);
    expect(shortcuts.compositorKeys()).not.toContain('left');
  });
});

describe('touches and screens', () => {
  it('tells a tap from a flick and a slow finger', () => {
    expect(touchOf(2, 1, 90, 5000)).toBe('tap');
    expect(touchOf(2, 1, 90, 200)).toBe('twice');
    expect(touchOf(120, 20, 140, 5000)).toBe('right');
    expect(touchOf(-10, -90, 140, 5000)).toBe('up');
    expect(touchOf(120, 20, 900, 5000)).toBe('drag');
  });

  it('knows which screen a thing is on', () => {
    const screens = [
      { x: 0, y: 0, width: 100, height: 100 },
      { x: 100, y: 0, width: 100, height: 100 },
    ];
    expect(screenOf({ x: 150, y: 5, width: 10, height: 10 }, screens)).toBe(screens[1]);
    expect(screenOf({ x: 900, y: 5, width: 10, height: 10 }, screens)).toBe(screens[0]);
  });
});
