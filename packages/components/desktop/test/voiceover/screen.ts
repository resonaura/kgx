/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { AccessNode, AccessTree } from '@kgx/host';
import { createValue } from '../../src/core/value.js';
import type { SpeechPort, SpeechState, Utterance } from '../../src/core/speech/port.js';
import { say } from '../../src/locale/messages.js';
import { VoiceOver, type VoiceOverHost } from '../../src/voiceover/engine.js';
import { FIRST, VoiceOverStore, type VoiceOverSettings } from '../../src/voiceover/settings.js';
import type { Cue } from '../../src/voiceover/speak/cues.js';
import type { Words } from '../../src/voiceover/speak/words.js';

export const english: Words = (text, values) => say(['en-US'], text, values);

let made = 0;
type Part = Partial<Omit<AccessNode, 'children'>>;
/** An element of a screen that is only told, one below the other. */
export function part(role: string | null, more: Part = {}, ...children: AccessNode[]): AccessNode {
  made += 1;
  return {
    id: `n${made}`,
    ...(role === null ? {} : { role }),
    states: {},
    box: { x: 10, y: made * 30, width: 100, height: 20 },
    ...more,
    children,
  };
}
export const text = (words: string): AccessNode => part(null, { text: words });

export function setup(root: AccessNode, change: Partial<VoiceOverSettings> = {}) {
  const screen = { root, focused: null as string | null, window: 1 as number | null, app: 'notes' };
  const did: string[] = [];
  const cues: { cue: Cue; pan: number }[] = [];
  const said: Utterance[] = [];
  const speech: SpeechPort = {
    ...createValue<SpeechState>({ voices: [], speaking: false }),
    speak: (what) => {
      said.push(what);
      return Promise.resolve(true);
    },
    stop: () => undefined,
  };
  const tree: AccessTree = {
    read: () => screen.root,
    focused: () => screen.focused,
    focus: (id) => {
      did.push(`focus ${id}`);
      screen.focused = id;
    },
    press: (id) => {
      did.push(`press ${id}`);
      return true;
    },
    adjust: (id, by) => {
      did.push(`adjust ${id} ${by}`);
      return true;
    },
    reveal: () => undefined,
  };
  let kept = JSON.stringify({ ...FIRST, on: true, summary: false, hints: 'low', ...change });
  const store = new VoiceOverStore({
    load: () => kept,
    save: (next) => {
      kept = next;
    },
  });
  const host: VoiceOverHost = {
    tree: () => tree,
    speech,
    cues: { play: (cue, { pan }) => cues.push({ cue, pan }) },
    words: () => english,
    language: () => 'en-US',
    front: () => ({ window: screen.window, app: screen.app }),
    screen: () => ({ x: 0, y: 0, width: 1000, height: 800 }),
    open: (app) => did.push(`open ${app}`),
    now: () => new Date(2026, 0, 1, 9, 41),
    report: (error) => {
      throw error;
    },
  };
  const reader = new VoiceOver(store, host);
  return {
    reader,
    store,
    screen,
    tree,
    did,
    cues,
    said,
    line: () => reader.teller.voice.line.state(),
  };
}
