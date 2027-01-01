/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { joinSpeech, type SpeechPort } from '@kgx/desktop';
import type { Env } from '@kgx/yuzu-registry/node';
import { speechFolder } from '../../apps/folders.js';
import { voicesOn } from './dispatcher.js';
import { openPack } from './pack.js';
import { RemoteSpeech, startVoice } from './remote.js';
import { voiceSocket } from './wire.js';

/** The voice of the system, once the person has it, beside those of the computer. */
export async function speechOn(env: Env, report: (error: unknown) => void): Promise<SpeechPort> {
  const [others, pack] = await Promise.all([
    voicesOn(env, report),
    openPack({ folder: speechFolder(env), report }),
  ]);
  const own = new RemoteSpeech(voiceSocket(env), () => startVoice(report, env));
  return joinSpeech(others, own, pack);
}
