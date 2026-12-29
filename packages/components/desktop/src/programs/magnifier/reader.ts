/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { paragraphsOf, type Paragraph } from '../../core/reading/paragraphs.js';
import type { ScreenPicture } from '../../core/screen/port.js';
import { voiceFor } from '../../core/speech/port.js';
import { createValue } from '../../core/value.js';
import type { Said } from '../../locale/phrase.js';
import type { MagnifierHost } from './host.js';
import type { Reading } from './model/keep.js';

export interface ReaderState {
  readonly phase: 'shut' | 'reading' | 'open';
  readonly paragraphs: readonly Paragraph[];
  /** The sentence that is spoken now: its paragraph, and its letters there. */
  readonly spoken: {
    readonly paragraph: number;
    readonly from: number;
    readonly to: number;
  } | null;
  readonly trouble: Said | null;
}
const SHUT: ReaderState = { phase: 'shut', paragraphs: [], spoken: null, trouble: null };

/** Which language a text is in, as far as its letters tell. */
export function languageOfText(text: string, own: string): string {
  const cyrillic = text.match(/[а-яё]/gi)?.length ?? 0;
  const ukrainian = text.match(/[іїєґ]/gi)?.length ?? 0;
  const latin = text.match(/[a-z]/gi)?.length ?? 0;
  if (cyrillic + ukrainian > latin) return ukrainian > 0 ? 'uk-UA' : 'ru-RU';
  // Any language of the person that is written in Latin letters is as likely as English.
  return /^(?:ru|uk|be|bg|ja|ko|zh)/i.test(own) ? 'en-US' : own;
}

/** Where the sentences of a text begin and end. */
export function sentencesOf(text: string): readonly { from: number; to: number }[] {
  const found: { from: number; to: number }[] = [];
  let from = 0;
  for (const { index, 0: end } of text.matchAll(/[.!?…]+["»”)]*(?=\s|$)|$/g)) {
    const to = index + end.length;
    if (text.slice(from, to).trim() !== '') found.push({ from, to });
    from = to;
    while (text[from] === ' ') from += 1;
  }
  return found;
}

/** Finds the text of a picture, shows it as pages do, and reads it aloud. */
export class ReaderDesk {
  readonly state = createValue<ReaderState>(SHUT);
  private work: AbortController | undefined;

  constructor(
    private readonly host: MagnifierHost,
    private readonly look: () => Reading,
  ) {}

  /** What the letters show, as one text. */
  get text(): string {
    return this.state
      .state()
      .paragraphs.map(({ text }) => text)
      .join('\n\n');
  }
  get language(): string {
    return languageOfText(this.text, this.host.language());
  }

  async open(picture: () => Promise<ScreenPicture | null>): Promise<void> {
    this.close();
    const work = new AbortController();
    this.work = work;
    this.state.set(() => ({ ...SHUT, phase: 'reading' }));
    try {
      const seen = await picture();
      const lines = seen ? await this.host.text.read(seen, work.signal) : [];
      if (work.signal.aborted) return;
      this.state.set((was) => ({ ...was, phase: 'open', paragraphs: paragraphsOf(lines) }));
    } catch (error) {
      if (work.signal.aborted) return;
      const trouble = error instanceof Error ? error.message : String(error);
      this.state.set((was) => ({ ...was, phase: 'open', trouble }));
    }
  }
  close(): void {
    this.work?.abort();
    this.work = undefined;
    this.hush();
    this.state.set(() => SHUT);
  }

  /** Reads aloud from a paragraph on, or ends what is read. */
  async aloud(start = 0): Promise<void> {
    const { speech } = this.host;
    if (!speech) return;
    const work = this.work;
    const { paragraphs } = this.state.state();
    const { language } = this;
    const [tongue = ''] = language.split('-');
    try {
      for (let at = start; at < paragraphs.length; at += 1) {
        const { text = '' } = paragraphs[at] ?? {};
        for (const { from, to } of sentencesOf(text)) {
          if (work?.signal.aborted) return;
          const { rate, voices } = this.look();
          const chosen = speech.state().voices.find(({ id }) => id === voices[tongue]);
          const voice = chosen ?? voiceFor(speech.state().voices, language);
          this.state.set((was) => ({ ...was, spoken: { paragraph: at, from, to }, trouble: null }));
          const said = { text: text.slice(from, to), language, rate, voice: voice?.id };
          if (!(await speech.speak(said))) return;
        }
      }
      this.state.set((was) => ({ ...was, spoken: null }));
    } catch (error) {
      const trouble = error instanceof Error ? error.message : String(error);
      this.state.set((was) => ({ ...was, spoken: null, trouble }));
    }
  }
  hush(): void {
    if (this.state.state().spoken === null) return;
    this.state.set((was) => ({ ...was, spoken: null }));
    this.host.speech?.stop();
  }
}
