/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

export * from './settings.js';
export type { VoiceOverPort } from './port.js';
export type { ProgramTree } from './read/join.js';
export { COMMANDS, isCommand, keyLabel, type Command, type CommandInfo } from './commands.js';
export {
  CUES,
  cueFile,
  cueWave,
  earsOf,
  panOf,
  type Cue,
  type CueOutput,
  type CuePort,
} from './speak/cues.js';
