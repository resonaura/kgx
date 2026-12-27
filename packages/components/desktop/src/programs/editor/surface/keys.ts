/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { HostKeyEvent } from '@kgx/host';
import { insertMarkdownLink, wrapMarkdownSelection } from '../markdown/patch.js';
import { caret, indexOf, isCaret, rangeOf, stepFrom, type Step } from '../model/choice.js';
import {
  breakCodeLine,
  breakLine,
  commentCodeLines,
  duplicateLines,
  erase,
  indentCodeLines,
  insertText,
  moveLines,
  smartBackspace,
} from '../model/edit.js';
import { leadingWhitespace } from '../model/indent.js';
import { blockText, withMark } from '../model/runs.js';
import {
  chosenKind,
  chosenMarks,
  indentRich,
  restyle,
  setKind,
  toggleMark,
  toggleQuote,
} from '../model/style.js';
import {
  isList,
  type BlockKind,
  type DocumentMode,
  type Draft,
  type IndentConfig,
  type Spot,
} from '../model/types.js';
import type { EditorWriter } from '../model/writer.js';

export interface SurfaceKeyContext {
  readonly writer: EditorWriter;
  readonly mode: DocumentMode;
  readonly language?: string;
  readonly indent: IndentConfig;
  readonly smartIndent: boolean;
  readonly autoClosePairs: boolean;
  readonly readOnly: boolean;
  readonly beside: (by: -1 | 1) => Spot | null;
  readonly edge: (by: -1 | 1) => Spot | null;
  readonly copy: (cut: boolean) => void;
  readonly paste: () => boolean;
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

const RICH_KINDS: Readonly<Record<string, BlockKind>> = {
  '0': 'body',
  '1': 'title',
  '2': 'heading',
  '3': 'subheading',
  '4': 'h3',
  '7': 'bullet',
  '&': 'bullet',
  '8': 'dash',
  '*': 'dash',
  '9': 'number',
  '(': 'number',
  l: 'check',
  m: 'mono',
};

const toggleHighlight = (draft: Draft): Draft => {
  const on = chosenMarks(draft).highlight !== undefined;
  return restyle(draft, (marks) => withMark(marks, 'highlight', on ? undefined : 'gold'));
};

function handleArrow(event: HostKeyEvent, by: -1 | 1, ctx: SurfaceKeyContext): void {
  const { writer, beside, edge, mode, readOnly } = ctx;
  const { draft } = writer.state();
  const { choice, blocks } = draft;
  const command = event.metaKey || event.ctrlKey;
  const upright = event.key === 'ArrowUp' || event.key === 'ArrowDown';

  // Alt+Up / Alt+Down moves active or selected lines in code/plain mode
  if (upright && event.altKey && !command && !event.shiftKey && mode !== 'rich' && !readOnly) {
    writer.act((now) => moveLines(now, by));
    return;
  }

  const step = (how: Step): Spot => stepFrom(blocks, choice.head, how, by);
  let to: Spot;

  if (event.key === 'Home' || (event.key === 'ArrowLeft' && command)) {
    if (command && event.key === 'Home') {
      to = step('all');
    } else if (mode !== 'rich') {
      // Smart Home: toggles between first non-whitespace char and column 0
      const idx = indexOf(blocks, choice.head.block);
      const block = blocks[idx];
      const leadLen = block ? leadingWhitespace(blockText(block)).length : 0;
      const targetAt = choice.head.at === leadLen ? 0 : leadLen;
      to = { block: choice.head.block, at: targetAt };
    } else {
      to = edge(-1) ?? step('block');
    }
  } else if (event.key === 'End') {
    to = command ? step('all') : (edge(1) ?? step('block'));
  } else if (upright) {
    to = command ? step('all') : event.altKey ? step('block') : (beside(by) ?? step('all'));
  } else if (command) {
    to = edge(by) ?? step('block');
  } else if (event.altKey) {
    to = step('word');
  } else if (!event.shiftKey && !isCaret(choice)) {
    const range = rangeOf(draft);
    to = by < 0 ? range.from : range.to;
  } else {
    to = step('letter');
  }
  writer.choose(event.shiftKey ? { anchor: choice.anchor, head: to } : caret(to));
}

function handleCommand(event: HostKeyEvent, ctx: SurfaceKeyContext): boolean {
  const { writer, mode, language, indent, readOnly } = ctx;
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

  // Code & Markdown shortcuts
  if (mode !== 'rich') {
    if (key === '/' && !event.shiftKey) return act((draft) => commentCodeLines(draft, language));
    if (key === 'd' && event.shiftKey) return act(duplicateLines);
    if (key === ']') return act((draft) => indentCodeLines(draft, indent, 1));
    if (key === '[') return act((draft) => indentCodeLines(draft, indent, -1));
    if (language === 'markdown') {
      if (event.shiftKey) {
        if (key === 'x') return act((draft) => wrapMarkdownSelection(draft, '~~'));
        if (key === 'e') return act((draft) => wrapMarkdownSelection(draft, '=='));
      } else {
        if (key === 'b') return act((draft) => wrapMarkdownSelection(draft, '**'));
        if (key === 'i') return act((draft) => wrapMarkdownSelection(draft, '*'));
        if (key === 'e') return act((draft) => wrapMarkdownSelection(draft, '`'));
        if (key === 'k') return act((draft) => insertMarkdownLink(draft));
      }
    }
  } else {
    // Rich formatting shortcuts
    if (event.shiftKey) {
      const kind = RICH_KINDS[key];
      if (kind) return act((draft) => setKind(draft, kind));
      if (key === 'x') return act((draft) => toggleMark(draft, 'strike'));
      if (key === 'e') return act(toggleHighlight);
      return false;
    }
    if (key === 'b') return act((draft) => toggleMark(draft, 'bold'));
    if (key === 'i') return act((draft) => toggleMark(draft, 'italic'));
    if (key === 'u') return act((draft) => toggleMark(draft, 'underline'));
    if (key === 'e') return act((draft) => toggleMark(draft, 'code'));
    if (key === ']') return act((draft) => indentRich(draft, 1));
    if (key === '[') return act((draft) => indentRich(draft, -1));
    if (key === "'") return act(toggleQuote);
  }

  if (event.shiftKey) return false;
  switch (key) {
    case 'a': {
      const { blocks, choice } = writer.state().draft;
      writer.choose({
        anchor: stepFrom(blocks, choice.head, 'all', -1),
        head: stepFrom(blocks, choice.head, 'all', 1),
      });
      return true;
    }
    case 'c':
      ctx.copy(false);
      return true;
    case 'x':
      ctx.copy(!readOnly);
      return true;
    case 'v':
      return readOnly || ctx.paste();
    default:
      return false;
  }
}

/** Handles keyboard navigation, smart indentation, formatting and clipboard shortcuts. */
export function pressSurfaceKey(event: HostKeyEvent, ctx: SurfaceKeyContext): boolean {
  const { writer, mode, language, indent, smartIndent, autoClosePairs, readOnly } = ctx;
  const { key } = event;
  const by = ARROWS[key];
  if (by !== undefined) {
    handleArrow(event, by, ctx);
    return true;
  }
  const modified = event.metaKey || event.ctrlKey;
  if (key === 'Backspace' || key === 'Delete') {
    if (readOnly) return true;
    if (key === 'Backspace' && !modified && !event.altKey && mode !== 'rich') {
      writer.act((draft) => smartBackspace(draft, indent, autoClosePairs), true);
    } else {
      const step: Step = modified ? 'block' : event.altKey ? 'word' : 'letter';
      writer.act((draft) => erase(draft, step, key === 'Delete' ? 1 : -1), true);
    }
    return true;
  }
  if (modified) return handleCommand(event, ctx);

  if (key === 'Enter') {
    if (readOnly) return true;
    if (mode === 'rich') writer.act(breakLine);
    else writer.act((draft) => breakCodeLine(draft, indent, language, smartIndent));
    return true;
  }

  if (key === 'Tab') {
    if (readOnly) return false;
    if (mode !== 'rich') {
      writer.act((draft) => indentCodeLines(draft, indent, event.shiftKey ? -1 : 1));
    } else {
      writer.act((draft) => {
        const kind = chosenKind(draft);
        return event.shiftKey || (kind && isList(kind)) || !isCaret(draft.choice)
          ? indentRich(draft, event.shiftKey ? -1 : 1)
          : insertText(draft, '    ');
      });
    }
    return true;
  }

  if (key === 'Escape') {
    ctx.leave();
    return true;
  }
  return false;
}
