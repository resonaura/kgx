/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { describe, expect, it } from 'vitest';
import {
  DemoMessagesTransport,
  IMessageTransport,
  MatrixTransport,
  MessagesSession,
  type ChatConversation,
  type ChatMessage,
  type MessageTransport,
} from '../../src/programs/messages/index.js';

describe('Messages app (iMessage + pluggable transports)', () => {
  it('routes messages, tapbacks, pin/mute, and custom plugin transports cleanly', async () => {
    const demo = new DemoMessagesTransport();
    const customSent: string[] = [];
    const customTransport: MessageTransport = {
      id: 'signal-plugin',
      kind: 'signal',
      label: 'Signal',
      badgeTone: 'accent',
      capabilities: {
        reactions: true,
        attachments: false,
        typing: false,
        readReceipts: true,
        groupChat: true,
      },
      status: () => ({
        id: 'signal-plugin',
        kind: 'signal',
        label: 'Signal',
        badgeTone: 'accent',
        connected: true,
        statusText: 'Connected',
        capabilities: {
          reactions: true,
          attachments: false,
          typing: false,
          readReceipts: true,
          groupChat: true,
        },
      }),
      connect: async () => {},
      disconnect: async () => {},
      listConversations: async (): Promise<readonly ChatConversation[]> => [
        {
          id: 'sig:1',
          transportId: 'signal-plugin',
          service: 'signal',
          title: 'Security Ops',
          participants: [{ handle: '+1555', displayName: 'Security Ops', initials: 'SO', avatarTone: 'accent' }],
          isGroup: false,
          lastMessage: 'Key rotated',
          lastAt: Date.now() - 1000,
          unreadCount: 1,
          pinned: false,
          muted: false,
        },
      ],
      loadMessages: async (): Promise<readonly ChatMessage[]> => [],
      sendMessage: async (chatId, draft): Promise<ChatMessage> => {
        customSent.push(`${chatId}:${draft.text}`);
        return {
          id: 'sig-m1',
          chatId,
          transportId: 'signal-plugin',
          service: 'signal',
          senderHandle: 'me',
          senderName: 'Me',
          fromMe: true,
          text: draft.text,
          sentAt: Date.now(),
          status: 'sent',
        };
      },
      startConversation: async (handles) => ({
        id: `sig:${handles[0]}`,
        transportId: 'signal-plugin',
        service: 'signal',
        title: handles.join(', '),
        participants: [],
        isGroup: false,
        lastAt: Date.now(),
        unreadCount: 0,
        pinned: false,
        muted: false,
      }),
    };

    const session = new MessagesSession({}, [demo, customTransport]);
    await session.start();
    expect(session.state.state().conversations.some((c) => c.id === 'demo:nadia')).toBe(true);
    expect(session.state.state().conversations.some((c) => c.id === 'sig:1')).toBe(true);

    await session.selectChat('sig:1');
    await session.send('Verified');
    expect(customSent).toEqual(['sig:1:Verified']);

    await session.selectChat('demo:nadia');
    await session.toggleTapback('m3', 'like');
    const reacted = session.state.state().messages.find((m) => m.id === 'm3');
    expect(reacted?.reactions?.some((r) => r.kind === 'like' && r.fromMe)).toBe(true);

    session.toggleMute('demo:nadia');
    expect(session.state.state().conversations.find((c) => c.id === 'demo:nadia')?.muted).toBe(true);
    session.dispose();
  });

  it('connects BlueBubbles iMessage bridge and Matrix homeserver via HTTP API', async () => {
    const fetchMock: typeof fetch = async (input) => {
      const url = String(input);
      if (url.includes('/api/v1/ping')) {
        return new Response(JSON.stringify({ data: { handle: 'andrii@icloud.com' } }), { status: 200 });
      }
      if (url.includes('/api/v1/chat/query')) {
        return new Response(
          JSON.stringify({
            data: [
              {
                guid: 'iMessage;-;nadia@example.com',
                displayName: 'Nadia',
                participants: [{ address: 'nadia@example.com', displayName: 'Nadia' }],
                lastMessage: { text: 'Hi!', dateCreated: 1700000000000 },
              },
            ],
          }),
          { status: 200 },
        );
      }
      if (url.includes('/_matrix/client/v3/account/whoami')) {
        return new Response(JSON.stringify({ user_id: '@andrii:matrix.org' }), { status: 200 });
      }
      if (url.includes('/_matrix/client/v3/sync')) {
        return new Response(
          JSON.stringify({
            rooms: {
              join: {
                '!room1:matrix.org': {
                  state: { events: [{ type: 'm.room.name', content: { name: 'Yuzu Dev' } }] },
                  timeline: {
                    events: [
                      {
                        type: 'm.room.message',
                        event_id: '$ev1',
                        sender: '@mate:matrix.org',
                        origin_server_ts: 1700000001000,
                        content: { body: 'Build green' },
                      },
                    ],
                  },
                },
              },
            },
          }),
          { status: 200 },
        );
      }
      return new Response('{}', { status: 200 });
    };

    const imsg = new IMessageTransport(fetchMock);
    const mx = new MatrixTransport(fetchMock);
    await imsg.configure({ mode: 'bluebubbles', serverUrl: 'https://bb.local:1234', password: 'secret' });
    await mx.configure({ homeserver: 'https://matrix.org', token: 'syt_token' });

    expect(imsg.status().connected).toBe(true);
    expect(imsg.status().accountHandle).toBe('andrii@icloud.com');
    const imsgChats = await imsg.listConversations();
    expect(imsgChats[0]?.service).toBe('imessage');
    expect(imsgChats[0]?.title).toBe('Nadia');

    expect(mx.status().connected).toBe(true);
    const mxChats = await mx.listConversations();
    expect(mxChats[0]?.title).toBe('Yuzu Dev');
    expect((await mx.loadMessages('mx:!room1:matrix.org'))[0]?.text).toBe('Build green');
  });
});
