/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { pathOf, type ShellDisk } from './words.js';

/** What a command may use while it runs. */
export interface Running {
  readonly args: readonly string[];
  readonly disk: ShellDisk | undefined;
  readonly write: (text: string) => void;
  readonly size: () => { readonly cols: number; readonly rows: number };
  /** Ends with an error when the command is interrupted. */
  readonly signal: AbortSignal;
  readonly folder: () => string;
  readonly go: (folder: string) => void;
  readonly history: readonly string[];
  /** The next keys, for a program that has the whole screen. */
  readonly key: () => Promise<string>;
}

type Command = (running: Running) => Promise<number | void> | number | void;

export const wait = (ms: number, signal: AbortSignal): Promise<void> =>
  new Promise((resolve, reject) => {
    const stop = (): void => {
      clearTimeout(timer);
      reject(signal.reason);
    };
    const timer = setTimeout(() => {
      signal.removeEventListener('abort', stop);
      resolve();
    }, ms);
    if (signal.aborted) stop();
    else signal.addEventListener('abort', stop, { once: true });
  });

const need = ({ disk }: Running): ShellDisk => {
  if (!disk) throw new Error('There is no disk here.');
  return disk;
};
const plain = ({ args }: Running): readonly string[] =>
  args.filter((word) => !word.startsWith('-'));
const paths = (running: Running, least: number, use: string): readonly string[] => {
  const all = plain(running);
  if (all.length < least) throw new Error(`Use: ${use}`);
  const { home } = need(running);
  return all.map((word) => pathOf(word, running.folder(), home));
};

/** Puts something into a folder under its own name, and elsewhere under the new one. */
async function target(disk: ShellDisk, from: string, to: string): Promise<string> {
  const there = await disk.stat(to);
  return there?.kind === 'folder' ? `${to}/${from.slice(from.lastIndexOf('/') + 1)}` : to;
}

async function list(running: Running): Promise<void> {
  const disk = need(running);
  const long = running.args.some((word) => /^-\w*l/.test(word));
  const hidden = running.args.some((word) => /^-\w*a/.test(word));
  const [path = running.folder()] = plain(running).map((word) =>
    pathOf(word, running.folder(), disk.home),
  );
  const entries = (await disk.list(path))
    .filter(({ name }) => hidden || !name.startsWith('.'))
    .toSorted((a, b) => a.name.localeCompare(b.name));
  const paint = ({ name, kind }: (typeof entries)[number]): string =>
    kind === 'folder' ? `\x1b[1;34m${name}\x1b[0m` : name;
  if (long) {
    for (const entry of entries) {
      const size = entry.kind === 'folder' ? '-' : String(entry.size ?? 0);
      running.write(`${size.padStart(8)}  ${paint(entry)}\n`);
    }
    return;
  }
  const width = Math.max(1, ...entries.map(({ name }) => name.length)) + 2;
  const columns = Math.max(1, Math.floor(running.size().cols / width));
  const rows = Math.ceil(entries.length / columns);
  for (let row = 0; row < rows; row += 1) {
    const line = entries.filter((_, index) => index % rows === row);
    running.write(
      `${line.map((entry) => paint(entry) + ' '.repeat(width - entry.name.length)).join('')}\n`,
    );
  }
}

function colors({ write }: Running): void {
  for (const start of [0, 8]) {
    const cells = Array.from({ length: 8 }, (_, index) => `\x1b[48;5;${start + index}m   `);
    write(`${cells.join('')}\x1b[0m\n`);
  }
  const wide = Array.from({ length: 48 }, (_, index) => {
    const at = index / 47;
    const [r, g, b] = [255 * at, 210 - 90 * at, 255 * (1 - at)].map(Math.round);
    return `\x1b[48;2;${r};${g};${b}m `;
  });
  write(`${wide.join('')}\x1b[0m\n`);
  write(
    '\x1b[1mbold\x1b[0m \x1b[3mitalic\x1b[0m \x1b[4munder\x1b[0m \x1b[9mthrough\x1b[0m \x1b[2mdim\x1b[0m \x1b[7mturned\x1b[0m\n',
  );
}

