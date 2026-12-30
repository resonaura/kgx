/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { setPriority } from 'node:os';
import { NeuralSpeech, playAloud } from '@kgx/desktop';
import { speechFolder } from '../../apps/folders.js';
import { offerAudioContext } from '../audio/web.js';
import { voiceReader, voiceRuntime } from './runtime.js';
import { serveVoice } from './server.js';
import { voiceSocket } from './wire.js';

/**
 * The voice in a process of its own: it takes half a gigabyte and all of a processor while it
 * thinks, which the shell must not feel. It ends by itself when nobody needs it.
 */
const REST_MS = 180_000;
/** What is on the screen comes first. */
const LATER = 5;

const { env } = process;
setPriority(LATER);
offerAudioContext((message) => console.error(`Voice: ${message}`));
const folder = speechFolder(env);
const speech = new NeuralSpeech({
  runtime: () => voiceRuntime(folder),
  read: voiceReader(folder),
  play: playAloud(),
  restMs: REST_MS * 2,
});
const served = await serveVoice({
  path: voiceSocket(env),
  speech,
  restMs: REST_MS,
  rest: () => process.exit(0),
});
if (!served) process.exit(0);
