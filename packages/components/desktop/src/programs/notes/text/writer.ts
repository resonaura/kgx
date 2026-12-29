/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { caret, isCaret, settled } from './choice.js';
import { autoformat, autolink } from './style.js';
import { insertText, takeBack } from './edit.js';
import type { Block, Choice, Draft } from './types.js';

export interface WriterState {
  readonly draft: Draft;
  readonly canUndo: boolean;
  readonly canRedo: boolean;
}

/** Letters that follow each other within this time are undone together. */
const TOGETHER = 1200;
const MOST_STEPS = 200;

const start = (blocks: readonly Block[]): Draft => {
  const last = blocks.at(-1);
  const at = last?.type === 'text' ? last.runs.reduce((sum, { text }) => sum + text.length, 0) : 1;
  return { blocks, choice: caret({ block: last?.id ?? '', at }) };
};

/** The note that is being written: its text, what is chosen, and the steps back and forth. */
export class Writer {
  private readonly listeners = new Set<() => void>();
  private past: Draft[] = [];
  private future: Draft[] = [];
  private typed = 0;
  private now: WriterState;

  constructor(
    blocks: readonly Block[],
    private readonly changed: (blocks: readonly Block[]) => void,
    private readonly clock: () => number = Date.now,
  ) {
    this.now = { draft: start(blocks), canUndo: false, canRedo: false };
  }

  readonly state = (): WriterState => this.now;
  readonly subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  private set(draft: Draft): void {
    const before = this.now.draft.blocks;
    this.now = {
      draft: settled(draft),
      canUndo: this.past.length > 0,
      canRedo: this.future.length > 0,
    };
    if (draft.blocks !== before) this.changed(draft.blocks);
    for (const listener of this.listeners) listener();
  }

  /** Does something to the text that can be undone, or moves what is chosen. */
  act(change: (draft: Draft) => Draft, typing = false): void {
    const { draft } = this.now;
    const next = change(draft);
    if (next === draft) return;
    if (next.blocks !== draft.blocks) {
      const at = this.clock();
      if (!typing || at - this.typed > TOGETHER || this.past.length === 0) {
        this.past = [...this.past, draft].slice(-MOST_STEPS);
      }
      this.typed = typing ? at : 0;
      this.future = [];
    } else if (next.choice !== draft.choice) this.typed = 0;
    this.set(next);
  }

  choose(choice: Choice): void {
    this.act(({ blocks }) => ({ blocks, choice }));
  }

  /**
   * Takes what a field of the system has: so many letters back, then new ones. That covers
   * accents, corrected words and languages that are composed. Tells whether a line changed its kind.
   */
  type(back: number, text: string): boolean {
    this.act((draft) => {
      const from = isCaret(draft.choice) ? takeBack(draft, back) : draft;
      return text === '' ? from : insertText(from, text);
    }, true);
    if (!text.endsWith(' ')) return false;
    const linked = autolink(this.now.draft);
    if (linked) this.act(() => linked);
    const formatted = autoformat(this.now.draft);
    if (formatted) this.act(() => formatted);
    return formatted !== null;
  }

  undo(): void {
    const before = this.past.at(-1);
    if (!before) return;
    this.past = this.past.slice(0, -1);
    this.future = [...this.future, this.now.draft];
    this.typed = 0;
    this.set(before);
  }

  redo(): void {
    const after = this.future.at(-1);
    if (!after) return;
    this.future = this.future.slice(0, -1);
    this.past = [...this.past, this.now.draft];
    this.typed = 0;
    this.set(after);
  }
}
