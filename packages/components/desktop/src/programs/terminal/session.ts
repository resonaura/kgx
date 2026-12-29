/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { Screen, type ConsoleHandle, type CursorShape } from '@kgx/console';
import type { StorePort } from '../../core/ports.js';
import { createValue, type Value } from '../../core/value.js';
import { COLOURS, paletteOf, type Colours } from './colours.js';
import type { Pty, PtyEnd, TerminalPort } from './port.js';
import { inEnglish, type Tell } from '../../locale/phrase.js';

export const GROUNDS = ['vibrancy', 'glass', 'solid'] as const;
export type Ground = (typeof GROUNDS)[number];

export interface TerminalWishes {
  readonly colours: Colours;
  /** What is behind the letters: what lies under the window, frosted or as glass, or nothing. */
  readonly ground: Ground;
  /** How much of the colour covers it, from 0 to 1. */
  readonly cover: number;
  /** Of the letters. */
  readonly size: number;
  readonly caret: CursorShape;
  /** Lines that are kept after they left the screen. New tabs have as many. */
  readonly history: number;
  readonly boldBright: boolean;
  /** Alt sends Escape; by the habit of the keyboard where it is left out. */
  readonly altIsMeta?: boolean;
  /** Asks before something that runs is ended with its tab. */
  readonly confirm: boolean;
  /** A tab goes when its shell ends well. */
  readonly closeAtEnd: boolean;
}

const FIRST: TerminalWishes = {
  colours: 'desktop',
  ground: 'vibrancy',
  cover: 0.4,
  size: 13,
  caret: 'block',
  history: 10_000,
  boldBright: true,
  confirm: true,
  closeAtEnd: true,
};
export const CARETS: readonly CursorShape[] = ['block', 'bar', 'underline'];
export const HISTORIES = [1000, 10_000, 100_000] as const;
const SIZES = { min: 8, max: 32 } as const;

function read(text: string | null): TerminalWishes {
  if (text === null) return FIRST;
  let saved: unknown;
  try {
    saved = JSON.parse(text);
  } catch {
    // What cannot be read is as if nothing was kept.
    return FIRST;
  }
  if (typeof saved !== 'object' || saved === null) return FIRST;
  const from: Readonly<Record<string, unknown>> = Object.fromEntries(Object.entries(saved));
  const yes = (key: 'boldBright' | 'confirm' | 'closeAtEnd'): boolean => {
    const value = from[key];
    return typeof value === 'boolean' ? value : FIRST[key];
  };
  const { size, altIsMeta, cover } = from;
  return {
    colours: COLOURS.find(({ value }) => value === from.colours)?.value ?? FIRST.colours,
    ground: GROUNDS.find((ground) => ground === from.ground) ?? FIRST.ground,
    cover: typeof cover === 'number' && cover >= 0 && cover <= 1 ? cover : FIRST.cover,
    size:
      typeof size === 'number' && size >= SIZES.min && size <= SIZES.max
        ? Math.round(size)
        : FIRST.size,
    caret: CARETS.find((caret) => caret === from.caret) ?? FIRST.caret,
    history: HISTORIES.find((count) => count === from.history) ?? FIRST.history,
    boldBright: yes('boldBright'),
    confirm: yes('confirm'),
    closeAtEnd: yes('closeAtEnd'),
    ...(typeof altIsMeta === 'boolean' ? { altIsMeta } : {}),
  };
}

export interface TabState {
  /** What the program calls itself. */
  readonly title: string;
  readonly folder?: string;
  readonly end?: PtyEnd;
  /** Something rang in it while it was not looked at. */
  readonly rang: boolean;
}

/** A shell with its screen. */
export class Tab {
  readonly screen: Screen;
  readonly state: Value<TabState> = createValue<TabState>({ title: '', rang: false });
  private pty: Pty;

