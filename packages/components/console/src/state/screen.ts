/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { Terminal as Emulator } from '#emulator';
import type { IMarker, Terminal } from '@xterm/headless';
import { encodeMouse, type MouseReport } from '../input/mouse.js';
import { encodeBracketedPaste, encodeTerminalKeyEvent } from '../input/keys.js';
import type { TerminalKeyInput, TerminalKeyOutcome } from '../input/keys.js';
import type { TerminalPalette } from '../theme.js';
import { Modes, type CursorShape } from './modes.js';
import type { TerminalSearchOptions } from './options.js';
import { rowOf, type Row } from './rows.js';
import {
  extractPlainText,
  extractSelectionText,
  normalizeSelection,
  searchBufferLines,
  selectWordAt,
  type BufferCellPos,
  type BufferSearchMatch,
  type BufferSelection,
} from './search.js';

export type { CursorShape } from './modes.js';

export interface ScreenOptions {
  readonly cols?: number;
  readonly rows?: number;
  /** Lines that are kept after they left the screen. */
  readonly history?: number;
  readonly palette: TerminalPalette;
  /** What goes to the program: keys, the mouse, answers to its questions. */
  readonly onData: (data: string) => void;
  readonly onResize?: (cols: number, rows: number) => void;
  readonly onTitle?: (title: string) => void;
  readonly onFolder?: (path: string) => void;
  readonly onBell?: () => void;
  /** A program puts a text on the clipboard. It can never read it. */
  readonly onCopy?: (text: string) => void;
}

/** Cells of a row from `from` to before `to`. */
export interface Span {
  readonly from: number;
  readonly to: number;
}

export interface Cursor {
  readonly col: number;
  readonly row: number;
  /** What the program wants, or nothing where it leaves this to the person. */
  readonly shape: CursorShape | null;
  readonly blink: boolean | null;
  readonly wide: boolean;
}

export interface Picture {
  readonly cols: number;
  readonly rows: readonly Row[];
  readonly chosen: readonly (Span | null)[];
  readonly found: readonly (readonly (Span & { readonly current: boolean })[])[];
  readonly cursor: Cursor | null;
  /** Lines above the screen, and how many of them the person went back. */
  readonly history: number;
  readonly back: number;
  /** The program hears of the mouse. */
  readonly mouse: boolean;
}

const FRAME_MS = 16;
/** A program that begins a frame and never ends it does not stop the screen for longer. */
const HELD_MS = 500;
const NONE: readonly never[] = [];

/** The state of one terminal: what programs write goes in, pictures of its rows come out. */
export class Screen {
  readonly term: Terminal;
  private readonly modes: Modes;
  private readonly listeners = new Set<() => void>();
  private palette: TerminalPalette;
  private picture: Picture;
  private timer: ReturnType<typeof setTimeout> | undefined;
  private back = 0;
  private selection: BufferSelection | null = null;
  /** Follows the first line of the selection when lines above it are dropped. */
  private anchor: IMarker | undefined;
  private matches: readonly BufferSearchMatch[] = NONE;
  private match = -1;
  private wheel = 0;
  private focused = false;
  private lastMove = '';

  constructor(private readonly options: ScreenOptions) {
    const { cols = 80, rows = 24, history = 5000, onData } = options;
    this.palette = options.palette;
    this.term = new Emulator({
      cols,
      rows,
      scrollback: history,
      allowProposedApi: true,
      logLevel: 'off',
    });
    this.modes = new Modes(this.term, {
      reply: onData,
      colors: () => [this.palette.foreground, this.palette.background, this.palette.cursor],
      onCopy: (text) => options.onCopy?.(text),
      onFolder: (path) => options.onFolder?.(path),
    });
    this.term.onData(onData);
    this.term.onTitleChange((title) => options.onTitle?.(title));
    this.term.onBell(() => options.onBell?.());
    this.term.onWriteParsed(() => this.later());
    this.term.buffer.onBufferChange(() => this.choose(null));
    this.term.onScroll(() => {
      // Who reads what was before keeps their place while more is written.
      if (this.back > 0) this.back = Math.min(this.back + 1, this.term.buffer.active.baseY);
    });
    this.picture = this.draw();
  }

