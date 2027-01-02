/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import {
  DemoMessagesTransport,
  MessagesApp,
  MessagesSession,
} from '../../programs/messages/index.js';
import {
  createMockMediaProvider,
  createMoviesSession,
  MoviesApp,
  type MoviesSession,
} from '../../programs/movies/index.js';
import {
  createWebMirrorProvider,
  PhoneMirrorApp,
  PhoneMirrorSession,
} from '../../programs/phone-mirror/index.js';
import { useProgramWindow, type Props } from '../window.js';

export const MessagesView = React.memo(function MessagesView({
  session,
  cleanStart = false,
  ...props
}: Props & { readonly session?: MessagesSession; readonly cleanStart?: boolean }) {
  const { notifications } = props.system.ports;
  const own = React.useMemo(() => {
    if (session) return session;
    if (cleanStart) {
      const made = new MessagesSession(
        {
          openLink: (url) => {
            if (typeof window !== 'undefined') window.open(url, '_blank', 'noopener');
          },
        },
        [],
      );
      void made.start();
      return made;
    }
    const demo = new DemoMessagesTransport({
      onIncomingMessage: (msg, title) => {
        notifications.post?.({
          appId: 'messages',
          appName: 'Messages',
          title,
          body: msg.text,
          sender: msg.senderHandle,
          quickReply: { placeholder: 'Reply…', submitLabel: 'Send' },
          open: () => props.system.ports.apps.launch('messages'),
          onReply: (replyText) => {
            void demo.sendMessage(msg.chatId, { text: replyText }).then(() => made.refresh());
          },
        });
      },
    });
    const made = new MessagesSession(
      {
        openLink: (url) => {
          if (typeof window !== 'undefined') window.open(url, '_blank', 'noopener');
        },
      },
      [demo],
    );
    void made.start();
    return made;
  }, [session, cleanStart, notifications, props.system.ports.apps]);
  React.useEffect(() => (session ? undefined : () => own.dispose()), [session, own]);
  return <MessagesApp window={useProgramWindow(props)} session={own} />;
});

let sharedMockMirror: PhoneMirrorSession | null = null;

/** Shared browser Phone Mirror session (honest disconnected state — zero pseudo-OS simulation). */
export function testbenchMirrorSession(): PhoneMirrorSession {
  if (!sharedMockMirror) {
    sharedMockMirror = new PhoneMirrorSession(createWebMirrorProvider(), {
      readClipboard: async () => {
        try {
          return (await navigator.clipboard?.readText()) ?? null;
        } catch {
          return null;
        }
      },
      writeClipboard: async (text) => {
        try {
          await navigator.clipboard?.writeText(text);
        } catch {
          // Clipboard blocked in restricted browser contexts.
        }
      },
    });
  }
  return sharedMockMirror;
}

export const PhoneMirrorView = React.memo(function PhoneMirrorView({
  session,
  ...props
}: Props & { readonly session?: PhoneMirrorSession }) {
  const active = session ?? testbenchMirrorSession();
  return <PhoneMirrorApp window={useProgramWindow(props)} session={active} />;
});

let sharedMockMovies: MoviesSession | null = null;
let sharedLiveMovies: MoviesSession | null = null;

/** Shared Browser-Testbench-ONLY Movies session with interactive multi-source playback & local recommender. */
export function testbenchMoviesSession(): MoviesSession {
  if (!sharedMockMovies) {
    sharedMockMovies = createMoviesSession(createMockMediaProvider());
  }
  return sharedMockMovies;
}

/** Shared live Movies session (real Cinemeta/IMDb/regional/Wikidata metadata, zero demo seed fallback). */
export function liveMoviesSession(): MoviesSession {
  if (!sharedLiveMovies) {
    sharedLiveMovies = createMoviesSession(
      createMockMediaProvider({ liveMetadata: true, noSeedFallback: true }),
    );
  }
  return sharedLiveMovies;
}

export const MoviesView = React.memo(function MoviesView({
  session,
  cleanStart = false,
  ...props
}: Props & { readonly session?: MoviesSession; readonly cleanStart?: boolean }) {
  const active = session ?? (cleanStart ? liveMoviesSession() : testbenchMoviesSession());
  return <MoviesApp window={useProgramWindow(props)} session={active} />;
});