/** A program with the whole screen, to try the keys, the mouse and a new size with. */
async function monitor({ write, key, size, signal }: Running): Promise<void> {
  const rows = ['Compositor', 'Files', 'Notes', 'Terminal', 'Music', 'Search'];
  let chosen = 0;
  let last = 'none';
  const load = rows.map((_, index) => 20 + index * 11);
  write('\x1b[?1049h\x1b[?25l\x1b[?1000h\x1b[?1006h');
  const draw = (): void => {
    const { cols } = size();
    const width = Math.max(20, Math.min(cols, 64)) - 2;
    const bar = Math.max(4, width - 30);
    const line = (text: string, length: number): string =>
      `\x1b[36m│\x1b[0m${text}${' '.repeat(Math.max(0, width - length))}\x1b[36m│\x1b[0m\x1b[K\r\n`;
    const body = rows.map((name, index) => {
      const part = Math.round(((load[index] ?? 0) / 100) * bar);
      const text = ` ${name.padEnd(12)}`;
      const head = index === chosen ? `\x1b[7m${text}\x1b[0m` : text;
      const meter = `\x1b[32m${'█'.repeat(part)}\x1b[2m${'░'.repeat(bar - part)}\x1b[0m`;
      return line(`${head} ${meter} ${String(load[index]).padStart(3)}%`, bar + 19);
    });
    write(
      `\x1b[?2026h\x1b[H\x1b[36m┌${'─'.repeat(width)}┐\x1b[0m\x1b[K\r\n${body.join('')}` +
        `\x1b[36m└${'─'.repeat(width)}┘\x1b[0m\x1b[K\r\n` +
        ` Arrows or the mouse choose, q ends. Last key: ${last}\x1b[K\x1b[J\x1b[?2026l`,
    );
  };
  try {
    let next = key();
    for (;;) {
      draw();
      const pressed = await Promise.race([next, wait(700, signal).then(() => null)]);
      load.forEach((value, index) => {
        load[index] = Math.max(2, Math.min(98, value + Math.round(Math.random() * 16 - 8)));
      });
      if (pressed === null) continue;
      next = key();
      const mouse = /^.\[<(\d+);\d+;(\d+)M$/.exec(pressed);
      const arrow = /^.[[O]([AB])$/.exec(pressed)?.[1];
      last = JSON.stringify(pressed);
      if (pressed === 'q') return;
      if (arrow === 'A' || mouse?.[1] === '64') chosen = Math.max(0, chosen - 1);
      else if (arrow === 'B' || mouse?.[1] === '65') chosen = Math.min(rows.length - 1, chosen + 1);
      else if (mouse) chosen = Math.max(0, Math.min(rows.length - 1, Number(mouse[2]) - 2));
    }
  } finally {
    write('\x1b[?1000l\x1b[?1006l\x1b[?25h\x1b[?1049l');
  }
}

export const COMMANDS: Readonly<Record<string, Command>> = {
  help: ({ write }) => {
    write(`${Object.keys(COMMANDS).toSorted().join('  ')}\n`);
    write('This shell lives in the page: its disk is that of Files, and nothing else is real.\n');
  },
  pwd: ({ write, folder }) => write(`${folder()}\n`),
  cd: async (running) => {
    const disk = need(running);
    const path = pathOf(plain(running)[0] ?? '~', running.folder(), disk.home);
    if ((await disk.stat(path))?.kind !== 'folder') throw new Error(`${path} is no folder.`);
    running.go(path);
  },
  ls: list,
  cat: async (running) => {
    for (const path of paths(running, 1, 'cat FILE…'))
      running.write((await need(running).read(path)).replace(/\n?$/, '\n'));
  },
  echo: ({ args, write }) => write(`${args.join(' ')}\n`),
  mkdir: async (running) => {
    for (const path of paths(running, 1, 'mkdir FOLDER…')) await need(running).makeFolder(path);
  },
  touch: async (running) => {
    const disk = need(running);
    for (const path of paths(running, 1, 'touch FILE…'))
      if (!(await disk.stat(path))) await disk.write(path, '');
  },
  rm: async (running) => {
    for (const path of paths(running, 1, 'rm FILE…')) await need(running).trash(path);
  },
  mv: async (running) => {
    const [from = '', to = ''] = paths(running, 2, 'mv FROM TO');
    await need(running).move(from, await target(need(running), from, to));
  },
  cp: async (running) => {
    const [from = '', to = ''] = paths(running, 2, 'cp FROM TO');
    await need(running).copy(from, await target(need(running), from, to));
  },
  clear: ({ write }) => write('\x1b[H\x1b[2J\x1b[3J'),
  date: ({ write }) => write(`${new Date().toString()}\n`),
  whoami: ({ write }) => write('yuzu\n'),
  uname: ({ write }) => write('YuzuOS, in a page\n'),
  history: ({ write, history }) =>
    history.forEach((line, index) => write(`${String(index + 1).padStart(4)}  ${line}\n`)),
  sleep: ({ args, signal }) => wait(Math.max(0, Number(args[0] ?? 1)) * 1000 || 0, signal),
  yes: async ({ args, write, signal }) => {
    const line = `${args.join(' ') || 'y'}\n`;
    for (;;) {
      write(line.repeat(50));
      await wait(8, signal);
    }
  },
  colors,
  monitor,
};
