/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { createValue } from '@kgx/desktop';
import type { StickiesSession, StickyWindow } from '@kgx/desktop/programs';
import type { ClientWindowState } from '@kgx/spaces';
import type { IpcService, Plain } from '@kgx/yuzu-host';
import type { ShownWindow } from '@kgx/yuzu-host/program';
import { fields } from '../services/bus.js';
import { appIdOf } from './names.js';

/**
 * Wayland has no words for a window that stays in front or lies in a row with others. The program
 * says it to the shell beside, and names its windows by their titles: no two of them are the same.
 */
const TOPIC = 'yuzu.stickies.v1';
const SHELL = 'shell';
const MOST = 1000;
export const STICKIES = appIdOf('stickies');

export type PaperHint = Pick<StickyWindow, 'title' | 'above' | 'row'>;

const whole = (value: unknown): value is number =>
  typeof value === 'number' && Number.isSafeInteger(value) && value >= 0;

function readHints(data: unknown): ReadonlyMap<string, PaperHint> {
  const list: readonly unknown[] = Array.isArray(data) ? data.slice(0, MOST) : [];
  const hints = new Map<string, PaperHint>();
  for (const one of list) {
    const { title, above, row } = fields(one);
    if (typeof title !== 'string') continue;
    const { turn, at } = fields(row);
    hints.set(title, {
      title,
      above: above === true,
      ...(whole(turn) && whole(at) ? { row: { turn, at } } : {}),
    });
  }
  return hints;
}

/**
 * What the notes ask of their windows, laid over them in the shell. No other program is listened to.
 */
export function createPapers(ipc: Pick<IpcService, 'on'>) {
  const hints = createValue<ReadonlyMap<string, PaperHint>>(new Map());
  const stop = ipc.on(TOPIC, ({ from, data }) => {
    if (from === STICKIES) hints.set(() => readHints(data));
  });
  /** A window that has just got another title is as it was until the program has told of it. */
  const last = new Map<number, PaperHint>();
  return {
    subscribe: hints.subscribe,
    state: hints.state,
    stop,
    of(window: ClientWindowState): ClientWindowState {
      const hint = hints.state().get(window.title ?? '') ?? last.get(window.id);
      if (hint) last.set(window.id, hint);
      return {
        ...window,
        wantsFrame: false,
        note: true,
        ...(hint?.above ? { above: true } : {}),
        ...(hint?.row ? { row: hint.row } : {}),
      };
    },
    /** Forgets the windows that are gone. */
    keep(windows: readonly ClientWindowState[]): void {
      const there = new Set(windows.map(({ id }) => id));
      for (const id of last.keys()) if (!there.has(id)) last.delete(id);
    },
  };
}
export type Papers = ReturnType<typeof createPapers>;

interface Open {
  readonly window: ShownWindow;
  readonly title: string;
}

export interface NoteWindowsOptions {
  readonly session: StickiesSession;
  readonly ipc: Pick<IpcService, 'send'>;
  readonly open: (note: StickyWindow) => ShownWindow;
  readonly report: (error: unknown) => void;
}

/** The windows of the program: those that there are become those that there should be. */
export class NoteWindows {
  private readonly notes = new Map<string, Open>();
  private readonly panels = new Map<string, ShownWindow>();
  private busy = false;
  private told = '';

  constructor(private readonly options: NoteWindowsOptions) {}

  private readonly follow = (): void => {
    if (this.busy) return;
    this.busy = true;
    const { session, open, report } = this.options;
    const wanted = new Map(session.windows().map((one) => [one.id, one]));
    for (const [id, { window, title }] of this.notes) {
      const want = wanted.get(id);
      if (!want) {
        this.notes.delete(id);
        window.close();
      } else if (want.title !== title) {
        this.notes.set(id, { window, title: want.title });
        window.host.window.setTitle(want.title).catch(report);
      }
    }
    for (const want of wanted.values()) {
      if (this.notes.has(want.id)) continue;
      const window = open(want);
      this.notes.set(want.id, { window, title: want.title });
      // The person has closed it by the shell: the note waits for the next time.
      window.onClose(() => {
        if (this.notes.get(want.id)?.window !== window) return;
        this.notes.delete(want.id);
        session.away(want.id);
      });
    }
    this.busy = false;
    this.tell();
  };

  private tell(): void {
    const { session, ipc, report } = this.options;
    const hints: Plain = [
      ...[...this.panels.keys()].map((title) => ({ title, above: true })),
      ...session
        .windows()
        .map(({ title, above, row }) => ({ title, above, ...(row ? { row: { ...row } } : {}) })),
    ];
    const text = JSON.stringify(hints);
    if (text === this.told) return;
    this.told = text;
    ipc.send(SHELL, TOPIC, hints).catch(report);
  }

  /** Shows a small window beside the notes, or the one that is there. */
  panel(title: string, open: () => ShownWindow): void {
    const there = this.panels.get(title);
    if (there) return there.focus();
    const window = open();
    this.panels.set(title, window);
    window.onClose(() => {
      this.panels.delete(title);
      this.tell();
    });
    this.tell();
  }

  /** Brings the notes in front of what the person has opened since. */
  focus(): void {
    for (const { window } of this.notes.values()) window.focus();
  }

  start(): () => void {
    const { session } = this.options;
    const stops = [session.store.subscribe(this.follow), session.view.subscribe(this.follow)];
    return () => stops.forEach((stop) => stop());
  }
}
