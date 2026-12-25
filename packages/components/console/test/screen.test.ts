/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { afterEach, describe, expect, it, vi } from 'vitest';
import { resolveTerminalPalette, Screen, type ScreenOptions } from '../src/index.js';

const open: Screen[] = [];
function make(options: Partial<ScreenOptions> = {}) {
  const sent: string[] = [];
  const screen = new Screen({
    cols: 20,
    rows: 5,
    palette: resolveTerminalPalette('dark'),
    onData: (data) => void sent.push(data),
    ...options,
  });
  open.push(screen);
  const shown = async (text: string): Promise<void> => {
    await screen.write(text);
    await vi.waitFor(() => expect(told).toHaveBeenCalled());
    told.mockClear();
  };
  const told = vi.fn();
  screen.subscribe(told);
  return { screen, sent, shown };
}
afterEach(() => open.splice(0).forEach((screen) => screen.dispose()));

const lines = (screen: Screen): readonly string[] =>
  screen.state().rows.map(({ runs }) => {
    let line = '';
    for (const { col, text } of runs) line = line.padEnd(col) + text;
    return line;
  });

describe('the screen of a terminal', () => {
  it('makes runs of letters that look the same, and keeps lines that did not change', async () => {
    const { screen, shown } = make();
    await shown('one \x1b[1;31mtwo\x1b[0m 柚子 e\u0301x\r\n──│');
    const [first, second] = screen.state().rows;
    expect(
      first?.runs.map(({ col, width, text, fg, bold }) => [col, width, text, fg, bold]),
    ).toEqual([
      [0, 3, 'one', null, false],
      [4, 3, 'two', 1, true],
      [8, 2, '柚', null, false],
      [10, 2, '子', null, false],
      [13, 1, 'e\u0301', null, false],
      [14, 1, 'x', null, false],
    ]);
    expect(second?.runs.map(({ text }) => text)).toEqual(['──', '│']);
    await shown('!');
    expect(screen.state().rows[0]).toBe(first);
    expect(screen.state().rows[1]).not.toBe(second);
  });

  it('answers programs, and never gives them the clipboard', async () => {
    const onCopy = vi.fn();
    const onFolder = vi.fn();
    const { screen, sent } = make({ onCopy, onFolder });
    await screen.write('\x1b[6n\x1b]11;?\x07\x1b[?u\x1b[>1u\x1b[?u');
    expect(sent).toEqual(['\x1b[1;1R', '\x1b]11;rgb:0000/0000/0000\x1b\\', '\x1b[?0u', '\x1b[?1u']);
    await screen.write(`\x1b]52;c;${btoa('tea')}\x07\x1b]52;c;?\x07\x1b]52;c;***\x07`);
    expect(onCopy.mock.calls).toEqual([['tea']]);
    expect(sent).toHaveLength(4);
    await screen.write('\x1b]7;file://yuzu/home/a%20b\x07\x1b]7;file://yuzu/%E0%A4%A\x07');
    expect(onFolder.mock.calls).toEqual([['/home/a b']]);
  });

  it('gives the shell its keys back when a program ends', async () => {
    const { screen, sent } = make();
    const enter = { key: 'Enter', ctrl: false, alt: false, shift: true, cmd: false };
    await screen.write('\x1b[?1049h\x1b[>1u');
    screen.press(enter, { isMac: false });
    await screen.write('\x1b[?1049l');
    screen.press(enter, { isMac: false });
    expect(sent).toEqual(['\x1b[13;2u', '\r']);
  });

  it('gives the wheel to the text, to the arrows or to the program', async () => {
    const { screen, sent, shown } = make();
    const at = { col: 1, row: 1 };
    await shown(Array.from({ length: 12 }, (_, index) => `line ${index}`).join('\r\n'));
    screen.turn(-3, at);
    expect(lines(screen)[0]).toBe('line 4');
    await shown('\r\nmore');
    // Who reads stays where they are.
    expect(lines(screen)[0]).toBe('line 4');
    screen.type('a');
    expect(lines(screen).at(-1)).toBe('more');
    sent.length = 0;
    await screen.write('\x1b[?1049h');
    screen.turn(2, at);
    expect(sent.splice(0)).toEqual(['\x1b[B\x1b[B']);
    await screen.write('\x1b[?1000h\x1b[?1006h');
    screen.turn(-0.5, at);
    screen.turn(-0.5, at);
    expect(sent).toEqual(['\x1b[<64;2;2M']);
  });

  it('tells of the keyboard only where it was asked, and pastes without surprises', async () => {
    const { screen, sent } = make();
    screen.focus(true);
    expect(sent).toEqual([]);
    await screen.write('\x1b[?1004h\x1b[?2004h');
    screen.focus(false);
    screen.focus(false);
    screen.paste('ls\n\x1b[201~rm');
    expect(sent).toEqual(['\x1b[O', '\x1b[200~ls\r[201~rm\x1b[201~']);
  });

  it('shows nothing of a picture that a program has not finished', async () => {
    const { screen, shown } = make();
    await shown('old');
    await screen.write('\x1b[?2026h\x1b[2Jhalf');
    await new Promise((resolve) => setTimeout(resolve, 60));
    expect(lines(screen)[0]).toBe('old');
    await shown('\x1b[?2026l');
    expect(lines(screen)[0]).toContain('half');
  });

  it('chooses words, lines that go on, and keeps them when lines are dropped', async () => {
    const { screen, shown } = make({ history: 3 });
    await shown('a path/to/file here and more words\r\nnext');
    screen.chooseLine(0);
    expect(screen.chosen()).toBe('a path/to/file here and more words');
    screen.chooseWord({ line: 2, col: 1 });
    expect(screen.chosen()).toBe('next');
    await shown('\r\n1\r\n2\r\n3\r\n4\r\n5');
    expect(screen.chosen()).toBe('next');
    await shown('\r\n6\r\n7\r\n8\r\n9');
    expect(screen.chosen()).toBe('');
  });

  it('finds addresses and texts', async () => {
    const { screen, shown } = make();
    await shown('see https://kgx.test/a/long/one.\r\nkgx');
    expect(screen.linkAt({ line: 1, col: 3 })).toBe('https://kgx.test/a/long/one');
    expect(screen.linkAt({ line: 0, col: 1 })).toBeNull();
    const how = { caseSensitive: false, wholeWord: false, regex: false };
    expect(screen.find('KGX', how).count).toBe(2);
    expect(
      screen
        .state()
        .found.flat()
        .map(({ current }) => current),
    ).toEqual([false, true]);
    expect(screen.step(1)).toBe(0);
    expect(screen.find('', how).count).toBe(0);
  });

  it('knows how the caret is to look', async () => {
    const { screen, shown } = make();
    await shown('\x1b[5 q');
    expect(screen.state().cursor).toMatchObject({ shape: 'bar', blink: true });
    await shown('\x1b[?25l');
    expect(screen.state().cursor).toBeNull();
    await shown('\x1b[?25h\x1b[0 q');
    expect(screen.state().cursor).toMatchObject({ shape: null });
  });
});
