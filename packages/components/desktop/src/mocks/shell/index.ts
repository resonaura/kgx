/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { Pty, PtyEnd, PtyOptions, TerminalPort } from '../../programs/terminal/index.js';
import { COMMANDS, type Running } from './commands.js';
import { LineEditor } from './line.js';
import { runLines } from './once.js';
import { pathOf, wordsOf, type ShellDisk } from './words.js';

export type { ShellDisk } from './words.js';

const INTERRUPTED = 130;
/** Keys as they come: a sequence, or one letter. Pasted text comes in one piece. */
const KEYS = new RegExp(
  ['\\[200~[^]*?ESC\\[201~', '\\[[0-9;<?]*[A-Za-z~]', 'O.', '[^[O]', '']
    .map((rest) => `ESC${rest}`)
    .concat('[^]')
    .join('|')
    .replaceAll('ESC', String.fromCharCode(27)),
  'gu',
);

/** A shell that runs in the page, for a terminal without a computer behind it. */
class PageShell implements Pty {
  readonly done: Promise<PtyEnd>;
  private finish: (end: PtyEnd) => void = () => undefined;
  private readonly line = new LineEditor();
  private folder_: string;
  private code = 0;
  private name: string | null = null;
  private stop: AbortController | null = null;
  private keys: string[] = [];
  private waiting: ((key: string) => void) | null = null;
  private size: { cols: number; rows: number };
  private ended = false;
  /** Keys that came while a name was looked for. */
  private held: string[] | null = null;

  constructor(
    private readonly options: PtyOptions,
    private readonly disk: ShellDisk | undefined,
  ) {
    this.size = { cols: options.cols, rows: options.rows };
    this.folder_ = options.folder ?? disk?.home ?? '/';
    this.done = new Promise((resolve) => {
      this.finish = resolve;
    });
    this.send(
      'Welcome to the shell of this page. Write \x1b[1mhelp\x1b[0m to see what it knows.\n',
    );
    this.tell();
    this.show();
  }

  readonly write = (data: string): void => {
    for (const key of data.match(KEYS) ?? []) {
      if (this.held) this.held.push(key);
      else this.key(key);
    }
  };
  readonly resize = (cols: number, rows: number): void => {
    this.size = { cols, rows };
  };
  readonly end = (): void => this.close({ code: 0, signal: 'SIGHUP' });
  readonly busy = async (): Promise<string | null> => this.name;
  readonly folder = async (): Promise<string> => this.folder_;

  private close(end: PtyEnd): void {
    if (this.ended) return;
    this.ended = true;
    this.stop?.abort();
    this.finish(end);
  }

  private send(text: string): void {
    if (!this.ended) this.options.onData(text.replace(/\r?\n/g, '\r\n'));
  }

  private tell(): void {
    this.send(`\x1b]7;file://page${encodeURI(this.folder_)}\x07`);
  }

  private get prompt(): string {
    const home = this.disk?.home;
    const inHome = home !== undefined && `${this.folder_}/`.startsWith(`${home}/`);
    return inHome ? `~${this.folder_.slice(home.length)}` : this.folder_;
  }

