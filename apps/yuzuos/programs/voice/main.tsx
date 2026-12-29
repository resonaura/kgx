/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { basename, dirname, join } from 'node:path';
import {
  EMPTY_VOICE,
  firstSound,
  firstVoice,
  lost,
  openKeptVoice,
  type VoiceStore,
} from '@kgx/desktop/data';
import {
  followVoice,
  splitLinks,
  VoiceApp,
  voiceMenus,
  VoiceSession,
  type VoiceHost,
} from '@kgx/desktop/programs';
import { connectVoice } from '@kgx/yuzu-data/client';
import type { YuzuHost } from '@kgx/yuzu-host';
import { defineProgram } from '@kgx/yuzu-host/program';
import { voiceFile } from '../../src/apps/folders.js';
import { shareMenus } from '../../src/host/menus.js';
import { askPermission } from '../../src/services/privacy/ask.js';
import { decodeHere, m4aHere, soundsIn } from '../../src/services/voice/files.js';
import { commandOf } from '../../src/services/voice/run.js';
import { listenHere, playHere } from '../../src/services/voice/sound.js';
import { speechHere } from '../../src/services/voice/words.js';

const SELF = { id: 'com.kazumigx.yuzuos.voice', name: 'Voice Memos' };
const RATE = 48_000;

const report = (error: unknown): void => console.error(`Voice Memos: ${String(error)}`);
const reasonOf = (error: unknown): string =>
  error instanceof Error ? error.message : String(error);

/** The recordings in the folder of data. Where they do not open, the program says why. */
async function openStore(file: string): Promise<VoiceStore> {
  try {
    return await openKeptVoice(await connectVoice({ file }), firstVoice);
  } catch (error) {
    report(error);
    return openKeptVoice(lost(EMPTY_VOICE, `${reasonOf(error)} New recordings are not kept.`));
  }
}

async function hostOf({ dialogs, fs }: YuzuHost, file: string): Promise<VoiceHost> {
  const { env } = process;
  const [ffmpeg, speech] = await Promise.all([commandOf('ffmpeg', env), speechHere(env)]);
  return {
    files: soundsIn(join(dirname(file), 'sounds'), firstSound),
    listen: async (rate, listener) =>
      (await askPermission('microphone', SELF, env)) ? listenHere(rate, listener, SELF) : null,
    play: (rate, pieces, ended) => playHere(rate, pieces, ended, SELF),
    save: async (name, bytes) => {
      const path = await dialogs.savePath({
        title: 'Export',
        defaultName: name,
        defaultDirectory: fs.places.documents,
      });
      if (path !== null) await fs.write(path, bytes);
      return path !== null;
    },
    pick: async () => {
      const [path] = (await dialogs.openPaths({ files: true, prompt: 'Open' })) ?? [];
      if (path === undefined) return null;
      if (ffmpeg === null) throw new Error('ffmpeg is needed to read this file.');
      return { name: basename(path), sound: await decodeHere(ffmpeg, path, RATE) };
    },
    rest: () => new Promise((done) => setImmediate(done)),
    ...(ffmpeg === null ? {} : { m4a: (sound, title) => m4aHere(ffmpeg, sound, title) }),
    ...(speech ? { speech } : {}),
  };
}

export default defineProgram({
  start: async ({ host, files }) => {
    const file = voiceFile(process.env);
    const [store, own] = await Promise.all([openStore(file), hostOf(host, file)]);
    const session = new VoiceSession(store, own);
    const take = (given: readonly string[]): void => followVoice(session, splitLinks(given).links);
    take(files);
    const stop = shareMenus(
      host.applicationMenu,
      () => voiceMenus(session),
      [store.subscribe, session.view.subscribe],
      report,
    );
    return {
      render: (window) => <VoiceApp window={window} session={session} />,
      open: take,
      end: async () => {
        stop();
        await session.end();
        await store.close?.();
      },
    };
  },
});
