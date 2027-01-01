/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { cleanBase, initialsOf, toneOf } from './transports.js';
import type {
  ChatConversation,
  ChatMessage,
  MessageTransport,
  OutgoingDraft,
  TransportEvent,
  TransportHealth,
} from './types.js';

/**
 * Real Matrix Client-Server v3 transport (open federated messaging + Beeper/Signal/WhatsApp bridges).
 */
export class MatrixTransport implements MessageTransport {
  readonly id = 'matrix';
  readonly kind = 'matrix' as const;
  readonly label = 'Matrix';
  readonly badgeTone = 'accent' as const;
  readonly capabilities = {
    reactions: true,
    attachments: false,
    typing: true,
    readReceipts: true,
    groupChat: true,
  };

  private homeserver = '';
  private token = '';
  private userId = '';
  private connected = false;
  private statusText = 'Not configured';
  private error: string | undefined;
  private roomMessages = new Map<string, ChatMessage[]>();
  private listeners = new Set<(event: TransportEvent) => void>();

  constructor(private readonly fetchFn: typeof fetch = fetch) {}

  status(): TransportHealth {
    return {
      id: this.id,
      kind: this.kind,
      label: this.label,
      badgeTone: this.badgeTone,
      connected: this.connected,
      statusText: this.statusText,
      ...(this.userId ? { accountHandle: this.userId } : {}),
      ...(this.error ? { error: this.error } : {}),
      capabilities: this.capabilities,
    };
  }

