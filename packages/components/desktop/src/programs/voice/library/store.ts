/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { StorePort } from '../../../core/ports.js';
import { keepIn, keepText, listChange, type Kept } from '../../keep/kept.js';
import { readVoiceText, writeVoice } from './read.js';
import { EMPTY_VOICE, type VoiceChange, type VoiceLibrary, type VoiceRepository } from './types.js';

export type VoiceStore = Kept<VoiceLibrary>;

/** What is known of the recordings, over a place that keeps a text. Their sound is kept apart. */
export const openVoice = (
  port: StorePort,
  first: () => VoiceLibrary = () => EMPTY_VOICE,
): VoiceStore =>
  keepText(port, {
    read: readVoiceText,
    write: writeVoice,
    first,
    empty: EMPTY_VOICE,
    unread:
      'The saved recordings cannot be read. They are left alone, and new recordings are not kept.',
  });

function between(before: VoiceLibrary, after: VoiceLibrary): VoiceChange | null {
  if (before === after) return null;
  const recordings = listChange(before.recordings, after.recordings);
  const change: VoiceChange = {
    ...(before.folders === after.folders ? {} : { folders: after.folders }),
    ...(recordings.put.length > 0 ? { recordings: recordings.put } : {}),
    ...(recordings.gone.length > 0 ? { goneRecordings: recordings.gone } : {}),
    ...(before.preferences === after.preferences ? {} : { preferences: after.preferences }),
  };
  return Object.keys(change).length > 0 ? change : null;
}

const NOTHING: VoiceLibrary = { ...EMPTY_VOICE, preferences: { ...EMPTY_VOICE.preferences } };

export const openKeptVoice = (
  repository: VoiceRepository,
  first: () => VoiceLibrary = () => EMPTY_VOICE,
): Promise<VoiceStore> => keepIn(repository, { between, nothing: NOTHING, first });
