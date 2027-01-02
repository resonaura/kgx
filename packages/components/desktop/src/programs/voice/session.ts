/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { newId } from '../notes/text/types.js';
import { createValue } from '../../core/value.js';
import { phrase, type Said } from '../../locale/phrase.js';
import { BackgroundTranscriber } from './background.js';
import { Deck } from './deck.js';
import type { VoiceHost } from './host.js';
import { VoiceICloudBridge } from './icloud.js';
import type { VoiceStore } from './library/store.js';
import {
  PLAIN,
  RATES,
  type Listening,
  type Recording,
  type VoiceLibrary,
  type VoicePreferences,
  type Word,
} from './library/types.js';
import { nextName, wordsWithin, wordsWithout } from './library/view.js';
import { Tape, trimmed, without } from './sound/tape.js';
import { decodeWav, encodeWav, type Sound } from './sound/wav.js';
import { Shelf } from './shelf.js';
import { Taker } from './taker.js';

export type VoiceDialog =
  | { readonly kind: 'folder'; readonly folder: string | null }
  | { readonly kind: 'remove-folder'; readonly folder: string }
  | { readonly kind: 'remove'; readonly ids: readonly string[] }
  | { readonly kind: 'export'; readonly recording: string };

export interface Selection {
  /** In seconds. */
  readonly from: number;
  readonly to: number;
}

export interface VoiceLook {
  readonly query: string;
  readonly searching: number;
  readonly pane: 'wave' | 'words';
  /** Whether the microphone is listened to, and whether what it hears waits to go on. */
  readonly taking: 'no' | 'yes' | 'paused';
  readonly editing: boolean;
  readonly selection: Selection | null;
  readonly playing: boolean;
  /** The one whose name is being written. */
  readonly naming: string | null;
  readonly dialog: VoiceDialog | null;
  /** What it works on. */
  readonly busy: Said | null;
  /** Recording id currently being transcribed quietly in the background. */
  readonly transcribingId?: string | null;
  /** What went wrong. */
  readonly trouble: Said | null;
  /** The tape that is on the stage; another object when another sound is there. */
  readonly tape: Tape | null;
}

interface Version {
  readonly tape: Tape;
  readonly words: readonly Word[] | null;
}

const MOST_BACK = 20;
/** Less than this was a slip of the hand. */
const SLIP = 0.3;
const reasonOf = (error: unknown): string =>
  error instanceof Error ? error.message : String(error);

/** What the person does in Voice Memos. */
export class VoiceSession {
  readonly view = createValue<VoiceLook>({
    query: '',
    searching: 0,
    pane: 'wave',
    taking: 'no',
    editing: false,
    selection: null,
    playing: false,
    naming: null,
    dialog: null,
    busy: null,
    transcribingId: null,
    trouble: null,
    tape: null,
  });
  /** What one speaks, for the writing down of words. */
  language = 'en-US';
  readonly deck: Deck;
  /** What is done with whole recordings and folders. */
  readonly shelf: Shelf;
  readonly icloud: VoiceICloudBridge | undefined;
  private readonly taker: Taker;
  /** The recording that the tape on the stage is of. */
  private on: string | null = null;
  private asked = 0;
  private back: readonly Version[] = [];
  private forward: readonly Version[] = [];
  private begun: Version | null = null;
  private reading: AbortController | null = null;
  private readonly background: BackgroundTranscriber;