  subscribe(listener: (event: TransportEvent) => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  async configure(settings: Readonly<Record<string, string>>): Promise<void> {
    this.homeserver = cleanBase(settings.homeserver ?? '');
    if (settings.token !== undefined) this.token = settings.token;
    if (!this.homeserver || !this.token) {
      await this.disconnect();
      return;
    }
    await this.connect();
  }

  private headers(): Record<string, string> {
    return { 'Content-Type': 'application/json', Authorization: `Bearer ${this.token}` };
  }

  async connect(): Promise<void> {
    if (!this.homeserver || !this.token) return this.disconnect();
    try {
      const res = await this.fetchFn(`${this.homeserver}/_matrix/client/v3/account/whoami`, {
        headers: this.headers(),
      });
      if (!res.ok) throw new Error(`Matrix HTTP ${res.status}`);
      const who = (await res.json()) as { readonly user_id?: string };
      this.userId = who.user_id ?? '';
      this.connected = true;
      this.error = undefined;
      this.statusText = 'Connected';
      for (const fn of this.listeners) fn({ kind: 'status', transportId: this.id });
    } catch (err) {
      this.connected = false;
      this.error = err instanceof Error ? err.message : String(err);
      this.statusText = 'Disconnected';
      for (const fn of this.listeners) fn({ kind: 'status', transportId: this.id });
      throw err;
    }
  }

  async disconnect(): Promise<void> {
    this.connected = false;
    this.userId = '';
    this.statusText = 'Not configured';
    this.error = undefined;
    for (const fn of this.listeners) fn({ kind: 'status', transportId: this.id });
  }

  async listConversations(): Promise<readonly ChatConversation[]> {
    if (!this.connected) return [];
    const res = await this.fetchFn(
      `${this.homeserver}/_matrix/client/v3/sync?timeout=0&filter=${encodeURIComponent(JSON.stringify({ room: { timeline: { limit: 30 } } }))}`,
      { headers: this.headers() },
    );
    if (!res.ok) throw new Error(`Matrix sync HTTP ${res.status}`);
    const data = (await res.json()) as {
      readonly rooms?: { readonly join?: Readonly<Record<string, Record<string, unknown>>> };
    };
    const joined = data.rooms?.join ?? {};
    const list: ChatConversation[] = [];
    for (const [roomId, room] of Object.entries(joined)) {
      const stateEvents = (room.state as { readonly events?: readonly Record<string, unknown>[] })?.events ?? [];
      const timelineEvents = (room.timeline as { readonly events?: readonly Record<string, unknown>[] })?.events ?? [];
      const nameEv = stateEvents.find((e) => e.type === 'm.room.name');
      const title = String((nameEv?.content as { readonly name?: string })?.name ?? roomId);
      const msgs: ChatMessage[] = timelineEvents
        .filter((e) => e.type === 'm.room.message')
        .map((e) => {
          const sender = String(e.sender ?? '');
          const body = String((e.content as { readonly body?: string })?.body ?? '');
          return {
            id: String(e.event_id ?? Math.random().toString(36).slice(2)),
            chatId: `mx:${roomId}`,
            transportId: this.id,
            service: 'matrix',
            senderHandle: sender,
            senderName: sender.replace(/^@([^:]+):.*$/, '$1'),
            fromMe: sender === this.userId,
            text: body,
            sentAt: Number(e.origin_server_ts ?? Date.now()) || Date.now(),
            status: 'delivered',
          };
        });
      this.roomMessages.set(`mx:${roomId}`, msgs);
      const last = msgs.at(-1);
      list.push({
        id: `mx:${roomId}`,
        transportId: this.id,
        service: 'matrix',
        title,
        participants: [{ handle: roomId, displayName: title, initials: initialsOf(title), avatarTone: toneOf(roomId) }],
        isGroup: true,
        lastMessage: last?.text ?? '',
        lastAt: last?.sentAt ?? Date.now(),
        unreadCount: 0,
        pinned: false,
        muted: false,
      });
    }
    return list;
  }

  async loadMessages(chatId: string): Promise<readonly ChatMessage[]> {
    return this.roomMessages.get(chatId) ?? [];
  }

  async sendMessage(chatId: string, draft: OutgoingDraft): Promise<ChatMessage> {
    const roomId = chatId.replace(/^mx:/, '');
    const txn = `yuzu-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    const res = await this.fetchFn(
      `${this.homeserver}/_matrix/client/v3/rooms/${encodeURIComponent(roomId)}/send/m.room.message/${txn}`,
      {
        method: 'PUT',
        headers: this.headers(),
        body: JSON.stringify({ msgtype: 'm.text', body: draft.text }),
      },
    );
    if (!res.ok) throw new Error(`Matrix send HTTP ${res.status}`);
    const out = (await res.json().catch(() => ({}))) as { readonly event_id?: string };
    const msg: ChatMessage = {
      id: out.event_id ?? txn,
      chatId,
      transportId: this.id,
      service: 'matrix',
      senderHandle: this.userId,
      senderName: 'Me',
      fromMe: true,
      text: draft.text,
      sentAt: Date.now(),
      status: 'sent',
    };
    const prev = this.roomMessages.get(chatId) ?? [];
    this.roomMessages.set(chatId, [...prev, msg]);
    return msg;
  }

  async startConversation(handles: readonly string[], text = ''): Promise<ChatConversation> {
    const res = await this.fetchFn(`${this.homeserver}/_matrix/client/v3/createRoom`, {
      method: 'POST',
      headers: this.headers(),
      body: JSON.stringify({ invite: [...handles], is_direct: handles.length === 1 }),
    });
    if (!res.ok) throw new Error(`Matrix createRoom HTTP ${res.status}`);
    const created = (await res.json()) as { readonly room_id: string };
    const chatId = `mx:${created.room_id}`;
    if (text) await this.sendMessage(chatId, { text });
    const title = handles.join(', ') || created.room_id;
    return {
      id: chatId,
      transportId: this.id,
      service: 'matrix',
      title,
      participants: handles.map((h) => ({ handle: h, displayName: h, initials: initialsOf(h), avatarTone: toneOf(h) })),
      isGroup: handles.length > 1,
      lastMessage: text,
      lastAt: Date.now(),
      unreadCount: 0,
      pinned: false,
      muted: false,
    };
  }
}

/** Host-backed SMS / Phone Bridge transport (KDE Connect / ModemManager on Linux). */
export class SmsBridgeTransport implements MessageTransport {
  readonly id = 'sms';
  readonly kind = 'sms' as const;
  readonly label = 'SMS / Phone';
  readonly badgeTone = 'success' as const;
  readonly capabilities = {
    reactions: false,
    attachments: true,
    typing: false,
    readReceipts: false,
    groupChat: false,
  };

  constructor(
    private readonly backend?: {
      readonly available: () => boolean;
      readonly deviceName?: () => string;
      readonly sendSms?: (phone: string, text: string) => Promise<void>;
    },
  ) {}

  status(): TransportHealth {
    const ok = this.backend?.available() ?? false;
    return {
      id: this.id,
      kind: this.kind,
      label: this.label,
      badgeTone: this.badgeTone,
      connected: ok,
      statusText: ok ? (this.backend?.deviceName?.() || 'Phone paired') : 'No paired phone or modem',
      capabilities: this.capabilities,
    };
  }

  async connect(): Promise<void> {}
  async disconnect(): Promise<void> {}
  async listConversations(): Promise<readonly ChatConversation[]> { return []; }
  async loadMessages(): Promise<readonly ChatMessage[]> { return []; }

  async sendMessage(chatId: string, draft: OutgoingDraft): Promise<ChatMessage> {
    const phone = chatId.replace(/^sms:/, '');
    if (!this.backend?.sendSms) throw new Error('SMS bridge is not connected.');
    await this.backend.sendSms(phone, draft.text);
    return {
      id: `sms-${Date.now()}`,
      chatId,
      transportId: this.id,
      service: 'sms',
      senderHandle: 'me',
      senderName: 'Me',
      fromMe: true,
      text: draft.text,
      sentAt: Date.now(),
      status: 'sent',
    };
  }

  async startConversation(handles: readonly string[], text = ''): Promise<ChatConversation> {
    const phone = handles[0]?.trim() ?? '';
    const chatId = `sms:${phone}`;
    if (text && phone) await this.sendMessage(chatId, { text });
    return {
      id: chatId,
      transportId: this.id,
      service: 'sms',
      title: phone,
      participants: [{ handle: phone, displayName: phone, initials: initialsOf(phone), avatarTone: 'success' }],
      isGroup: false,
      lastMessage: text,
      lastAt: Date.now(),
      unreadCount: 0,
      pinned: false,
      muted: false,
    };
  }
}
