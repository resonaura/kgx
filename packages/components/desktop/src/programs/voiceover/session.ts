/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { SpeechPort } from '../../core/speech/port.js';
import type { StorePort } from '../../core/ports.js';
import { createValue } from '../../core/value.js';
import type { Phrase, Said } from '../../locale/phrase.js';
import { phrase } from '../../locale/phrase.js';
import {
  exportSettings,
  importSettings,
  type VoiceOverSettings,
  type VoiceOverStore,
} from '../../voiceover/settings.js';
import type { CueOutput, CuePort } from '../../voiceover/speak/cues.js';
import { pitchOf, rateOf } from '../../voiceover/speak/voice.js';

export const PAGES = [
  'general',
  'verbosity',
  'speech',
  'navigation',
  'web',
  'sound',
  'visuals',
  'commanders',
  'braille',
  'activities',
] as const;
export type Page = (typeof PAGES)[number];

export interface UtilityLook {
  readonly page: Page;
  readonly sidebar: boolean;
  /** What was done, or why it was not. */
  readonly note: { readonly said: Said | Phrase; readonly bad: boolean } | null;
}
export interface UtilityApp {
  readonly id: string;
  readonly name: string;
}
export interface UtilityHost {
  readonly speech?: SpeechPort;
  readonly cues?: CuePort;
  readonly apps: () => readonly UtilityApp[];
  /** Asks where to, and writes; false where the person did not want it. */
  readonly save: (name: string, text: string) => Promise<boolean>;
  /** Null where nothing was chosen. */
  readonly open: () => Promise<string | null>;
}

const FILE = 'VoiceOver Preferences.voprefs';
let made = 0;
/** Unlike any that was made before, also in another session. */
export const newId = (): string => {
  made += 1;
  return `${Date.now().toString(36)}-${made}`;
};

/** The program for the settings of the screen reader. */
export class UtilitySession {
  readonly look = createValue<UtilityLook>({ page: 'general', sidebar: true, note: null });
  readonly outputs = createValue<readonly CueOutput[]>([]);

  constructor(
    readonly settings: VoiceOverStore,
    readonly host: UtilityHost,
    private readonly store: StorePort,
  ) {
    const kept = store.load();
    const page = PAGES.find((one) => one === kept);
    if (page) this.look.set((look) => ({ ...look, page }));
  }

  readonly change = (change: Partial<VoiceOverSettings>): void => this.settings.change(change);

  readonly go = (page: Page): void => {
    this.look.set((look) => ({ ...look, page, note: null }));
    this.store.save(page);
  };
  readonly fold = (): void => this.look.set((look) => ({ ...look, sidebar: !look.sidebar }));

  /** Another page of the list, by the arrows. */
  readonly step = (by: number): void => {
    const next = PAGES[PAGES.indexOf(this.look.state().page) + by];
    if (next) this.go(next);
  };

  private note(said: Said | Phrase, bad: boolean): void {
    this.look.set((look) => ({ ...look, note: { said, bad } }));
  }

  readonly fail = (error: unknown): void =>
    this.note(error instanceof Error ? error.message : String(error), true);

  readonly export = async (): Promise<void> => {
    try {
      const saved = await this.host.save(FILE, exportSettings(this.settings.state()));
      if (saved) this.note(phrase('The preferences are exported.'), false);
    } catch (error) {
      this.fail(error);
    }
  };

  readonly import = async (): Promise<void> => {
    try {
      const text = await this.host.open();
      if (text === null) return;
      this.take(text);
    } catch (error) {
      this.fail(error);
    }
  };

  /** A file of settings from another computer. */
  take(text: string): void {
    const found = importSettings(text, this.settings.state());
    if (!found) return this.note(phrase('This file has no VoiceOver preferences.'), true);
    this.change(found);
    this.note(phrase('The preferences are imported.'), false);
  }

  /** Lets the person hear a voice as it is set now. */
  readonly sample = (text: string, language: string): void => {
    const { voice, rate, pitch, volume, intonation } = this.settings.state();
    this.host.speech
      ?.speak({
        text,
        voice: voice ?? undefined,
        language,
        rate: rateOf(rate),
        pitch: pitchOf(pitch),
        volume: volume / 100,
        intonation: intonation / 50,
      })
      .catch(this.fail);
  };

  readonly listen = (): void => {
    this.host.cues
      ?.outputs?.()
      .then((outputs) => this.outputs.set(() => outputs))
      .catch(this.fail);
  };
}
