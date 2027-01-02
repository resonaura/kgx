/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { basename, dirname, join } from 'node:path';
import { EMPTY_VOICE, lost, openKeptVoice, type VoiceStore } from '@kgx/desktop/data';
import {
  followVoice,
  splitLinks,
  VoiceApp,
  voiceMenus,
  VoiceSession,
  type AppleAccount,
  type VoiceHost,
} from '@kgx/desktop/programs';
import { connectVoice } from '@kgx/yuzu-data/client';
import type { YuzuHost } from '@kgx/yuzu-host';
import { defineProgram } from '@kgx/yuzu-host/program';
import { voiceFile } from '../../src/apps/folders.js';
import { shareMenus } from '../../src/host/menus.js';
import { settingsFrom } from '../../src/host/settings.js';
import { openApple } from '../../src/services/apple/account.js';
import { askPermission, reportPrivacyActivity } from '../../src/services/privacy/ask.js';
import { decodeBytesHere, decodeHere, m4aHere, soundsIn } from '../../src/services/voice/files.js';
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
    return await openKeptVoice(await connectVoice({ file }));
  } catch (error) {
    report(error);
    return openKeptVoice(lost(EMPTY_VOICE, `${reasonOf(error)} New recordings are not kept.`));
  }
}

async function hostOf(
  { dialogs, fs, ipc }: YuzuHost,
  file: string,
  apple: AppleAccount,
  readWhisper: () => import('@kgx/desktop').WhisperWishes,
): Promise<VoiceHost> {
  const { env } = process;
  const [ffmpeg, speech] = await Promise.all([
    commandOf('ffmpeg', env),
    speechHere(env, readWhisper),
  ]);
  return {
    files: soundsIn(join(dirname(file), 'sounds')),
    apple,
    listen: async (rate, listener) => {
      if (!(await askPermission('microphone', SELF, env, ipc))) return null;
      reportPrivacyActivity(ipc, { kind: 'microphone', active: true, app: SELF });
      try {
        const going = await listenHere(
          rate,
          {
            heard: listener.heard,
            gone: () => {
              reportPrivacyActivity(ipc, { kind: 'microphone', active: false, app: SELF });
              listener.gone();
            },
          },
          SELF,
        );
        return {
          stop: () => {
            reportPrivacyActivity(ipc, { kind: 'microphone', active: false, app: SELF });
            return going.stop();
          },
        };
      } catch (err) {
        reportPrivacyActivity(ipc, { kind: 'microphone', active: false, app: SELF });
        throw err;
      }
    },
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
    ...(ffmpeg === null
      ? {}
      : {
          m4a: (sound, title) => m4aHere(ffmpeg, sound, title),
          decodeAudio: (bytes, name) => decodeBytesHere(ffmpeg, bytes, name, RATE),
        }),
    ...(speech ? { speech } : {}),
  };
}

export default defineProgram({
  start: async ({ host, desktop, files }) => {
    const file = voiceFile(process.env);
    const settings = settingsFrom(desktop, report);
    const { account: apple, stop: leaveApple } = openApple(process.env, report, {
      id: 'drive',
      wishes: settings,
    });
    const [store, own] = await Promise.all([
      openStore(file),
      hostOf(host, file, apple, () => settings.state().wishes.whisper),
    ]);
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
        reportPrivacyActivity(host.ipc, { kind: 'microphone', active: false, app: SELF });
        stop();
        await session.end();
        leaveApple();
        await store.close?.();
      },
    };
  },
});
