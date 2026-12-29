/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { HostKeyEvent } from '@kgx/host';
import { caret, isCaret, rangeOf, stepFrom, textBlocksIn, type Step } from '../text/choice.js';
import { breakLine, erase, insertText } from '../text/edit.js';
import { withMark } from '../text/runs.js';
import {
  autolink,
  check,
  chosenKind,
  chosenMarks,
  indent,
  restyle,
  setKind,
  toggle,
  toggleQuote,
} from '../text/style.js';
import { isList, type Draft, type Kind, type Spot } from '../text/types.js';
import type { Writer } from '../text/writer.js';

const KINDS: Readonly<Record<string, Kind>> = {
  t: 'title',
  h: 'heading',
  j: 'subheading',
  b: 'body',
  m: 'mono',
  l: 'check',
  // With Shift some keyboards tell the sign above a figure.
  '7': 'bullet',
  '&': 'bullet',
  '8': 'dash',
  '*': 'dash',
  '9': 'number',
  '(': 'number',
};

const MARKS = { b: 'bold', i: 'italic', u: 'underline' } as const;
const isMark = (key: string): key is keyof typeof MARKS => key in MARKS;

export const highlight = (draft: Draft): Draft => {
  const on = chosenMarks(draft).highlight !== undefined;
  return restyle(draft, (marks) => withMark(marks, 'highlight', on ? undefined : 'gold'));
};

export interface KeyContext {
  readonly writer: Writer;
  readonly readOnly: boolean;
  /** Done items go below the others. */
  readonly sorted: boolean;
  /** The place a line of the screen up or down. */
  readonly beside: (by: -1 | 1) => Spot | null;
  /** The first or the last place of the line of the screen. */
  readonly edge: (by: -1 | 1) => Spot | null;
  readonly copy: (cut: boolean) => void;
  readonly paste: () => boolean;
  /** Out of a table or a file that is chosen, into its cells. */
  readonly leave: () => void;
}

const ARROWS: Readonly<Record<string, -1 | 1>> = {
  ArrowLeft: -1,
  ArrowUp: -1,
  Home: -1,
  ArrowRight: 1,
  ArrowDown: 1,
  End: 1,
};

function arrow(event: HostKeyEvent, by: -1 | 1, context: KeyContext): void {
  const { writer, beside, edge } = context;
  const { draft } = writer.state();
  const { choice, blocks } = draft;
  const command = event.metaKey || event.ctrlKey;
  const upright = event.key === 'ArrowUp' || event.key === 'ArrowDown';
  const step = (how: Step): Spot => stepFrom(blocks, choice.head, how, by);
  let to: Spot;
  if (event.key === 'Home' || event.key === 'End') {
    to = command ? step('all') : (edge(by) ?? step('block'));
  } else if (upright) {
    to = command ? step('all') : event.altKey ? step('block') : (beside(by) ?? step('all'));
  } else if (command) to = edge(by) ?? step('block');
  else if (event.altKey) to = step('word');
  else if (!event.shiftKey && !isCaret(choice)) {
    // Without Shift an arrow goes to the end of what was chosen.
    const range = rangeOf(draft);
    to = by < 0 ? range.from : range.to;
  } else to = step('letter');
  writer.choose(event.shiftKey ? { anchor: choice.anchor, head: to } : caret(to));
}

function command(event: HostKeyEvent, context: KeyContext): boolean {
  const { writer, readOnly, sorted } = context;
  const key = event.key.toLowerCase();
  const act = (change: (draft: Draft) => Draft): boolean => {
    if (!readOnly) writer.act(change);
    return true;
  };
  if (event.altKey) return false;
  if (key === 'z') {
    if (readOnly) return true;
    if (event.shiftKey) writer.redo();
    else writer.undo();
    return true;
  }
  if (event.shiftKey) {
    const kind = KINDS[key];
    if (kind) return act((draft) => setKind(draft, kind));
    if (key === 'x') return act((draft) => toggle(draft, 'strike'));
    if (key === 'e') return act(highlight);
    if (key === 'u') {
      return act((draft) =>
        check(
          draft,
          textBlocksIn(draft).map(({ id }) => id),
          sorted,
        ),
      );
    }
    return false;
  }
  if (isMark(key)) return act((draft) => toggle(draft, MARKS[key]));
  switch (key) {
    case 'a': {
      const { blocks, choice } = writer.state().draft;
      const anchor = stepFrom(blocks, choice.head, 'all', -1);
      writer.choose({ anchor, head: stepFrom(blocks, choice.head, 'all', 1) });
      return true;
    }
    case 'c':
      context.copy(false);
      return true;
    case 'x':
      context.copy(!readOnly);
      return true;
    case 'v':
      return readOnly || context.paste();
    case ']':
      return act((draft) => indent(draft, 1));
    case '[':
      return act((draft) => indent(draft, -1));
    case "'":
      return act(toggleQuote);
    default:
      return false;
  }
}

/** Does what a key stands for in a text. Tells whether it stood for anything. */
export function pressKey(event: HostKeyEvent, context: KeyContext): boolean {
  const { writer, readOnly } = context;
  const { key } = event;
  const by = ARROWS[key];
  if (by !== undefined) {
    arrow(event, by, context);
    return true;
  }
  const modified = event.metaKey || event.ctrlKey;
  if (key === 'Backspace' || key === 'Delete') {
    const step: Step = modified ? 'block' : event.altKey ? 'word' : 'letter';
    if (!readOnly) writer.act((draft) => erase(draft, step, key === 'Delete' ? 1 : -1), true);
    return true;
  }
  if (modified) return command(event, context);
  if (key === 'Enter') {
    if (readOnly) return true;
    writer.act((draft) => breakLine(autolink(draft) ?? draft));
    return true;
  }
  if (key === 'Tab') {
    if (readOnly) return false;
    writer.act((draft) => {
      const kind = chosenKind(draft);
      return event.shiftKey || (kind && isList(kind)) || !isCaret(draft.choice)
        ? indent(draft, event.shiftKey ? -1 : 1)
        : insertText(draft, '    ');
    });
    return true;
  }
  if (key === 'Escape') {
    context.leave();
    return true;
  }
  return false;
}
