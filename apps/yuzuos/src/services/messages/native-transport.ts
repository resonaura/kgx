/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { existsSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  initialsOf,
  toneOf,
  type ChatConversation,
  type ChatMessage,
  type ChatReaction,
  type MessageAttachment,
  type MessageTransport,
  type OutgoingDraft,
  type TapbackKind,
  type TransportEvent,
  type TransportHealth,
} from '@kgx/desktop/programs';
import { systemFolder } from '../../apps/folders.js';
import { createUnixRpcClient, yuzuRuntimeSocket, type UnixRpcClient } from '../continuity/ipc.js';

interface MsgdChat {
  readonly guid: string;
  readonly service: string;
  readonly display_name: string;
  readonly participants: readonly { readonly handle: string; readonly display_name: string }[];
  readonly is_group: boolean;
  readonly last_text: string;
  readonly last_date: number;
  readonly unread_count: number;
  readonly pinned: boolean;
  readonly muted: boolean;
  readonly contact_silenced: boolean;
}

interface MsgdMessage {
  readonly guid: string;
  readonly chat_guid: string;
  readonly service: string;
  readonly sender: string;
  readonly sender_name: string;
  readonly is_from_me: boolean;
  readonly text: string;
  readonly sent_at: number;
  readonly status: 'sending' | 'sent' | 'delivered' | 'read' | 'failed';
  readonly read_at: number;
  readonly reply_to_guid?: string | null;
  readonly edited_at?: number | null;
  readonly unsent?: boolean;
  readonly attachments?: readonly {
    readonly id: string;
    readonly name: string;
    readonly mime: string;
    readonly size: number;
  }[];
  readonly reactions?: readonly {
    readonly kind: string;
    readonly emoji?: string | null;
    readonly sender: string;
    readonly from_me: boolean;
  }[];
}

interface MsgdStatusPayload {
  readonly ok: boolean;
  readonly apns?: {
    readonly connected: boolean;
    readonly ids_bag_ok: boolean;
    readonly token_prefix: string;
  };
  readonly sms?: {
    readonly available: boolean;
    readonly connected: boolean;
    readonly device_name: string;
    readonly error?: string;
  };
  readonly hardware?: { readonly model: string } | null;
}

const VALID_TAPBACKS = new Set<TapbackKind>([
  'love',
  'like',
  'dislike',
  'laugh',
  'emphasis',
  'question',
]);

function mapMsg(m: MsgdMessage, transportId: string): ChatMessage {
  const reactions: ChatReaction[] = (m.reactions ?? []).map((r) => ({
    kind: VALID_TAPBACKS.has(r.kind as TapbackKind) ? (r.kind as TapbackKind) : 'like',
    ...(r.emoji ? { emoji: r.emoji } : {}),
    sender: r.sender,
    fromMe: r.from_me,
  }));
  const attachments: MessageAttachment[] = (m.attachments ?? []).map((a) => ({
    id: a.id,
    name: a.name,
    mime: a.mime,
    size: a.size,
  }));
  return {
    id: m.guid,
    chatId: `msgd:${m.chat_guid}`,
    transportId,
    service: m.service === 'sms' ? 'sms' : 'imessage',
    senderHandle: m.sender,
    senderName: m.sender_name,
    fromMe: m.is_from_me,
    text: m.unsent ? '' : m.text,
    sentAt: m.sent_at,
    status: m.status,
    ...(m.read_at > 0 ? { readAt: m.read_at } : {}),
    ...(m.reply_to_guid ? { replyToId: m.reply_to_guid } : {}),
    ...(m.edited_at ? { editedAt: m.edited_at } : {}),
    ...(m.unsent ? { unsent: true } : {}),
    ...(attachments.length > 0 ? { attachments } : {}),
    ...(reactions.length > 0 ? { reactions } : {}),
  };
}

/**
 * Native Linux `yuzu-msgd` transport uniting IDS/APNs (Blue bubbles) and BlueZ `obexd` MAP SMS
 * (Green bubbles) over `$XDG_RUNTIME_DIR/yuzu/msgd.sock` with SQLite FTS5 search, StatusKit,
 * Tapbacks/custom emoji, inline replies, Edit, Unsend, attachments, and call link creation.
 */
export class YuzuMsgdTransport implements MessageTransport {
  readonly id = 'imessage';
  readonly kind = 'imessage' as const;
  readonly label = 'Messages (IDS + SMS)';
  readonly badgeTone = 'info' as const;
  readonly capabilities = {
    reactions: true,
    attachments: true,
    typing: true,
    readReceipts: true,
    groupChat: true,
  };

  private readonly rpc: UnixRpcClient;
  private readonly listeners = new Set<(event: TransportEvent) => void>();
  private unsubStream: (() => void) | null = null;
  private connected = false;
  private statusText = 'Connecting to yuzu-msgd…';
  private accountHandle = '';
  private error: string | undefined;
  private lastStatus: MsgdStatusPayload | null = null;