  private show(): void {
    const { text, at } = this.line;
    const sign = this.code === 0 ? '\x1b[32m' : '\x1b[31m';
    const back = text.length - at;
    this.send(
      `\r\x1b[J\x1b[1;36m${this.prompt}\x1b[0m ${sign}›\x1b[0m ${text}${back > 0 ? `\x1b[${back}D` : ''}`,
    );
  }

  private key(key: string): void {
    if (this.name !== null) {
      // What the line of a real terminal does itself: Ctrl+C and Ctrl+\ end the program.
      if (key === '\x03' || key === '\x1c') {
        this.send(key === '\x03' ? '^C' : '^\\');
        this.stop?.abort();
      } else if (this.waiting) {
        const give = this.waiting;
        this.waiting = null;
        give(key);
      } else this.keys.push(key);
      return;
    }
    if (key === '\r') void this.run(this.line.take());
    else if (key === '\x03') {
      this.send('^C\n');
      this.line.reset();
      this.code = INTERRUPTED;
      this.show();
    } else if (key === '\x04') {
      if (this.line.text !== '') return;
      this.send('exit\n');
      this.close({ code: 0 });
    } else if (key === '\x0c') {
      this.send('\x1b[H\x1b[2J');
      this.show();
    } else if (key === '\t') {
      this.held = [];
      void this.complete().finally(() => {
        const keys = this.held ?? [];
        this.held = null;
        this.write(keys.join(''));
      });
    } else if (key.startsWith('\x1b[200~')) {
      this.line.insert(key.slice(6, -6).replace(/[\r\n]+/g, ' '));
      this.show();
    } else if (this.line.key(key)) this.show();
    else if (key >= ' ') {
      this.line.insert(key);
      this.show();
    }
  }

  private async complete(): Promise<void> {
    const { line, disk } = this;
    const head = line.text.slice(0, line.at);
    const word = /(?:\\.|\S)*$/.exec(head)?.[0] ?? '';
    const written = word.replaceAll('\\', '');
    const first = head.trimStart() === word;
    const cut = written.lastIndexOf('/') + 1;
    const begin = first ? written : written.slice(cut);
    const entries = first
      ? Object.keys(COMMANDS).map((name) => ({ name, kind: 'file' as const }))
      : disk
        ? await disk
            .list(pathOf(written.slice(0, cut) || '.', this.folder_, disk.home))
            .catch(() => [])
        : [];
    const found = entries.filter(({ name }) => name.startsWith(begin));
    if (found.length === 0 || this.name !== null) return;
    let same = found[0]?.name ?? '';
    for (const { name } of found) while (!name.startsWith(same)) same = same.slice(0, -1);
    const [only] = found;
    const end = found.length > 1 ? '' : only?.kind === 'folder' ? '/' : ' ';
    line.insert(same.slice(begin.length).replaceAll(' ', '\\ ') + end);
    if (found.length > 1 && same === begin)
      this.send(`\n${found.map(({ name }) => name).join('  ')}\n`);
    this.show();
  }

  private async run(text: string): Promise<void> {
    this.send('\n');
    const all = wordsOf(text);
    if (typeof all === 'string') {
      this.send(`${all}\n`);
      this.code = 2;
      this.show();
      return;
    }
    const to = all.indexOf('>');
    const [name, ...args] = to < 0 ? all : all.slice(0, to);
    if (name === 'exit') {
      this.close({ code: Number(args[0] ?? 0) || 0 });
      return;
    }
    if (name !== undefined) await this.start(name, args, to < 0 ? undefined : all[to + 1]);
    this.show();
  }

  private async start(
    name: string,
    args: readonly string[],
    to: string | undefined,
  ): Promise<void> {
    const command = Object.hasOwn(COMMANDS, name) ? COMMANDS[name] : undefined;
    if (!command) {
      this.send(`${name}: there is no such command. Write help to see those there are.\n`);
      this.code = 127;
      return;
    }
    const stop = new AbortController();
    let kept = '';
    this.stop = stop;
    this.name = name;
    this.keys = [];
    const running: Running = {
      args,
      disk: this.disk,
      signal: stop.signal,
      history: this.line.history,
      write: (text) => {
        if (to === undefined) this.send(text);
        else kept += text;
      },
      size: () => this.size,
      folder: () => this.folder_,
      go: (folder) => {
        this.folder_ = folder;
        this.tell();
      },
      key: () =>
        new Promise((resolve) => {
          const next = this.keys.shift();
          if (next === undefined) this.waiting = resolve;
          else resolve(next);
        }),
    };
    try {
      this.code = (await command(running)) ?? 0;
      if (to !== undefined && this.disk)
        await this.disk.write(pathOf(to, this.folder_, this.disk.home), kept);
    } catch (error) {
      this.code = stop.signal.aborted ? INTERRUPTED : 1;
      this.send(
        stop.signal.aborted
          ? '\n'
          : `${name}: ${error instanceof Error ? error.message : String(error)}\n`,
      );
    } finally {
      this.name = null;
      this.stop = null;
      this.waiting = null;
    }
  }
}

/** A terminal for a page. Its shell knows a few commands and works on the disk of the page. */
export function createPageTerminal(
  disk?: ShellDisk,
  host: Partial<Pick<TerminalPort, 'copy' | 'link'>> = {},
): TerminalPort {
  return {
    open: (options) => new PageShell(options, disk),
    copy: host.copy ?? (() => undefined),
    link: host.link ?? (() => undefined),
    run: (lines, input, signal) => runLines(lines, input, disk, signal),
    ...(disk ? { home: disk.home } : {}),
  };
}