  constructor(
    readonly id: number,
    private readonly port: TerminalPort,
    wishes: TerminalWishes,
    private readonly start: { readonly folder?: string; readonly command?: readonly string[] },
    private readonly onEnd: (tab: Tab, end: PtyEnd) => void,
    private readonly tell: Tell,
  ) {
    this.screen = new Screen({
      palette: paletteOf(wishes.colours, true),
      history: wishes.history,
      onData: (data) => {
        if (this.state.state().end === undefined) this.pty.write(data);
        else if (data === '\r') this.again();
      },
      onResize: (cols, rows) => this.pty.resize(cols, rows),
      onTitle: (title) => this.set({ title }),
      onFolder: (folder) => this.set({ folder }),
      onBell: () => this.set({ rang: true }),
      onCopy: (text) => port.copy(text),
    });
    this.pty = this.run(start.folder);
  }

  seen(): void {
    if (this.state.state().rang) this.set({ rang: false });
  }

  /** What would be lost with this tab, or null. */
  async busy(): Promise<string | null> {
    if (this.state.state().end !== undefined) return null;
    return (await this.pty.busy?.()) ?? null;
  }

  async folder(): Promise<string | undefined> {
    const known = this.state.state().folder;
    if (known !== undefined || this.state.state().end !== undefined) return known;
    return (await this.pty.folder?.()) ?? undefined;
  }

  dispose(): void {
    if (this.state.state().end === undefined) this.pty.end();
    this.screen.dispose();
  }

  private set(next: Partial<TabState>): void {
    this.state.set((was) => ({ ...was, ...next }));
  }

  private again(): void {
    const { end: _end, ...rest } = this.state.state();
    this.state.set(() => rest);
    void this.screen.write('\x1bc');
    this.pty = this.run(rest.folder ?? this.start.folder);
  }

  private run(folder: string | undefined): Pty {
    const { cols, rows } = this.screen.term;
    const { command } = this.start;
    const pty = this.port.open({
      cols,
      rows,
      onData: (data) => void this.screen.write(data),
      ...(folder === undefined ? {} : { folder }),
      ...(command ? { command } : {}),
    });
    pty.done.then(
      (end) => this.ended(end),
      (error: unknown) => {
        void this.screen.write(`${error instanceof Error ? error.message : String(error)}\r\n`);
        this.ended({ code: 127 });
      },
    );
    return pty;
  }

  private ended(end: PtyEnd): void {
    this.set({ end });
    const words =
      end.signal === undefined
        ? this.tell('Ended with code {code}. Press Return to start again.', { code: end.code })
        : this.tell('Ended by {signal}. Press Return to start again.', { signal: end.signal });
    // Programs that end badly leave the screen as it was: its modes are given back first.
    const back = '\x1b[?1049l\x1b[?1000;1002;1003;1004;1006;2004l\x1b[?25h\x1b[0m';
    void this.screen.write(`${back}\r\n\x1b[2m[${words}]\x1b[0m`);
    this.onEnd(this, end);
  }
}

export interface TabsState {
  readonly tabs: readonly Tab[];
  readonly active: number;
}

/** The tabs of one window. They live as long as the window, whoever shows them. */
export class TerminalWindow {
  readonly state: Value<TabsState> = createValue<TabsState>({ tabs: [], active: 0 });
  /** What the menus ask of the window while it is shown. */
  view: {
    readonly console: () => ConsoleHandle | null;
    readonly show: (what: Shown) => void;
    /** Ends the tab that is shown, and asks first when something runs in it. */
    readonly close: () => void;
  } | null = null;
  /** Closes the window itself. */
  onEmpty: () => void = () => undefined;

  constructor(readonly session: TerminalSession) {}

  get active(): Tab | undefined {
    const { tabs, active } = this.state.state();
    return tabs.find(({ id }) => id === active);
  }

