/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { chosenBlocks, isCaret } from '../text/choice.js';
import { insertBlocks, insertText, removeChosen } from '../text/edit.js';
import { writePlain, type NameOf } from '../text/markdown.js';
import { restyle } from '../text/style.js';
import { withMark } from '../text/runs.js';
import type { Block, Draft } from '../text/types.js';
import type { Writer } from '../text/writer.js';
import { isLink } from '../library/read.js';

/** What was copied last with its look; the clipboard of the system has the letters of it. */
let copied: { readonly text: string; readonly blocks: readonly Block[] } | null = null;

const same = (text: string): string => text.replaceAll('\r\n', '\n').trimEnd();

export function copy(
  writer: Writer,
  nameOf: NameOf,
  write: (text: string) => void,
  cut = false,
): boolean {
  const { draft } = writer.state();
  if (isCaret(draft.choice)) return false;
  const blocks = chosenBlocks(draft);
  const [first] = blocks;
  // A part of one line is only its letters: the line it goes to gives them their place.
  const text =
    blocks.length === 1 && first?.type === 'text'
      ? first.runs.map((run) => run.text).join('')
      : writePlain(blocks, nameOf);
  copied = { text, blocks };
  write(text);
  if (cut) writer.act(removeChosen);
  return true;
}

/** Puts in what the clipboard has: with its look when it was copied here, a link over a choice. */
export function pasteInto(draft: Draft, text: string): Draft {
  if (copied && same(copied.text) === same(text)) return insertBlocks(draft, copied.blocks);
  const link = text.trim();
  if (!isLink(link)) return insertText(draft, text);
  if (!isCaret(draft.choice)) return restyle(draft, (marks) => withMark(marks, 'link', link));
  const next = restyle(draft, (marks) => withMark(marks, 'link', link));
  return insertText(next, link);
}