  constructor(
    readonly store: VoiceStore,
    readonly host: VoiceHost,
    readonly now: () => number = Date.now,
  ) {
    this.deck = new Deck(host, (state) => this.set(state));
    this.shelf = new Shelf(this);
    this.taker = new Taker(host, {
      ended: () => void this.pause(),
      keep: () => void this.keepSound(),
    });
    this.background = new BackgroundTranscriber(host, {
      recording: (id) => this.recording(id),
      currentId: () => this.view.state().transcribingId ?? null,
      language: () => this.language,
      setActive: (transcribingId) => this.set({ transcribingId }),
      saveWords: (id, words) => this.change(id, { words }),
    });
    if (host.apple) {
      this.icloud = new VoiceICloudBridge(store, host, host.apple, (id) => this.background.enqueue(id));
      this.icloud.start();
    }
    this.background.seed(store.state().recordings);
  }
  enqueueBackgroundTranscribe = (id: string): void => this.background.enqueue(id);
  set(next: Partial<VoiceLook>): void { this.view.set((view) => ({ ...view, ...next })); }
  get library(): VoiceLibrary { return this.store.state(); }
  recording(id: string): Recording | undefined { return this.library.recordings.find((one) => one.id === id); }
  /** The recording on the stage. */
  current(): Recording | undefined {
    const { chosen } = this.library.preferences;
    return chosen === null ? undefined : this.recording(chosen);
  }
  prefer(change: Partial<VoicePreferences>): void {
    this.store.set((library) => ({
      ...library,
      preferences: { ...library.preferences, ...change },
    }));
  }
  change(id: string, change: Partial<Omit<Recording, 'id'>>): void {
    this.store.set((library) => ({
      ...library,
      recordings: library.recordings.map((one) => (one.id === id ? { ...one, ...change } : one)),
    }));
    if (change.name !== undefined) this.icloud?.rename(id, change.name);
  }
  failed(error: unknown): void {
    const said = phrase('This did not work: {reason}', { reason: reasonOf(error) });
    this.set({ trouble: said, busy: null });
  }

  /** Where the red line stands, in seconds. */
  at(): number {
    return this.taker.going ? this.taker.at() : this.deck.at();
  }

  // What is on the stage

  /** Brings the chosen recording to the stage; asked for when the window opens and when another is
   * chosen. */
  async show(): Promise<void> {
    const recording = this.current();
    if ((recording?.id ?? null) === this.on) return;
    if (this.view.state().taking !== 'no') await this.done();
    this.deck.put(0);
    this.reading?.abort();
    this.on = recording?.id ?? null;
    this.leaveEditing();
    this.set({ tape: null, selection: null, trouble: null });
    if (!recording) return;
    const { id } = recording;
    this.asked += 1;
    const { asked } = this;
    try {
      const bytes = await this.host.files.read(id);
      if (asked !== this.asked) return;
      const sound = bytes && decodeWav(bytes);
      if (sound) this.set({ tape: new Tape(sound.rate, sound.samples) });
      else this.set({ trouble: 'The sound of this recording is not there any more.' });
    } catch (error) {
      if (asked === this.asked) this.failed(error);
    }
  }
  choose(id: string | null): void {
    if (this.library.preferences.chosen !== id) this.prefer({ chosen: id });
    void this.show();
  }
  go(place: string): void {
    this.set({ query: '' });
    if (this.library.preferences.place !== place) this.prefer({ place });
  }

  /** Puts another tape on, and what was said on it. */
  private put({ tape, words }: Version): void {
    this.set({ tape, selection: null });
    if (this.on !== null) this.change(this.on, { words, seconds: tape.seconds });
  }
  private async keepSound(): Promise<void> {
    const { tape } = this.view.state();
    const { on } = this;
    if (!tape || on === null) return;
    this.change(on, { seconds: tape.seconds });
    try {
      await this.host.files.write(on, encodeWav(tape.sound()));
    } catch (error) {
      this.failed(error);
    }
  }

  // Recording

  /** Begins a new recording. */
  async record(): Promise<void> {
    const { taking, editing } = this.view.state();
    if (taking === 'yes') return;
    if (taking === 'paused') await this.done();
    if (editing) await this.endEditing(true);
    this.deck.stop();
    const { preferences, folders } = this.library;
    const tape = new Tape(RATES[preferences.quality]);
    const id = newId();
    const recording: Recording = {
      id,
      name: nextName(this.library),
      made: this.now(),
      seconds: 0,
      folder: folders.some((one) => one.id === preferences.place) ? preferences.place : null,
      favorite: false,
      deleted: null,
      words: preferences.transcribe && this.host.speech?.live ? [] : null,
      listening: PLAIN,
    };
    if (!(await this.take(tape, 0, id))) return;
    this.on = id;
    this.store.set((library) => ({
      ...library,
      recordings: [recording, ...library.recordings],
      preferences: {
        ...library.preferences,
        chosen: id,
        place: library.preferences.place === 'deleted' ? 'all' : library.preferences.place,
      },
    }));
    this.set({ tape, selection: null, query: '', pane: 'wave' });
  }

