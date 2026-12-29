/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { firstVoice, type Recording } from '@kgx/desktop/data';
import { afterEach, beforeEach, expect, it } from 'vitest';
import { openVoiceData } from '../src/index.js';

let folder: string;
beforeEach(() => void (folder = mkdtempSync(join(tmpdir(), 'yuzu-voice-'))));
afterEach(() => rmSync(folder, { recursive: true, force: true }));

it('keeps recordings with their words, the newest first, and forgets what is gone', () => {
  const file = join(folder, 'voice/voice.db');
  const first = firstVoice(Date.UTC(2026, 11, 29));
  const [one] = first.recordings;
  if (!one) throw new Error('There is no first recording.');
  const said: Recording = {
    ...one,
    id: 'said',
    made: one.made + 60_000,
    words: [{ text: 'Hello', from: 0.12, to: 0.5 }],
  };
  const data = openVoiceData({ file });
  expect(data.load()).toBeNull();
  data.save(first);
  data.save({ recordings: [said], preferences: { ...first.preferences, quality: 'full' } });
  data.close();

  const again = openVoiceData({ file });
  expect(again.load()).toEqual({
    folders: first.folders,
    recordings: [said, ...first.recordings],
    preferences: { ...first.preferences, quality: 'full' },
  });
  again.save({ folders: [], goneRecordings: [said.id, ...first.recordings.map(({ id }) => id)] });
  // An empty library is not one that was never kept: the first recordings do not come back.
  expect(again.load()).toMatchObject({ folders: [], recordings: [] });
  again.close();
});