  add(start: { readonly folder?: string; readonly command?: readonly string[] } = {}): Tab {
    const { port, wishes } = this.session;
    const tab = new Tab(
      this.session.nextId(),
      port,
      wishes.state(),
      start,
      (ended, { code }) => {
        if (code === 0 && wishes.state().closeAtEnd) this.remove(ended.id);
      },
      (text, values) => this.session.tell(text, values),
    );
    this.state.set(({ tabs, active }) => {
      const at = tabs.findIndex(({ id }) => id === active) + 1;
      return { tabs: tabs.toSpliced(at || tabs.length, 0, tab), active: tab.id };
    });
    return tab;
  }

  /** A new tab begins in the folder of the one before it. */
  async addBeside(): Promise<void> {
    const folder = await this.active?.folder();
    this.add(folder === undefined ? {} : { folder });
  }

  choose(id: number): void {
    this.state.set((was) => (was.active === id ? was : { ...was, active: id }));
    this.active?.seen();
  }

  step(by: number): void {
    const { tabs, active } = this.state.state();
    const at = tabs.findIndex(({ id }) => id === active);
    const next = tabs[(at + by + tabs.length) % tabs.length];
    if (next) this.choose(next.id);
  }

  /** Puts the tab in the place of another one. */
  move(id: number, by: number): void {
    this.state.set((was) => {
      const at = was.tabs.findIndex((tab) => tab.id === id);
      const tab = was.tabs[at];
      const to = at + by;
      if (!tab || to < 0 || to >= was.tabs.length) return was;
      return { ...was, tabs: was.tabs.toSpliced(at, 1).toSpliced(to, 0, tab) };
    });
  }

  remove(id: number): void {
    const { tabs, active } = this.state.state();
    const at = tabs.findIndex((tab) => tab.id === id);
    const tab = tabs[at];
    if (!tab) return;
    const left = tabs.toSpliced(at, 1);
    const next = left[Math.min(at, left.length - 1)];
    this.state.set(() => ({ tabs: left, active: active === id ? (next?.id ?? 0) : active }));
    tab.dispose();
    if (left.length === 0) this.onEmpty();
  }

  /** What runs in these tabs, or in all of them. */
  async busy(ids?: readonly number[]): Promise<readonly string[]> {
    const { tabs } = this.state.state();
    const asked = tabs.filter(({ id }) => ids?.includes(id) ?? true);
    return (await Promise.all(asked.map((tab) => tab.busy()))).filter((name) => name !== null);
  }

  dispose(): void {
    const { tabs } = this.state.state();
    this.state.set(() => ({ tabs: [], active: 0 }));
    for (const tab of tabs) tab.dispose();
  }
}

export type Shown = 'settings' | 'search';

/** What all windows of the terminal share. */
export class TerminalSession {
  readonly wishes: Value<TerminalWishes>;
  /** The window that was used last. */
  readonly used: Value<TerminalWindow | null> = createValue<TerminalWindow | null>(null);
  /** Where the next window begins, when it was asked for from a folder. */
  folder: string | undefined;
  /** The language of the person, which the window tells. */
  tell: Tell = inEnglish;
  private last = 0;

  constructor(
    readonly port: TerminalPort,
    store?: StorePort,
  ) {
    this.wishes = createValue(read(store?.load() ?? null));
    if (store) this.wishes.subscribe(() => store.save(JSON.stringify(this.wishes.state())));
  }

  get front(): TerminalWindow | null {
    return this.used.state();
  }

  set front(window: TerminalWindow | null) {
    if (window !== this.front) this.used.set(() => window);
  }

  change(next: Partial<TerminalWishes>): void {
    this.wishes.set((was) => ({ ...was, ...next }));
  }

  /** Bigger or smaller letters, and with 0 those of the beginning. */
  zoom(by: -1 | 0 | 1): void {
    const { size } = this.wishes.state();
    this.change({
      size: by === 0 ? FIRST.size : Math.min(SIZES.max, Math.max(SIZES.min, size + by)),
    });
  }

  nextId(): number {
    this.last += 1;
    return this.last;
  }
}
