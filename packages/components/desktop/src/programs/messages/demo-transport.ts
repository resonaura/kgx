/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { initialsOf, toneOf } from './transports.js';
import type {
  ChatConversation,
  ChatMessage,
  MessageTransport,
  OutgoingDraft,
  TapbackKind,
  TransportEvent,
  TransportHealth,
} from './types.js';

export interface DemoMessagesCallbacks {
  readonly onIncomingMessage?: (msg: ChatMessage, convTitle: string) => void;
}

/**
 * Interactive Browser-Testbench-ONLY demo transport showcasing Blue (IDS) and Green (SMS)
 * conversations, Tapbacks + custom emoji, inline replies, Focus StatusKit banner, edit/unsend,
 * and live simulated typing + Quick Reply notifications. NEVER registered in real Linux YuzuOS.
 */
export class DemoMessagesTransport implements MessageTransport {
  readonly id = 'imessage';
  readonly kind = 'imessage' as const;
  readonly label = 'Native Messages';
  readonly badgeTone = 'info' as const;
  readonly capabilities = {
    reactions: true,
    attachments: true,
    typing: true,
    readReceipts: true,
    groupChat: true,
  };

  private readonly now = Date.now();
  private conversations: ChatConversation[];
  private history = new Map<string, ChatMessage[]>();
  private listeners = new Set<(event: TransportEvent) => void>();
  private timers: ReturnType<typeof setTimeout>[] = [];

  constructor(private readonly callbacks: DemoMessagesCallbacks = {}) {
    const m = 60_000;
    this.conversations = [
      {
        id: 'demo:nadia',
        transportId: this.id,
        service: 'imessage',
        title: 'Nadia Mercer',
        participants: [
          {
            handle: 'nadia@example.com',
            displayName: 'Nadia Mercer',
            initials: 'NM',
            avatarTone: 'info',
          },
        ],
        isGroup: false,
        lastMessage: 'See you at 7! Bringing coffee ☕',
        lastAt: this.now - 4 * m,
        unreadCount: 1,
        pinned: true,
        muted: false,
        contactSilenced: true,
      },
      {
        id: 'demo:studio',
        transportId: this.id,
        service: 'imessage',
        title: 'YuzuOS Design',
        participants: [
          {
            handle: 'daniil@icloud.com',
            displayName: 'Daniil',
            initials: 'DA',
            avatarTone: 'accent',
          },
          { handle: 'mira@icloud.com', displayName: 'Mira', initials: 'MI', avatarTone: 'warning' },
        ],
        isGroup: true,
        lastMessage: 'Liquid glass bubbles look super clean',
        lastAt: this.now - 38 * m,
        unreadCount: 0,
        pinned: true,
        muted: false,
      },
      {
        id: 'demo:carrier',
        transportId: this.id,
        service: 'sms',
        title: '+1 (604) 555-0192',
        participants: [
          {
            handle: '+16045550192',
            displayName: '+1 (604) 555-0192',
            initials: '60',
            avatarTone: 'success',
          },
        ],
        isGroup: false,
        lastMessage: 'Your package has been delivered at the front desk.',
        lastAt: this.now - 140 * m,
        unreadCount: 0,
        pinned: false,
        muted: false,
      },
    ];
    this.history.set('demo:nadia', [
      {
        id: 'm1',
        chatId: 'demo:nadia',
        transportId: this.id,
        service: 'imessage',
        senderHandle: 'nadia@example.com',
        senderName: 'Nadia Mercer',
        fromMe: false,
        text: 'Hey! Are we still on for tonight?',
        sentAt: this.now - 12 * m,
        status: 'read',
      },
      {
        id: 'm2',
        chatId: 'demo:nadia',
        transportId: this.id,
        service: 'imessage',
        senderHandle: 'me',
        senderName: 'Me',
        fromMe: true,
        text: 'Yes! Just wrapped up the YuzuOS update.',
        sentAt: this.now - 8 * m,
        status: 'read',
        readAt: this.now - 6 * m,
        replyToId: 'm1',
        reactions: [
          { kind: 'love', sender: 'Nadia Mercer', fromMe: false },
          { kind: 'like', sender: 'Nadia Mercer', fromMe: false, emoji: '🔥' },
        ],
      },
      {
        id: 'm3',
        chatId: 'demo:nadia',
        transportId: this.id,
        service: 'imessage',
        senderHandle: 'nadia@example.com',
        senderName: 'Nadia Mercer',
        fromMe: false,
        text: 'See you at 7! Bringing coffee ☕',
        sentAt: this.now - 4 * m,
        status: 'delivered',
      },
    ]);
    this.history.set('demo:studio', [
      {
        id: 's1',
        chatId: 'demo:studio',
        transportId: this.id,
        service: 'imessage',
        senderHandle: 'daniil@icloud.com',
        senderName: 'Daniil',
        fromMe: false,
        text: 'Liquid glass bubbles look super clean',
        sentAt: this.now - 38 * m,
        status: 'read',
      },
    ]);
    this.history.set('demo:carrier', [
      {
        id: 'c1',
        chatId: 'demo:carrier',
        transportId: this.id,
        service: 'sms',
        senderHandle: '+16045550192',
        senderName: '+1 (604) 555-0192',
        fromMe: false,
        text: 'Your package has been delivered at the front desk.',
        sentAt: this.now - 140 * m,
        status: 'delivered',
      },
    ]);
  }

  private emit(event: TransportEvent): void {
    for (const fn of this.listeners) fn(event);
  }

