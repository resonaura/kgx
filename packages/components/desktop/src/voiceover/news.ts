/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { AccessNode } from '@kgx/host';
import { wordsOf } from './read/walk.js';
import { signWords } from './speak/text.js';
import type { Words } from './speak/words.js';
import type { Level } from './settings.js';

export interface News {
  readonly text: string;
  /** It ends what is said now. */
  readonly now: boolean;
}

/** Listens to the parts of the screen that tell of changes by themselves. */
export class NewsDesk {
  private known: Map<string, string> | null = null;

  /** What is new since the last time. The first time everything is known already. */
  read(root: AccessNode, level: Level): readonly News[] {
    const found = new Map<string, string>();
    const news: News[] = [];
    const walk = (node: AccessNode): void => {
      if (node.live === undefined) {
        node.children.forEach(walk);
        return;
      }
      const text = wordsOf(node) || (node.label ?? '');
      found.set(node.id, text);
      if (!this.known || text === '' || this.known.get(node.id) === text) return;
      if (node.live === 'assertive' || level !== 'low') {
        news.push({ text, now: node.live === 'assertive' });
      }
    };
    walk(root);
    this.known = found;
    return news;
  }

  forget(): void {
    this.known = null;
  }
}

/** What the person hears of their own writing: its words, and its letters where they want them. */
export function typedWords(was: string, now: string, level: Level, t: Words): string | null {
  if (level === 'low' || was === now) return null;
  let start = 0;
  while (start < was.length && start < now.length && was[start] === now[start]) start += 1;
  let end = 0;
  while (
    end < was.length - start &&
    end < now.length - start &&
    was[was.length - 1 - end] === now[now.length - 1 - end]
  ) {
    end += 1;
  }
  const added = now.slice(start, now.length - end);
  const gone = was.slice(start, was.length - end);
  const letters = (text: string): string =>
    [...text].length === 1 ? signWords(text, t) : text.replace(/\s+/g, ' ').trim();
  if (added === '') return level === 'high' ? t('{text}, deleted', { text: letters(gone) }) : null;
  if ([...added].length > 1) return letters(added);
  if (/[\s.,!?;:]/.test(added)) {
    const word = /[\p{L}\p{N}\p{M}'’-]+$/u.exec(now.slice(0, start))?.[0];
    if (word !== undefined) return word;
  }
  return level === 'high' ? letters(added) : null;
}