  private async take(tape: Tape, from: number, id: string): Promise<boolean> {
    this.set({ trouble: null });
    const { transcribe } = this.library.preferences;
    try {
      const listens = await this.taker.start(
        tape,
        from,
        transcribe
          ? { language: this.language, heard: (words, to) => this.heard(id, words, from, to) }
          : undefined,
      );
      if (listens) this.set({ taking: 'yes' });
      else
        this.set({
          trouble: 'Voice Memos may not use the microphone. Allow it in Settings, under Privacy.',
        });
      return listens;
    } catch (error) {
      this.failed(error);
      return false;
    }
  }

  private heard(id: string, words: readonly Word[], from: number, to: number): void {
    const recording = this.recording(id);
    if (!recording) return;
    const others = wordsWithout(recording.words, from, to, 0) ?? [];
    this.change(id, {
      words: [...others, ...words].toSorted((one, other) => one.from - other.from),
    });
  }

  async pause(): Promise<void> {
    if (this.view.state().taking !== 'yes') return;
    const at = this.taker.at();
    await this.taker.stop();
    this.deck.put(at);
    this.set({ taking: 'paused' });
    await this.keepSound();
  }

  /** Goes on from where the red line is: over what is there, or at the end. */
  async resume(): Promise<void> {
    const { taking, tape, editing } = this.view.state();
    const { on } = this;
    if (taking === 'yes' || !tape || on === null) return;
    const at = Math.min(this.deck.at(), tape.seconds);
    this.deck.stop();
    if (!editing) return void (await this.take(tape, at, on));
    // An edit has to leave what was before as it is.
    const { rate, samples } = tape.sound();
    const next = new Tape(rate, samples);
    const before = { tape, words: this.current()?.words ?? null };
    if (!(await this.take(next, at, on))) return;
    this.remember(before);
    this.set({ tape: next, selection: null });
  }

  /** Ends the recording. */
  async done(): Promise<void> {
    const { taking, editing } = this.view.state();
    if (taking === 'no') return;
    await this.pause();
    this.set({ taking: 'no' });
    if (editing) return;
    const { tape } = this.view.state();
    const { on } = this;
    if (on !== null && (!tape || tape.seconds < SLIP)) await this.shelf.forget([on]);
    else {
      this.deck.put(0);
      if (on !== null) {
        void this.icloud?.push(on);
        this.enqueueBackgroundTranscribe(on);
      }
    }
  }

  // Listening

  private listening = (): Listening => this.current()?.listening ?? PLAIN;
  async play(): Promise<void> {
    const { tape, taking, selection } = this.view.state();
    if (!tape || taking === 'yes' || tape.length === 0) return;
    try {
      await this.deck.play(tape, this.listening(), selection ?? undefined);
    } catch (error) {
      this.failed(error);
    }
  }
  toggle(): void {
    if (this.view.state().playing) this.deck.stop();
    else void this.play();
  }
  /** Plays one from the list. */
  async hear(id: string): Promise<void> {
    if (this.on === id && this.view.state().tape) return this.toggle();
    this.prefer({ chosen: id });
    await this.show();
    await this.play();
  }
  seek(seconds: number): void {
    const { tape, taking, playing } = this.view.state();
    if (!tape || taking === 'yes') return;
    this.deck.put(Math.min(tape.seconds, seconds));
    if (playing) void this.play();
  }
  skip = (by: number): void => this.seek(this.deck.at() + by);
  listen(change: Partial<Listening>): void {
    const recording = this.current();
    if (!recording) return;
    this.change(recording.id, { listening: { ...recording.listening, ...change } });
    if (this.view.state().playing) void this.play();
  }

  // Editing

