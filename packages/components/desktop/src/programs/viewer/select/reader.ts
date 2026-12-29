/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { phrase } from '../../../locale/phrase.js';
import { wordsOn } from '../pdf/paper.js';
import { nextMarkupId } from '../session-state.js';
import type { MarkupItem, MarkupPoint, TextMark } from '../types.js';
import { ViewerPicks } from './picks.js';
import {
  allOf,
  isEmpty,
  lineAt,
  placeAt,
  quadsOf,
  rangeOf,
  sayRange,
  toPaper,
  wordAt,
  type WordPlace,
  type WordRange,
} from './words.js';

/** How near to a letter a press has to be, in points. */
const NEAR = 14;
/** Lines under words and through them. */
const LINE_INK = '#ff3b30';

/** Reads the pages of a document with the pointer: chooses words, copies them and marks them. */
export class ViewerReader extends ViewerPicks {
  /** Where the choice began. It stays while the other end is pulled. */
  private anchor: { readonly page: string; readonly place: WordPlace } | null = null;

  private page() {
    const { pdf, pageIndex } = this.state();
    return pdf?.pages[pageIndex];
  }

  /** The text of the page is read once it is shown, so that the pointer finds it ready. */
  async readPage(): Promise<void> {
    const page = this.page();
    if (!page) return;
    const spans = await wordsOn(page).catch(() => []);
    if (this.page()?.id === page.id) this.set({ letters: { page: page.id, spans } });
  }

  private spans() {
    const { letters } = this.state();
    return letters && letters.page === this.page()?.id ? letters.spans : [];
  }

  /** Begins a choice at a place of the page, 0..1. Tells whether there are letters. */
  beginWords(at: MarkupPoint, presses: number, more: boolean): boolean {
    const page = this.page();
    const spans = this.spans();
    const found = page ? placeAt(spans, toPaper(page, at)) : null;
    if (!page || !found || found.away > NEAR) {
      this.anchor = null;
      this.dropWords();
      return false;
    }
    const { place } = found;
    if (more && this.anchor?.page === page.id) this.setWords(rangeOf(this.anchor.place, place));
    else {
      this.anchor = { page: page.id, place };
      this.setWords(
        presses >= 3
          ? lineAt(spans, place)
          : presses === 2
            ? wordAt(spans, place)
            : { from: place, to: place },
      );
    }
    return true;
  }

  pullWords(at: MarkupPoint): void {
    const page = this.page();
    if (!page || this.anchor?.page !== page.id) return;
    const found = placeAt(this.spans(), toPaper(page, at));
    if (found) this.setWords(rangeOf(this.anchor.place, found.place));
  }

  private setWords(range: WordRange): void {
    const page = this.page();
    if (page)
      this.set({ words: { page: page.id, range, quads: quadsOf(page, this.spans(), range) } });
  }

  dropWords(): void {
    if (this.state().words) this.set({ words: null });
  }

  allWords(): void {
    const spans = this.spans();
    if (spans.length > 0) this.setWords(allOf(spans));
  }

  /** The words that are chosen on the page that is shown. */
  chosenWords(): string {
    const { words } = this.state();
    return words && words.page === this.page()?.id ? sayRange(this.spans(), words.range) : '';
  }

  async copyWords(): Promise<void> {
    const text = this.chosenWords();
    if (text === '') return;
    try {
      await navigator.clipboard.writeText(text);
      this.notify(phrase('Copied'));
    } catch (error) {
      const reason = error instanceof Error ? error.message : String(error);
      this.notify(phrase('Not copied: {reason}', { reason }));
    }
  }

  /** Marks what is chosen, or goes on to mark everything that is chosen from now on. */
  toggleMarking(): void {
    if (this.canMark()) this.markWords(this.state().textMark);
    else this.set({ marking: !this.state().marking, markupOpen: false });
  }

  private canMark(): boolean {
    const { words } = this.state();
    return words !== null && !isEmpty(words.range) && words.page === this.page()?.id;
  }

  /** The words were let go of. */
  endWords(): void {
    if (this.state().marking && this.canMark()) this.markWords(this.state().textMark);
  }

  /** Marks the chosen words, or changes the mark that is held. The next ones are made like it. */
  markWords(style: TextMark, marker = this.state().markColor): void {
    this.set({ textMark: style, markColor: marker });
    const color = style === 'highlight' ? marker : LINE_INK;
    const { words, selectedMarkupId } = this.state();
    if (!words || !this.canMark()) {
      const held = this.activeMarkup().find(({ id }) => id === selectedMarkupId);
      if (held?.kind === 'mark') this.replaceMarkup(held.id, { ...held, style, color });
      else this.set({ marking: true, markupOpen: false });
      return;
    }
    const text = this.chosenWords();
    const item: MarkupItem = {
      id: nextMarkupId(),
      kind: 'mark',
      style,
      quads: words.quads,
      text,
      color,
      strokeWidth: 1,
      opacity: 1,
    };
    this.addMarkup(item);
    // It is not held: the next words are what comes next.
    this.set({ words: null, selectedMarkupId: null });
  }

  /** Asks for what is written about a mark, or in a note or a line of text. */
  editNote(id: string): boolean {
    const item = this.activeMarkup().find((one) => one.id === id);
    if (item?.kind !== 'mark' && item?.kind !== 'note' && item?.kind !== 'text') return false;
    const kind = item.kind === 'text' ? 'text' : 'note';
    const value = item.kind === 'mark' ? (item.note ?? '') : item.text;
    this.set({ textPrompt: { kind, x: 0, y: 0, value, id } });
    return true;
  }

  writeNote(id: string, text: string): void {
    const item = this.activeMarkup().find((one) => one.id === id);
    if (item?.kind === 'mark') this.replaceMarkup(id, { ...item, note: text || undefined });
    else if ((item?.kind === 'note' || item?.kind === 'text') && text)
      this.replaceMarkup(id, { ...item, text });
    this.settle();
  }
}
