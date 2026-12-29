/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { ProgramLink } from '../links.js';
import type { VoiceSession } from './session.js';

/** Begins a recording where the program was opened for one. One that goes on is left alone. */
export function followVoice(session: VoiceSession, links: readonly ProgramLink[]): void {
  if (links.some(({ kind }) => kind === 'record')) void session.record();
}