  constructor(env: NodeJS.ProcessEnv = process.env, report: (msg: string) => void = () => {}) {
    const hereUrl: string | undefined = import.meta.url;
    const bin =
      systemFolder(env, 'dist/daemons/yuzu-msgd') ??
      (hereUrl
        ? resolve(dirname(fileURLToPath(hereUrl)), '../../..', 'dist/daemons/yuzu-msgd')
        : '');
    this.rpc = createUnixRpcClient({
      socketPath: yuzuRuntimeSocket('msgd.sock', 'YUZU_MSGD_SOCKET', env),
      ...(bin && existsSync(bin) ? { binaryPath: bin } : {}),
      report,
    });
  }

  rawStatus(): MsgdStatusPayload | null {
    return this.lastStatus;
  }

  status(): TransportHealth {
    return {
      id: this.id,
      kind: this.kind,
      label: this.label,
      badgeTone: this.badgeTone,
      connected: this.connected,
      statusText: this.statusText,
      ...(this.accountHandle ? { accountHandle: this.accountHandle } : {}),
      ...(this.error ? { error: this.error } : {}),
      capabilities: this.capabilities,
    };
  }

  subscribe(listener: (event: TransportEvent) => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  private emit(ev: TransportEvent): void {
    for (const fn of this.listeners) fn(ev);
  }

  async connect(): Promise<void> {
    try {
      const st = await this.rpc.call<MsgdStatusPayload>('status', {}, 5000);
      this.lastStatus = st;
      this.connected = st.ok === true;
      this.error = undefined;
      const parts: string[] = [];
      if (st.apns?.connected) parts.push('IDS Online');
      if (st.sms?.connected) parts.push(`SMS (${st.sms.device_name})`);
      this.statusText = parts.length > 0 ? parts.join(' · ') : 'yuzu-msgd ready';
      this.accountHandle = st.hardware?.model ?? 'yuzu-msgd';
      if (!this.unsubStream) {
        this.unsubStream = this.rpc.subscribe((ev) => {
          const kind = String(ev.event ?? '');
          if (
            kind === 'message.incoming' ||
            kind === 'message.created' ||
            kind === 'message.updated'
          ) {
            this.emit({ kind: 'message', transportId: this.id });
          } else if (
            kind === 'chat.updated' ||
            kind === 'chat.read' ||
            kind === 'statuskit.updated'
          ) {
            this.emit({ kind: 'conversations', transportId: this.id });
          }
        });
      }
      this.emit({ kind: 'status', transportId: this.id });
    } catch (err) {
      this.connected = false;
      this.error = err instanceof Error ? err.message : String(err);
      this.statusText = 'yuzu-msgd offline';
      this.emit({ kind: 'status', transportId: this.id });
    }
  }

  async disconnect(): Promise<void> {
    this.unsubStream?.();
    this.unsubStream = null;
    this.connected = false;
    this.statusText = 'Disconnected';
    this.emit({ kind: 'status', transportId: this.id });
  }

  async pairHardware(code: string): Promise<void> {
    await this.rpc.call('pair.hardware', { code });
    await this.connect();
  }

  async listConversations(): Promise<readonly ChatConversation[]> {
    if (!this.connected) await this.connect();
    if (!this.connected) return [];
    const { chats } = await this.rpc.call<{ readonly chats: readonly MsgdChat[] }>('chats.list', {
      limit: 100,
    });
    return chats.map((c): ChatConversation => ({
      id: `msgd:${c.guid}`,
      transportId: this.id,
      service: c.service === 'sms' ? 'sms' : 'imessage',
      title: c.display_name,
      participants: c.participants.map((p) => ({
        handle: p.handle,
        displayName: p.display_name,
        initials: initialsOf(p.display_name),
        avatarTone: toneOf(p.handle),
      })),
      isGroup: c.is_group,
      lastMessage: c.last_text,
      lastAt: c.last_date,
      unreadCount: c.unread_count,
      pinned: c.pinned,
      muted: c.muted,
      contactSilenced: c.contact_silenced,
    }));
  }

  async loadMessages(chatId: string, limit = 80): Promise<readonly ChatMessage[]> {
    const guid = chatId.replace(/^msgd:/, '');
    const { messages } = await this.rpc.call<{ readonly messages: readonly MsgdMessage[] }>(
      'messages.list',
      { chat_guid: guid, limit },
    );
    await this.rpc.call('chats.mark_read', { chat_guid: guid }).catch(() => undefined);
    return messages.map((m) => mapMsg(m, this.id));
  }

  async searchMessages(query: string): Promise<readonly ChatMessage[]> {
    if (!this.connected || !query.trim()) return [];
    const { messages } = await this.rpc.call<{ readonly messages: readonly MsgdMessage[] }>(
      'messages.search',
      { query, limit: 40 },
    );
    return messages.map((m) => mapMsg(m, this.id));
  }

  async sendMessage(chatId: string, draft: OutgoingDraft): Promise<ChatMessage> {
    const guid = chatId.replace(/^msgd:/, '');
    const uploaded: { id: string; name: string; mime: string; size: number }[] = [];
    for (const att of draft.attachments ?? []) {
      const b64 = att.data?.includes(',') ? att.data.split(',')[1] : att.data;
      if (b64) {
        const stored = await this.rpc.call<{
          id: string;
          name: string;
          mime: string;
          size: number;
        }>('attachments.put', { name: att.name, mime: att.mime, data_base64: b64 });
        uploaded.push(stored);
      }
    }
    const { message } = await this.rpc.call<{ readonly message: MsgdMessage }>('messages.send', {
      chat_guid: guid,
      text: draft.text,
      ...(draft.replyToId ? { reply_to_guid: draft.replyToId } : {}),
      ...(draft.service ? { service: draft.service } : {}),
      ...(uploaded.length > 0 ? { attachments: uploaded } : {}),
    });
    return mapMsg(message, this.id);
  }

  async editMessage(_chatId: string, messageId: string, text: string): Promise<void> {
    await this.rpc.call('messages.edit', { guid: messageId, text });
  }

  async unsendMessage(_chatId: string, messageId: string): Promise<void> {
    await this.rpc.call('messages.unsend', { guid: messageId });
  }

  async sendReaction(
    _chatId: string,
    messageId: string,
    kind: TapbackKind,
    remove = false,
    emoji?: string,
  ): Promise<void> {
    await this.rpc.call('messages.react', {
      guid: messageId,
      kind: emoji ? 'custom' : kind,
      ...(emoji ? { emoji } : {}),
      remove,
    });
  }

  async startCall(chatId: string, video: boolean): Promise<string> {
    const guid = chatId.replace(/^msgd:/, '');
    const { url } = await this.rpc.call<{ readonly url: string }>('calls.start', {
      chat_guid: guid,
      video,
    });
    return url;
  }

  async startConversation(handles: readonly string[], text = ''): Promise<ChatConversation> {
    const { chat } = await this.rpc.call<{ readonly chat: MsgdChat }>('chats.create', {
      handles,
      text,
    });
    return {
      id: `msgd:${chat.guid}`,
      transportId: this.id,
      service: chat.service === 'sms' ? 'sms' : 'imessage',
      title: chat.display_name,
      participants: chat.participants.map((p) => ({
        handle: p.handle,
        displayName: p.display_name,
        initials: initialsOf(p.display_name),
        avatarTone: toneOf(p.handle),
      })),
      isGroup: chat.is_group,
      lastMessage: chat.last_text,
      lastAt: chat.last_date,
      unreadCount: chat.unread_count,
      pinned: chat.pinned,
      muted: chat.muted,
      contactSilenced: chat.contact_silenced,
    };
  }

  dispose(): void {
    this.unsubStream?.();
    this.unsubStream = null;
  }
}

/** Reports live BlueZ `obexd` MAP SMS status exposed by `yuzu-msgd` (zero external CLI binaries). */
export class YuzuBluetoothSmsTransport implements MessageTransport {
  readonly id = 'sms';
  readonly kind = 'sms' as const;
  readonly label = 'Bluetooth SMS (MAP)';
  readonly badgeTone = 'success' as const;
  readonly capabilities = {
    reactions: false,
    attachments: true,
    typing: false,
    readReceipts: false,
    groupChat: false,
  };

  constructor(private readonly msgd: YuzuMsgdTransport) {}

  status(): TransportHealth {
    const sms = this.msgd.rawStatus()?.sms;
    return {
      id: this.id,
      kind: this.kind,
      label: this.label,
      badgeTone: this.badgeTone,
      connected: sms?.connected === true,
      statusText: sms?.connected
        ? sms.device_name || 'Bluetooth MAP Connected'
        : (sms?.error ?? 'Pair a phone with Bluetooth MAP'),
      capabilities: this.capabilities,
    };
  }

  async connect(): Promise<void> {
    await this.msgd.connect();
  }
  async disconnect(): Promise<void> {}
  async listConversations(): Promise<readonly ChatConversation[]> {
    // Unified into `YuzuMsgdTransport` by normalized E.164 handles.
    return [];
  }
  async loadMessages(): Promise<readonly ChatMessage[]> {
    return [];
  }
  async sendMessage(chatId: string, draft: OutgoingDraft): Promise<ChatMessage> {
    return this.msgd.sendMessage(chatId, { ...draft, service: 'sms' });
  }
  async startConversation(handles: readonly string[], text = ''): Promise<ChatConversation> {
    return this.msgd.startConversation(handles, text);
  }
}