  readonly state = (): Picture => this.picture;
  readonly subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => void this.listeners.delete(listener);
  };

  /** Resolves when it is read, so that a fast program can be made to wait. */
  write(data: string | Uint8Array): Promise<void> {
    return new Promise((resolve) => this.term.write(data, resolve));
  }

  resize(cols: number, rows: number): void {
    if (cols < 2 || rows < 1 || (cols === this.term.cols && rows === this.term.rows)) return;
    this.choose(null);
    this.term.resize(cols, rows);
    this.back = Math.min(this.back, this.term.buffer.active.baseY);
    this.options.onResize?.(cols, rows);
    this.now();
  }

  setPalette(palette: TerminalPalette): void {
    this.palette = palette;
  }

  /** Text from the keyboard or from a method that composes letters. */
  type(text: string): void {
    if (text === '') return;
    this.toEnd();
    this.options.onData(text);
  }

  /** What a key does; what is for the program is sent already. */
  press(
    key: TerminalKeyInput,
    how: { readonly isMac: boolean; readonly altIsMeta?: boolean },
  ): TerminalKeyOutcome {
    const outcome = encodeTerminalKeyEvent(key, {
      ...how,
      applicationCursorKeysMode: this.term.modes.applicationCursorKeysMode,
      hasSelection: this.selection !== null,
      kitty: this.modes.kitty,
      modifyOtherKeys: this.modes.modifyOtherKeys,
    });
    if (outcome.kind === 'data') {
      this.choose(null);
      this.type(outcome.data);
    }
    return outcome;
  }

  paste(text: string): void {
    this.type(encodeBracketedPaste(text, this.term.modes.bracketedPasteMode));
  }

  /** Tells a program that asked for it whether its window has the keyboard. */
  focus(focused: boolean): void {
    if (focused === this.focused) return;
    this.focused = focused;
    if (this.term.modes.sendFocusMode) this.options.onData(focused ? '\x1b[I' : '\x1b[O');
  }

  /** Whether the program took it. */
  mouse(report: MouseReport): boolean {
    const data = encodeMouse(report, this.term.modes.mouseTrackingMode, this.modes.sgrMouse);
    if (data === undefined) return this.term.modes.mouseTrackingMode !== 'none';
    // A move inside of one cell is none.
    if (report.kind === 'move' && data === this.lastMove) return true;
    this.lastMove = report.kind === 'move' ? data : '';
    this.options.onData(data);
    return true;
  }

  /** Turns the wheel by so many lines, down where it is more than zero. */
  turn(lines: number, at: { readonly col: number; readonly row: number }): void {
    this.wheel += lines;
    const steps = Math.trunc(this.wheel);
    this.wheel -= steps;
    if (steps === 0) return;
    const count = Math.min(Math.abs(steps), this.term.rows);
    if (this.term.modes.mouseTrackingMode !== 'none') {
      for (let step = 0; step < count; step += 1)
        this.mouse({ kind: 'wheel', button: steps < 0 ? 0 : 1, ...at });
    } else if (this.term.buffer.active.type === 'alternate') {
      if (!this.modes.wheelArrows) return;
      const start = this.term.modes.applicationCursorKeysMode ? '\x1bO' : '\x1b[';
      this.options.onData(`${start}${steps < 0 ? 'A' : 'B'}`.repeat(count));
    } else this.scroll(steps);
  }

  scroll(lines: number): void {
    const next = Math.max(0, Math.min(this.term.buffer.active.baseY, this.back - lines));
    if (next === this.back) return;
    this.back = next;
    this.now();
  }

  toEnd(): void {
    this.scroll(this.back);
  }

  /** The line of the buffer that is on a row of the screen. */
  lineAt(row: number): number {
    return this.term.buffer.active.baseY - this.back + row;
  }

  choose(selection: BufferSelection | null): void {
    if (selection === null && this.selection === null) return;
    this.anchor?.dispose();
    this.anchor = undefined;
    this.selection = selection && normalizeSelection(selection);
    if (this.selection) {
      const { baseY, cursorY } = this.term.buffer.active;
      this.anchor = this.term.registerMarker(this.selection.start.line - baseY - cursorY);
    }
    this.now();
  }

  chooseWord(at: BufferCellPos): BufferSelection | null {
    const word = selectWordAt(this.term.buffer.active, at);
    this.choose(word);
    return word;
  }

  /** The whole line, also where it goes on in the next rows. */
  chooseLine(line: number): void {
    const buffer = this.term.buffer.active;
    let [start, end] = [line, line];
    while (start > 0 && buffer.getLine(start)?.isWrapped) start -= 1;
    while (buffer.getLine(end + 1)?.isWrapped) end += 1;
    this.choose({ start: { line: start, col: 0 }, end: { line: end, col: this.term.cols - 1 } });
  }

  chooseAll(): void {
    const { length } = this.term.buffer.active;
    const end = { line: length - 1, col: this.term.cols - 1 };
    this.choose({ start: { line: 0, col: 0 }, end });
  }

  /** The chosen text, or nothing. */
  chosen(): string {
    return extractSelectionText(this.term.buffer.active, this.held());
  }

  text(): string {
    return extractPlainText(this.term.buffer.active);
  }

  /** The address under a cell, if there is one. */
  linkAt({ line, col }: BufferCellPos): string | null {
    const buffer = this.term.buffer.active;
    let start = line;
    while (start > 0 && buffer.getLine(start)?.isWrapped) start -= 1;
    let text = '';
    for (let row = start; row === start || buffer.getLine(row)?.isWrapped; row += 1)
      text += (buffer.getLine(row)?.translateToString(false) ?? '').padEnd(this.term.cols);
    const at = (line - start) * this.term.cols + col;
    for (const match of text.matchAll(/\bhttps?:\/\/[^\s"'<>`{}|\\^]+/g)) {
      // A sentence may end after an address.
      const link = match[0].replace(/[.,;:!?)\]]+$/, '');
      if (at >= match.index && at < match.index + link.length) return link;
    }
    return null;
  }

  /** Looks for a text, and shows the last place of it. */
  find(query: string, options: TerminalSearchOptions): { count: number; error?: string } {
    const { matches, error } = searchBufferLines(this.term.buffer.active, query, options);
    this.matches = matches;
    this.match = matches.length - 1;
    this.showMatch();
    return { count: matches.length, ...(error === undefined ? {} : { error }) };
  }

  /** Goes to another place of what was looked for, and says which one it is. */
  step(by: 1 | -1): number {
    const { length } = this.matches;
    if (length === 0) return -1;
    this.match = (this.match + by + length) % length;
    this.showMatch();
    return this.match;
  }

  clear(): void {
    this.choose(null);
    this.back = 0;
    this.term.clear();
    this.now();
  }

  dispose(): void {
    clearTimeout(this.timer);
    this.modes.dispose();
    this.term.dispose();
    this.listeners.clear();
  }

  private showMatch(): void {
    const match = this.matches[this.match];
    if (match) {
      const { baseY } = this.term.buffer.active;
      const top = baseY - this.back;
      if (match.line < top || match.line >= top + this.term.rows) {
        const middle = match.line - Math.floor(this.term.rows / 2);
        this.back = Math.max(0, Math.min(baseY, baseY - middle));
      }
    }
    this.now();
  }

  /** The selection where its lines are now, or nothing when they are gone. */
  private held(): BufferSelection | null {
    if (!this.selection || !this.anchor) return this.selection;
    if (this.anchor.isDisposed) return null;
    const { start, end } = this.selection;
    const by = this.anchor.line - start.line;
    return {
      start: { ...start, line: start.line + by },
      end: { ...end, line: end.line + by },
    };
  }

  private later(): void {
    if (this.timer !== undefined) return;
    const held = this.term.modes.synchronizedOutputMode;
    const begun = Date.now();
    const look = (): void => {
      this.timer = undefined;
      if (this.term.modes.synchronizedOutputMode && Date.now() - begun < HELD_MS) {
        this.timer = setTimeout(look, FRAME_MS);
        return;
      }
      this.now();
    };
    this.timer = setTimeout(look, held ? FRAME_MS : FRAME_MS / 2);
  }

  private now(): void {
    this.picture = this.draw();
    for (const listener of this.listeners) listener();
  }

  private draw(): Picture {
    const { cols, rows: count, buffer, modes } = this.term;
    const { active } = buffer;
    const top = active.baseY - this.back;
    const cell = active.getNullCell();
    const before = this.picture?.rows ?? NONE;
    const rows = Array.from({ length: count }, (_, index) => {
      const row = rowOf(active.getLine(top + index), cols, cell);
      const old = before[index];
      return old && old.key === row.key ? old : row;
    });
    const selection = this.held();
    const chosen = rows.map((_, index): Span | null => {
      const line = top + index;
      if (!selection || line < selection.start.line || line > selection.end.line) return null;
      return {
        from: line === selection.start.line ? selection.start.col : 0,
        to: line === selection.end.line ? selection.end.col + 1 : cols,
      };
    });
    const visible = this.matches.length === 0 ? null : new Map<number, BufferSearchMatch[]>();
    for (const match of visible ? this.matches : NONE) {
      if (match.line < top || match.line >= top + count) continue;
      visible?.set(match.line, [...(visible.get(match.line) ?? []), match]);
    }
    const current = this.matches[this.match];
    const row = active.cursorY + this.back;
    const col = Math.min(active.cursorX, cols - 1);
    const shown = !this.modes?.cursorHidden && row < count;
    return {
      cols,
      rows,
      chosen,
      found: rows.map((_, index) =>
        (visible?.get(top + index) ?? NONE).map((match) => ({
          from: match.startCol,
          to: match.startCol + match.length,
          current: match === current,
        })),
      ),
      cursor: shown
        ? {
            col,
            row,
            shape: this.modes.shape,
            blink: this.modes.blink,
            wide:
              active
                .getLine(active.baseY + active.cursorY)
                ?.getCell(col)
                ?.getWidth() === 2,
          }
        : null,
      history: active.baseY,
      back: this.back,
      mouse: modes.mouseTrackingMode !== 'none',
    };
  }
}
