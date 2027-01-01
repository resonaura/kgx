/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import {
  DemoMessagesTransport,
  MessagesApp,
  MessagesSession,
} from '../../programs/messages/index.js';
import {
  createWebMirrorProvider,
  PhoneMirrorApp,
  PhoneMirrorSession,
} from '../../programs/phone-mirror/index.js';
import { useProgramWindow, type Props } from '../window.js';

export const MessagesView = React.memo(function MessagesView({
  session,
  ...props
}: Props & { readonly session?: MessagesSession }) {
  const { notifications } = props.system.ports;
  const own = React.useMemo(() => {
    if (session) return session;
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
  }, [session, notifications, props.system.ports.apps]);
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
