/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { caret, indexOf, isCaret, settled } from './choice.js';
import { insertText, splice, takeBack } from './edit.js';
import { autoCloseFor, dedentPrefix, shouldAutoDedent } from './indent.js';
import { blockText } from './runs.js';
import { autoformatRich } from './style.js';
import type { Block, Choice, DocumentMode, Draft, IndentConfig } from './types.js';

export interface WriterState {
  readonly draft: Draft;
  readonly canUndo: boolean;
  readonly canRedo: boolean;
}

export interface TypeOptions {
  readonly mode: DocumentMode;
  readonly indent: IndentConfig;
  readonly autoClosePairs: boolean;
  readonly smartIndent: boolean;
}

const GROUP_MS = 1000;
const MAX_HISTORY = 300;

const initialDraft = (blocks: readonly Block[]): Draft => {
  const [first] = blocks;
  return { blocks, choice: caret({ block: first?.id ?? '', at: 0 }) };
};

/** Stateful document draft with undo/redo history and smart rich/code typing hooks. */
export class EditorWriter {
  private readonly listeners = new Set<() => void>();
  private past: Draft[] = [];
  private future: Draft[] = [];
  private typedAt = 0;
  private now: WriterState;

  constructor(
    blocks: readonly Block[],
    private readonly onChanged: (blocks: readonly Block[]) => void,
    private readonly clock: () => number = Date.now,
  ) {
    this.now = { draft: initialDraft(blocks), canUndo: false, canRedo: false };
  }

  readonly state = (): WriterState => this.now;

  readonly subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  private commit(draft: Draft, notifyBlocks = true): void {
    const prev = this.now.draft.blocks;
    this.now = {
      draft: settled(draft),
      canUndo: this.past.length > 0,
      canRedo: this.future.length > 0,
    };
    if (notifyBlocks && draft.blocks !== prev) this.onChanged(draft.blocks);
    for (const listener of this.listeners) listener();
  }

  /** Replaces entire blocks cleanly (e.g. on revert or mode conversion) while keeping history or resetting. */
  replace(blocks: readonly Block[], resetHistory = false): void {
    if (resetHistory) {
      this.past = [];
      this.future = [];
      this.typedAt = 0;
      this.commit(initialDraft(blocks), false);
      return;
    }
    this.act(() => initialDraft(blocks));
  }

  act(change: (draft: Draft) => Draft, typing = false): void {
    const { draft } = this.now;
    const next = change(draft);
    if (next === draft) return;
    if (next.blocks !== draft.blocks) {
      const at = this.clock();
      if (!typing || at - this.typedAt > GROUP_MS || this.past.length === 0) {
        this.past = [...this.past, draft].slice(-MAX_HISTORY);
      }
      this.typedAt = typing ? at : 0;
      this.future = [];
    } else if (next.choice !== draft.choice) {
      this.typedAt = 0;
    }
    this.commit(next);
  }

  choose(choice: Choice): void {
    this.act(({ blocks }) => ({ blocks, choice }));
  }

  /**
   * Applies incremental text input (supporting IME composition, dead keys, smart auto-dedent,
   * auto-closing pairs in code mode, and Markdown auto-formatting in rich mode).
   */
  type(back: number, text: string, options: TypeOptions): boolean {
    if (options.mode !== 'rich' && back === 0 && text.length === 1) {
      const ch = text;
      const { draft } = this.now;
      const idx = indexOf(draft.blocks, draft.choice.head.block);
      const block = draft.blocks[idx];
      if (isCaret(draft.choice) && block?.type === 'text') {
        const line = blockText(block);
        const pos = draft.choice.head.at;
        const before = line.slice(0, pos);
        const nextChar = line[pos] ?? '';

        // Smart skip-over when typing a closing bracket/quote that is already right after caret
        if (
          options.autoClosePairs &&
          (ch === ')' || ch === ']' || ch === '}' || ch === '"' || ch === "'" || ch === '`') &&
          nextChar === ch
        ) {
          this.choose(caret({ block: block.id, at: pos + 1 }));
          return true;
        }

        // Smart dedent when typing `}`, `]`, `)` on an all-whitespace indented line
        if (options.smartIndent && shouldAutoDedent(before, ch)) {
          const dedented = dedentPrefix(before, options.indent);
          const nextLine = dedented + ch + line.slice(pos);
          this.act(
            (current) => ({
              blocks: splice(current.blocks, idx, 1, {
                ...block,
                runs: [{ text: nextLine, marks: {} }],
              }),
              choice: caret({ block: block.id, at: dedented.length + 1 }),
            }),
            false,
          );
          return true;
        }

        // Auto-close matching pair `(`, `[`, `{`, `"`, `'`, `` ` ``
        if (options.autoClosePairs) {
          const close = autoCloseFor(ch, nextChar);
          if (close) {
            this.act((current) => {
              const inserted = insertText(current, ch + close);
              return {
                ...inserted,
                choice: caret({ block: block.id, at: pos + 1 }),
              };
            }, true);
            return true;
          }
        }
      }
    }

    this.act((draft) => {
      const from = isCaret(draft.choice) ? takeBack(draft, back) : draft;
      return text === '' ? from : insertText(from, text);
    }, true);

    if (options.mode === 'rich' && text.endsWith(' ')) {
      const formatted = autoformatRich(this.now.draft);
      if (formatted) {
        this.act(() => formatted);
        return true;
      }
    }
    return false;
  }

  undo(): void {
    const prev = this.past.at(-1);
    if (!prev) return;
    this.past = this.past.slice(0, -1);
    this.future = [...this.future, this.now.draft];
    this.typedAt = 0;
    this.commit(prev);
  }

  redo(): void {
    const next = this.future.at(-1);
    if (!next) return;
    this.future = this.future.slice(0, -1);
    this.past = [...this.past, this.now.draft];
    this.typedAt = 0;
    this.commit(next);
  }
}
