/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { SpeechPort } from '../core/speech/port.js';
import type { ProgramTree } from './read/join.js';
import type { VoiceOverStore } from './settings.js';
import type { CuePort } from './speak/cues.js';

/** The screen reader of the system. The program for it shares its settings. */
export interface VoiceOverPort {
  readonly store: VoiceOverStore;
  readonly speech?: SpeechPort;
  readonly cues?: CuePort;
  /** What is in the windows of programs that draw by themselves. */
  readonly programs?: ProgramTree;
}
