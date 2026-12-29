/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { COMMANDS, type Running } from './commands.js';
import { pathOf, wordsOf, type ShellDisk } from './words.js';

/** The parts of a line that `;` and a new line keep apart, where they are not within quotes. */
export function linesOf(text: string): readonly string[] {
  const lines: string[] = [];
  let line = '';
  let quote = '';
  for (let at = 0; at < text.length; at += 1) {
    const letter = text[at] ?? '';
    if (letter === '\\' && quote === '') {
      line += letter + (text[at + 1] ?? '');
      at += 1;
    } else if (quote === '' && (letter === '\n' || letter === ';')) {
      lines.push(line);
      line = '';
    } else {
      if (quote === letter) quote = '';
      else if (quote === '' && (letter === '"' || letter === "'")) quote = letter;
      line += letter;
    }
  }
  return [...lines, line]
    .map((one) => one.trim())
    .filter((one) => one !== '' && !one.startsWith('#'));
}

/** Runs lines of the shell of the page without a terminal, and gives what they write. */
export async function runLines(
  text: string,
  input: string,
  disk: ShellDisk | undefined,
  signal: AbortSignal,
): Promise<string> {
  let written = '';
  let folder = disk?.home ?? '/';
  for (const line of linesOf(text)) {
    signal.throwIfAborted();
    const words = wordsOf(line);
    if (typeof words === 'string') throw new Error(words);
    const to = words.indexOf('>');
    const [name = '', ...args] = to < 0 ? words : words.slice(0, to);
    // What is given comes by the standard input, and `cat` alone writes it out.
    if (name === 'cat' && args.length === 0) {
      written += input;
      continue;
    }
    const command = Object.hasOwn(COMMANDS, name) ? COMMANDS[name] : undefined;
    if (!command) throw new Error(`${name}: there is no such command.`);
    let kept = '';
    const running: Running = {
      args,
      disk,
      signal,
      history: [],
      write: (some) => {
        kept += some;
      },
      size: () => ({ cols: 80, rows: 24 }),
      folder: () => folder,
      go: (next) => {
        folder = next;
      },
      // Nobody is there to press anything.
      key: () => Promise.reject(new Error(`${name}: it needs a terminal.`)),
    };
    const code = (await command(running)) ?? 0;
    const target = to < 0 ? undefined : words[to + 1];
    if (target !== undefined && disk) await disk.write(pathOf(target, folder, disk.home), kept);
    else written += kept;
    if (code !== 0) throw new Error(kept.trim() || `${name}: ${code}`);
  }
  // Colours are for a terminal.
  return written.replaceAll(new RegExp(`${String.fromCharCode(27)}\\[[0-9;]*m`, 'g'), '');
}
