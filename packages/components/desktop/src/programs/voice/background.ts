/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { VoiceHost } from './host.js';
import type { Recording, Word } from './library/types.js';
import { decodeWav } from './sound/wav.js';

export interface BackgroundQueueHooks {
  readonly recording: (id: string) => Recording | undefined;
  readonly currentId: () => string | null;
  readonly language: () => string;
  readonly setActive: (id: string | null) => void;
  readonly saveWords: (id: string, words: readonly Word[]) => void;
}

/** Polite FIFO background Whisper queue that yields immediately to manual transcription or exit. */
export class BackgroundTranscriber {
  private queue: string[] = [];
  private running = false;
  private abort: AbortController | null = null;

  constructor(
    private readonly host: VoiceHost,
    private readonly hooks: BackgroundQueueHooks,
  ) {}

  seed(recordings: readonly Recording[]): void {
    if (!this.host.speech?.read || this.host.speech.autoTranscribe?.() === false) return;
    for (const rec of recordings) {
      if (rec.deleted === null && rec.words === null && rec.seconds >= 0.4) {
        this.enqueue(rec.id);
      }
    }
  }

  enqueue(id: string): void {
    if (!this.host.speech?.read || this.host.speech.autoTranscribe?.() === false) return;
    if (this.queue.includes(id) || this.hooks.currentId() === id) return;
    this.queue.push(id);
    if (!this.running) void this.drain();
  }

  yieldCurrent(): void {
    this.abort?.abort();
  }

  stop(): void {
    this.queue = [];
    this.abort?.abort();
  }

  private async drain(): Promise<void> {
    if (this.running) return;
    const read = this.host.speech?.read;
    if (!read) return;
    this.running = true;
    try {
      while (this.queue.length > 0) {
        if (this.host.speech?.autoTranscribe?.() === false) break;
        const id = this.queue.shift()!;
        const rec = this.hooks.recording(id);
        if (!rec || rec.deleted !== null || rec.words !== null) continue;
        const raw = await this.host.files.read(id).catch(() => null);
        const sound = raw ? decodeWav(raw) : null;
        if (!sound || sound.samples.length < sound.rate * 0.3) continue;
        const abort = new AbortController();
        this.abort = abort;
        this.hooks.setActive(id);
        try {
          const words = await read(sound, this.hooks.language(), abort.signal, { background: true });
          if (!abort.signal.aborted && words.length > 0) {
            this.hooks.saveWords(id, words);
          }
        } catch {
          // Background transcription yields quietly; user can still click Transcribe manually.
        } finally {
          if (this.abort === abort) this.abort = null;
          this.hooks.setActive(null);
        }
      }
    } finally {
      this.running = false;
      this.hooks.setActive(null);
    }
  }
}
