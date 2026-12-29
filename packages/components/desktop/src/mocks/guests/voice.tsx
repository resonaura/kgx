/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import type { MediaPrivacyPort } from '../../privacy/ports.js';
import {
  firstSound,
  firstVoice,
  followVoice,
  openVoice,
  VoiceApp,
  voiceMenus,
  VoiceSession,
  type VoiceHost,
} from '../../programs/voice/index.js';
import { RATES } from '../../programs/voice/library/types.js';
import type { Guest, GuestHome } from '../guests.js';
import { decodeOnPage, m4aOnPage, makesAac } from '../voice/code.js';
import { listenOnPage } from '../voice/listen.js';
import { playOnPage } from '../voice/play.js';
import { soundsOnPage } from '../voice/sounds.js';
import { speechOnPage } from '../voice/speech.js';
import { useProgramWindow, type Props } from '../window.js';

const Voice = React.memo(function Voice({
  session,
  ...props
}: Props & { readonly session: VoiceSession }) {
  return <VoiceApp window={useProgramWindow(props)} session={session} />;
});

const AUDIO = ['wav', 'mp3', 'm4a', 'aac', 'ogg', 'oga', 'opus', 'flac', 'webm', 'mp4'];

export function voiceGuest({ keep, dialogs, io }: GuestHome): Guest {
  let privacy: MediaPrivacyPort | undefined;
  const speech = speechOnPage();
  const host: { -readonly [Key in keyof VoiceHost]: VoiceHost[Key] } = {
    files: soundsOnPage(firstSound),
    listen: (rate, listener) => listenOnPage(rate, listener, privacy),
    play: playOnPage,
    save: async (name, bytes) => {
      const path = await dialogs.savePath({ defaultName: name, prompt: 'Save' });
      if (path) await io.write(path, bytes);
      return Boolean(path);
    },
    pick: async () => {
      const [path] =
        (await dialogs.openPaths({
          prompt: 'Open',
          filters: [{ name: 'Audio', extensions: AUDIO }],
          hostAccept: 'audio/*',
        })) ?? [];
      if (path === undefined) return null;
      const sound = await decodeOnPage(await io.read(path), RATES.full);
      return { name: path.slice(path.lastIndexOf('/') + 1), sound };
    },
    rest: () => new Promise((done) => setTimeout(done, 0)),
    ...(speech ? { speech } : {}),
  };
  void makesAac().then(
    (makes) => {
      if (makes) host.m4a = m4aOnPage;
    },
    // Without it there are still two other kinds of files.
    () => undefined,
  );
  const session = new VoiceSession(openVoice(keep('voice'), firstVoice), host);
  return {
    id: 'voice',
    open: (links) => followVoice(session, links),
    draw: (props) => <Voice {...props} session={session} />,
    menus: () => voiceMenus(session),
    start: (system) => {
      privacy = system.ports.mediaPrivacy;
      return () => session.deck.stop();
    },
    end: () => void session.end(),
  };
}
