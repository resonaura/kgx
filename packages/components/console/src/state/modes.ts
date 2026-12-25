/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { IDisposable, Terminal } from '@xterm/headless';

export type CursorShape = 'block' | 'underline' | 'bar';

export interface ModesOptions {
  /** Answers the program. */
  readonly reply: (data: string) => void;
  /** The colours of the text, the ground and the caret, as `#rrggbb`. */
  readonly colors: () => readonly [text: string, ground: string, caret: string];
  /** A program puts a text on the clipboard. */
  readonly onCopy: (text: string) => void;
  readonly onFolder: (path: string) => void;
}

/** `#1a2b3c` as programs expect it. */
const spelled = (color: string): string => {
  const [, r = '00', g = '00', b = '00'] = /^#(..)(..)(..)/.exec(color) ?? [];
  return `rgb:${r}${r}/${g}${g}/${b}${b}`;
};
/** More than this is no text that somebody copied. */
const MOST_COPIED = 4 * 1024 * 1024;

/** What programs ask of a terminal, and the emulator itself does not tell or do. */
export class Modes {
  sgrMouse = false;
  /** The wheel becomes arrow keys in programs that fill the screen. */
  wheelArrows = true;
  cursorHidden = false;
  shape: CursorShape | null = null;
  blink: boolean | null = null;
  modifyOtherKeys = 0;
  private kittyStack: number[] = [];
  private kittyFlags = 0;
  private readonly handlers: readonly IDisposable[];

  constructor(term: Terminal, options: ModesOptions) {
    const { reply, colors, onCopy, onFolder } = options;
    const { parser } = term;
    const each = (on: boolean) => (params: (number | number[])[]) => {
      for (const mode of params) {
        if (mode === 1006) this.sgrMouse = on;
        else if (mode === 1007) this.wheelArrows = on;
        else if (mode === 25) this.cursorHidden = !on;
        else if (mode === 12) this.blink = on;
        // A program that ends badly leaves its keys behind: the shell must not get them.
        else if ((mode === 1049 || mode === 47 || mode === 1047) && !on) this.setKitty(0);
      }
      return false;
    };
    const first = (params: (number | number[])[], otherwise = 0): number => {
      const [value] = params;
      return typeof value === 'number' ? value : otherwise;
    };
    const color = (index: 0 | 1 | 2) => (data: string) => {
      if (data !== '?') return false;
      reply(`\x1b]${10 + index};${spelled(colors()[index])}\x1b\\`);
      return true;
    };
    this.handlers = [
      parser.registerCsiHandler({ prefix: '?', final: 'h' }, each(true)),
      parser.registerCsiHandler({ prefix: '?', final: 'l' }, each(false)),
      parser.registerCsiHandler({ intermediates: ' ', final: 'q' }, (params) => {
        const style = first(params);
        this.shape = style === 0 ? null : style <= 2 ? 'block' : style <= 4 ? 'underline' : 'bar';
        this.blink = style === 0 ? null : style % 2 === 1;
        return false;
      }),
      parser.registerCsiHandler({ prefix: '>', final: 'm' }, (params) => {
        if (first(params) === 4) {
          const level = params[1];
          this.modifyOtherKeys = typeof level === 'number' ? level : 0;
        }
        return true;
      }),
      parser.registerCsiHandler({ prefix: '>', final: 'u' }, (params) => {
        this.kittyStack = [...this.kittyStack.slice(-15), this.kittyFlags];
        this.setKitty(first(params));
        return true;
      }),
      parser.registerCsiHandler({ prefix: '<', final: 'u' }, (params) => {
        for (let count = Math.min(16, Math.max(1, first(params, 1))); count > 0; count -= 1)
          this.setKitty(this.kittyStack.pop() ?? 0);
        return true;
      }),
      parser.registerCsiHandler({ prefix: '=', final: 'u' }, (params) => {
        const flags = first(params);
        const how = params[1];
        if (how === 2) this.setKitty(this.kittyFlags | flags);
        else if (how === 3) this.setKitty(this.kittyFlags & ~flags);
        else this.setKitty(flags);
        return true;
      }),
      parser.registerCsiHandler({ prefix: '?', final: 'u' }, () => {
        reply(`\x1b[?${this.kittyFlags}u`);
        return true;
      }),
      parser.registerOscHandler(10, color(0)),
      parser.registerOscHandler(11, color(1)),
      parser.registerOscHandler(12, color(2)),
      parser.registerOscHandler(52, (data) => {
        const text = data.slice(data.indexOf(';') + 1);
        // Reading the clipboard would give it to any program, also one on another computer.
        if (text === '?' || text.length > MOST_COPIED) return true;
        const copied = decode(text);
        if (copied !== null) onCopy(copied);
        return true;
      }),
      parser.registerOscHandler(7, (data) => {
        const url = URL.parse(data);
        const path = url?.protocol === 'file:' ? unescaped(url.pathname) : null;
        if (path !== null) onFolder(path);
        return true;
      }),
      parser.registerEscHandler({ final: 'c' }, () => {
        this.reset();
        return false;
      }),
      parser.registerCsiHandler({ intermediates: '!', final: 'p' }, () => {
        this.reset();
        return false;
      }),
    ];
  }

  /** Keys come so that none is like another. */
  get kitty(): boolean {
    return this.kittyFlags > 0;
  }

  reset(): void {
    this.sgrMouse = false;
    this.wheelArrows = true;
    this.cursorHidden = false;
    this.shape = null;
    this.blink = null;
    this.modifyOtherKeys = 0;
    this.kittyStack = [];
    this.kittyFlags = 0;
  }

  dispose(): void {
    for (const handler of this.handlers) handler.dispose();
  }

  /** Of the wishes a program can have only the first is met, and it is told so when it asks. */
  private setKitty(flags: number): void {
    this.kittyFlags = flags & 1;
  }
}

function unescaped(path: string): string | null {
  try {
    return decodeURIComponent(path);
  } catch {
    return null;
  }
}

function decode(base64: string): string | null {
  try {
    const bytes = Uint8Array.from(atob(base64), (letter) => letter.charCodeAt(0));
    return new TextDecoder().decode(bytes);
  } catch {
    // What is no text in this form changes nothing.
    return null;
  }
}