  startEditing(): void {
    const { tape, taking } = this.view.state();
    const recording = this.current();
    if (!tape || taking !== 'no' || !recording || recording.deleted !== null) return;
    this.deck.stop();
    this.begun = { tape, words: recording.words };
    this.set({ editing: true, pane: 'wave', selection: null });
  }
  private leaveEditing(): void {
    this.begun = null;
    [this.back, this.forward] = [[], []];
    this.set({ editing: false, selection: null });
  }
  /** Keeps what was made of the recording, or goes back to how it was. */
  async endEditing(keep: boolean): Promise<void> {
    const { begun } = this;
    if (!begun) return;
    await this.done();
    this.deck.stop();
    const changed = this.view.state().tape !== begun.tape;
    if (!keep && changed) this.put(begun);
    this.leaveEditing();
    if (changed) await this.keepSound();
  }
  /** Leaves the recording as it was and makes a new one of the edits. */
  async saveAsNew(): Promise<void> {
    const { begun, on } = this;
    if (!begun || on === null) return;
    await this.done();
    const { tape } = this.view.state();
    const words = this.current()?.words ?? null;
    const recording = this.current();
    await this.endEditing(false);
    if (tape && recording) await this.shelf.add({ ...recording, words }, tape.sound());
  }
  private remember(version: Version): void {
    this.back = [...this.back, version].slice(-MOST_BACK);
    this.forward = [];
  }
  private edit(sound: Sound, words: readonly Word[] | null, at: number): void {
    const { tape } = this.view.state();
    if (!tape) return;
    this.deck.stop();
    this.remember({ tape, words: this.current()?.words ?? null });
    this.put({ tape: new Tape(sound.rate, sound.samples), words });
    this.deck.put(at);
  }
  /** Leaves only what is chosen. */
  trim(): void {
    const { tape, selection } = this.view.state();
    if (!tape || !selection) return;
    const { from, to } = selection;
    this.edit(
      trimmed(tape.sound(), from, to),
      wordsWithin(this.current()?.words ?? null, from, to),
      0,
    );
  }
  /** Takes out what is chosen. */
  cut(): void {
    const { tape, selection } = this.view.state();
    if (!tape || !selection) return;
    const { from, to } = selection;
    this.edit(
      without(tape.sound(), from, to),
      wordsWithout(this.current()?.words ?? null, from, to),
      from,
    );
  }
  select(selection: Selection | null): void {
    const { tape, taking } = this.view.state();
    if (!tape || taking === 'yes') return;
    this.set({
      selection: selection && {
        from: Math.max(0, Math.min(selection.from, tape.seconds)),
        to: Math.min(tape.seconds, Math.max(selection.to, 0)),
      },
    });
  }
  canUndo = (): boolean => this.back.length > 0 && this.view.state().taking !== 'yes';
  canRedo = (): boolean => this.forward.length > 0 && this.view.state().taking !== 'yes';
  private step(from: 'back' | 'forward', to: 'back' | 'forward'): void {
    const last = this[from].at(-1);
    const { tape, taking } = this.view.state();
    if (!last || !tape || taking === 'yes') return;
    this[from] = this[from].slice(0, -1);
    this[to] = [...this[to], { tape, words: this.current()?.words ?? null }];
    this.deck.put(Math.min(this.deck.at(), last.tape.seconds));
    this.set({ taking: 'no' });
    this.put(last);
  }
  undo = (): void => this.step('back', 'forward');
  redo = (): void => this.step('forward', 'back');

  // Out of the sound

  /** Writes down what is said in the recording on the stage. */
  async transcribe(): Promise<void> {
    const read = this.host.speech?.read;
    const { tape } = this.view.state();
    const { on } = this;
    if (!read || !tape || on === null) return;
    this.background.yieldCurrent();
    this.reading?.abort();
    const reading = new AbortController();
    this.reading = reading;
    this.set({ busy: 'Transcribing…', trouble: null });
    try {
      const words = await read(tape.sound(), this.language, reading.signal, { background: false });
      if (!reading.signal.aborted) this.change(on, { words });
      this.set({ busy: null });
    } catch (error) {
      if (reading.signal.aborted) this.set({ busy: null });
      else this.failed(error);
    }
  }

  /** Saves what waits, before the window goes. */
  async end(): Promise<void> {
    this.icloud?.stop();
    this.background.stop();
    this.reading?.abort();
    this.deck.stop();
    if (this.view.state().editing) await this.endEditing(true);
    else await this.done();
    await this.store.flush();
  }
}