  status(): TransportHealth {
    return {
      id: this.id,
      kind: this.kind,
      label: this.label,
      badgeTone: this.badgeTone,
      connected: true,
      statusText: 'Testbench Preview',
      accountHandle: 'demo@yuzuos.local',
      capabilities: this.capabilities,
    };
  }

  subscribe(listener: (event: TransportEvent) => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  async connect(): Promise<void> {}
  async disconnect(): Promise<void> {}
  async listConversations(): Promise<readonly ChatConversation[]> {
    return this.conversations;
  }
  async loadMessages(chatId: string): Promise<readonly ChatMessage[]> {
    return this.history.get(chatId) ?? [];
  }

  async sendMessage(chatId: string, draft: OutgoingDraft): Promise<ChatMessage> {
    const conv = this.conversations.find((c) => c.id === chatId);
    const msg: ChatMessage = {
      id: `demo-${Date.now()}`,
      chatId,
      transportId: this.id,
      service: conv?.service ?? 'imessage',
      senderHandle: 'me',
      senderName: 'Me',
      fromMe: true,
      text: draft.text,
      sentAt: Date.now(),
      status: 'delivered',
      ...(draft.attachments ? { attachments: draft.attachments } : {}),
      ...(draft.replyToId ? { replyToId: draft.replyToId } : {}),
    };
    this.history.set(chatId, [...(this.history.get(chatId) ?? []), msg]);
    this.conversations = this.conversations.map((c) =>
      c.id === chatId ? { ...c, lastMessage: draft.text, lastAt: msg.sentAt, unreadCount: 0 } : c,
    );

    // Browser Testbench interactive typing + live reply preview
    if (chatId === 'demo:nadia') {
      this.scheduleDemoReply(chatId, draft.text);
    }
    return msg;
  }

  private scheduleDemoReply(chatId: string, echoed: string): void {
    const t1 = setTimeout(() => {
      this.conversations = this.conversations.map((c) =>
        c.id === chatId ? { ...c, typing: true } : c,
      );
      this.emit({ kind: 'conversations', transportId: this.id, chatId });
    }, 500);
    const t2 = setTimeout(() => {
      const reply: ChatMessage = {
        id: `demo-reply-${Date.now()}`,
        chatId,
        transportId: this.id,
        service: 'imessage',
        senderHandle: 'nadia@example.com',
        senderName: 'Nadia Mercer',
        fromMe: false,
        text: `Got it ("${echoed.slice(0, 36)}") — see you soon!`,
        sentAt: Date.now(),
        status: 'delivered',
      };
      this.history.set(chatId, [...(this.history.get(chatId) ?? []), reply]);
      this.conversations = this.conversations.map((c) =>
        c.id === chatId
          ? { ...c, typing: false, lastMessage: reply.text, lastAt: reply.sentAt }
          : c,
      );
      this.emit({ kind: 'message', transportId: this.id, chatId, message: reply });
      this.callbacks.onIncomingMessage?.(reply, 'Nadia Mercer');
    }, 1800);
    this.timers.push(t1, t2);
  }

  async sendReaction(
    chatId: string,
    messageId: string,
    kind: TapbackKind,
    remove = false,
    emoji?: string,
  ): Promise<void> {
    const list = this.history.get(chatId) ?? [];
    const match = (r: { fromMe: boolean; kind: TapbackKind; emoji?: string }) =>
      r.fromMe && (emoji ? r.emoji === emoji : !r.emoji && r.kind === kind);
    this.history.set(
      chatId,
      list.map((m) => {
        if (m.id !== messageId) return m;
        const prev = (m.reactions ?? []).filter((r) => !match(r));
        return {
          ...m,
          reactions: remove
            ? prev
            : [...prev, { kind, sender: 'Me', fromMe: true, ...(emoji ? { emoji } : {}) }],
        };
      }),
    );
  }

  async editMessage(chatId: string, messageId: string, text: string): Promise<void> {
    const list = this.history.get(chatId) ?? [];
    this.history.set(
      chatId,
      list.map((m) => (m.id === messageId ? { ...m, text, editedAt: Date.now() } : m)),
    );
  }

  async unsendMessage(chatId: string, messageId: string): Promise<void> {
    const list = this.history.get(chatId) ?? [];
    this.history.set(
      chatId,
      list.map((m) => (m.id === messageId ? { ...m, text: '', unsent: true } : m)),
    );
  }

  async startCall(chatId: string, video: boolean): Promise<string> {
    return `https://meet.yuzuos.local/${encodeURIComponent(chatId)}?mode=${video ? 'video' : 'audio'}`;
  }

  async startConversation(handles: readonly string[], text = ''): Promise<ChatConversation> {
    const title = handles.join(', ');
    const id = `demo:${Date.now()}`;
    const isPhone = handles.every((h) => /^\+?[\d\s()-]{7,}$/.test(h));
    const conv: ChatConversation = {
      id,
      transportId: this.id,
      service: isPhone ? 'sms' : 'imessage',
      title,
      participants: handles.map((h) => ({
        handle: h,
        displayName: h,
        initials: initialsOf(h),
        avatarTone: toneOf(h),
      })),
      isGroup: handles.length > 1,
      lastMessage: text,
      lastAt: Date.now(),
      unreadCount: 0,
      pinned: false,
      muted: false,
    };
    this.conversations = [conv, ...this.conversations];
    this.history.set(id, []);
    if (text) await this.sendMessage(id, { text });
    return conv;
  }

  dispose(): void {
    for (const t of this.timers) clearTimeout(t);
    this.timers = [];
  }
}
