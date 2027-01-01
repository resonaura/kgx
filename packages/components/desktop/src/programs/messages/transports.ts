/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type {
  ChatConversation,
  ChatMessage,
  ChatParticipant,
  LocalBridgeStatus,
  MessageTransport,
  OutgoingDraft,
  TapbackKind,
  TransportEvent,
  TransportHealth,
} from './types.js';

const TONES: readonly ChatParticipant['avatarTone'][] = ['accent', 'info', 'success', 'warning', 'critical'];

export function initialsOf(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length >= 2) return `${parts[0]![0] ?? ''}${parts[1]![0] ?? ''}`.toUpperCase();
  return name.replace(/^\+/, '').slice(0, 2).toUpperCase() || '?';
}

export function toneOf(seed: string): ChatParticipant['avatarTone'] {
  let hash = 0;
  for (let i = 0; i < seed.length; i += 1) hash = (hash * 31 + seed.charCodeAt(i)) >>> 0;
  return TONES[hash % TONES.length] ?? 'info';
}

const TAPBACK_BB: Readonly<Record<TapbackKind, string>> = {
  love: 'love',
  like: 'like',
  dislike: 'dislike',
  laugh: 'laugh',
  emphasis: 'emphasize',
  question: 'question',
};

export const cleanBase = (url: string): string => url.trim().replace(/\/+$/, '');

/**
 * Real iMessage + SMS Forwarding transport supporting:
 * 1) BlueBubbles Server REST bridge (production macOS relay with iMessage + SMS + Tapbacks + attachments)
 * 2) Local OpenBubbles / `rustpush` HTTP bridge daemon (`mode: 'openbubbles'`)
 */
export class IMessageTransport implements MessageTransport {
  readonly id = 'imessage';
  readonly kind = 'imessage' as const;
  readonly label = 'iMessage';
  readonly badgeTone = 'info' as const;
  readonly capabilities = {
    reactions: true,
    attachments: true,
    typing: true,
    readReceipts: true,
    groupChat: true,
  };

  private mode: 'bluebubbles' | 'openbubbles' = 'bluebubbles';
  private serverUrl = '';
  private password = '';
  private connected = false;
  private statusText = 'Not configured';
  private error: string | undefined;
  private accountHandle: string | undefined;
  private bridgeStatusData: LocalBridgeStatus | undefined;
  private listeners = new Set<(event: TransportEvent) => void>();

  constructor(private readonly fetchFn: typeof fetch = fetch) {}

  bridgeStatus(): LocalBridgeStatus | undefined {
    return this.bridgeStatusData;
  }

  private parseBridgeStatus(raw: Record<string, unknown>): LocalBridgeStatus | undefined {
    if (typeof raw.running !== 'boolean') return undefined;
    const idsBag = (raw.idsBag ?? {}) as { readonly ok?: boolean };
    const apns = (raw.apns ?? {}) as { readonly connected?: boolean; readonly tokenPrefix?: string };
    const hw = raw.hardware as { readonly model?: string } | null | undefined;
    const relay = raw.relay as {
      readonly kind?: 'mac-relay' | 'bluebubbles';
      readonly url?: string;
      readonly connected?: boolean;
      readonly error?: string;
    } | null | undefined;
    const mode =
      raw.mode === 'native-apns' || raw.mode === 'mac-relay' || raw.mode === 'bluebubbles'
        ? raw.mode
        : 'unpaired';
    return {
      running: raw.running,
      port: Number(raw.port ?? 8788),
      mode,
      handle: String(raw.handle ?? 'yuzu-imessaged'),
      appleAuthdState: String(raw.appleAuthdState ?? 'unknown'),
      idsBagOk: Boolean(idsBag.ok),
      apnsConnected: Boolean(apns.connected),
      apnsTokenPrefix: String(apns.tokenPrefix ?? ''),
      ...(hw?.model ? { hardwareModel: hw.model } : {}),
      ...(relay?.kind ? { relayKind: relay.kind } : {}),
      ...(relay?.url ? { relayUrl: relay.url } : {}),
      ...(relay ? { relayConnected: Boolean(relay.connected) } : {}),
      ...(relay?.error ? { relayError: relay.error } : {}),
      chatCount: Number(raw.chatCount ?? 0),
    };
  }

  async pairHardware(code: string): Promise<LocalBridgeStatus | undefined> {
    const res = await this.fetchFn(this.apiUrl('/v1/pair/hardware'), {
      method: 'POST',
      headers: this.headers(),
      body: JSON.stringify({ code }),
    });
    const body = (await res.json().catch(() => ({}))) as { readonly data?: Record<string, unknown>; readonly error?: string };
    if (!res.ok) throw new Error(body.error ?? `Hardware pair HTTP ${res.status}`);
    if (body.data) this.bridgeStatusData = this.parseBridgeStatus(body.data);
    this.emit({ kind: 'status', transportId: this.id });
    return this.bridgeStatusData;
  }

  async pairRelay(kind: 'mac-relay' | 'bluebubbles', url: string, secret: string): Promise<LocalBridgeStatus | undefined> {
    const res = await this.fetchFn(this.apiUrl('/v1/pair/relay'), {
      method: 'POST',
      headers: this.headers(),
      body: JSON.stringify({ kind, url, secret }),
    });
    const body = (await res.json().catch(() => ({}))) as { readonly data?: Record<string, unknown>; readonly error?: string };
    if (!res.ok) throw new Error(body.error ?? `Relay pair HTTP ${res.status}`);
    if (body.data) this.bridgeStatusData = this.parseBridgeStatus(body.data);
    this.emit({ kind: 'status', transportId: this.id });
    return this.bridgeStatusData;
  }

  async unpairBridge(): Promise<LocalBridgeStatus | undefined> {
    const res = await this.fetchFn(this.apiUrl('/v1/unpair'), {
      method: 'POST',
      headers: this.headers(),
      body: '{}',
    });
    const body = (await res.json().catch(() => ({}))) as { readonly data?: Record<string, unknown> };
    if (res.ok && body.data) this.bridgeStatusData = this.parseBridgeStatus(body.data);
    this.emit({ kind: 'status', transportId: this.id });
    return this.bridgeStatusData;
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

  private emit(event: TransportEvent): void {
    for (const fn of this.listeners) fn(event);
  }

  async configure(settings: Readonly<Record<string, string>>): Promise<void> {
    this.mode = settings.mode === 'openbubbles' ? 'openbubbles' : 'bluebubbles';
    this.serverUrl = cleanBase(settings.serverUrl ?? '');
    if (settings.password !== undefined) this.password = settings.password;
    if (!this.serverUrl) {
      await this.disconnect();
      return;
    }
    await this.connect();
  }

  private apiUrl(path: string, extra = ''): string {
    const base = `${this.serverUrl}${path}`;
    if (this.mode === 'openbubbles') return extra ? `${base}?${extra}` : base;
    const auth = `password=${encodeURIComponent(this.password)}`;
    return `${base}?${extra ? `${auth}&${extra}` : auth}`;
  }

  private headers(): Record<string, string> {
    const out: Record<string, string> = { 'Content-Type': 'application/json' };
    if (this.mode === 'openbubbles' && this.password) out.Authorization = `Bearer ${this.password}`;
    return out;
  }

  async connect(): Promise<void> {
    if (!this.serverUrl) {
      this.connected = false;
      this.statusText = 'Not configured';
      this.error = undefined;
      this.emit({ kind: 'status', transportId: this.id });
      return;
    }
    try {
      const pingPath = this.mode === 'openbubbles' ? '/v1/status' : '/api/v1/ping';
      const res = await this.fetchFn(this.apiUrl(pingPath), { headers: this.headers() });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const body = (await res.json().catch(() => ({}))) as {
        readonly data?: Record<string, unknown>;
        readonly handle?: string;
      };
      this.connected = true;
      this.error = undefined;
      if (this.mode === 'openbubbles' && body.data) {
        this.bridgeStatusData = this.parseBridgeStatus(body.data);
      }
      const handleVal = typeof body.data?.handle === 'string' ? body.data.handle : body.handle;
      this.accountHandle = handleVal ?? this.serverUrl.replace(/^https?:\/\//, '');
      this.statusText = this.mode === 'openbubbles' ? 'yuzu-imessaged' : 'Connected';
      this.emit({ kind: 'status', transportId: this.id });
    } catch (err) {
      this.connected = false;
      this.error = err instanceof Error ? err.message : String(err);
      this.statusText = 'Disconnected';
      this.emit({ kind: 'status', transportId: this.id });
      throw err;
    }
  }

  async disconnect(): Promise<void> {
    this.connected = false;
    this.statusText = 'Not configured';
    this.error = undefined;
    this.emit({ kind: 'status', transportId: this.id });
  }

  async listConversations(): Promise<readonly ChatConversation[]> {
    if (!this.connected) return [];
    const path = this.mode === 'openbubbles' ? '/v1/chats' : '/api/v1/chat/query';
    const res = await this.fetchFn(this.apiUrl(path), {
      method: this.mode === 'openbubbles' ? 'GET' : 'POST',
      headers: this.headers(),
      ...(this.mode === 'openbubbles'
        ? {}
        : { body: JSON.stringify({ limit: 80, offset: 0, with: ['lastMessage', 'participants'], sort: 'lastmessage' }) }),
    });
    if (!res.ok) throw new Error(`iMessage chats HTTP ${res.status}`);
    const payload = (await res.json()) as { readonly data?: readonly Record<string, unknown>[] };
    const rows = Array.isArray(payload.data) ? payload.data : [];
    return rows.map((row): ChatConversation => {
      const guid = String(row.guid ?? row.id ?? '');
      const isSms = guid.startsWith('SMS;');
      const rawParts = Array.isArray(row.participants) ? row.participants : [];
      const participants: ChatParticipant[] = rawParts.map((p: unknown) => {
        const obj = (typeof p === 'object' && p !== null ? p : {}) as Record<string, unknown>;
        const handle = String(obj.address ?? obj.handle ?? '');
        const displayName = String(obj.displayName ?? obj.name ?? handle) || handle;
        return { handle, displayName, initials: initialsOf(displayName), avatarTone: toneOf(handle || displayName) };
      });
      const last = (typeof row.lastMessage === 'object' && row.lastMessage !== null
        ? row.lastMessage
        : {}) as Record<string, unknown>;
      const displayName = String(row.displayName ?? '').trim();
      const title = displayName || participants.map((p) => p.displayName).join(', ') || guid;
      const lastAt = Number(last.dateCreated ?? row.lastDate ?? Date.now());
      return {
        id: `imsg:${guid}`,
        transportId: this.id,
        service: isSms ? 'sms' : 'imessage',
        title,
        participants: participants.length > 0 ? participants : [{ handle: guid, displayName: title, initials: initialsOf(title), avatarTone: toneOf(title) }],
        isGroup: participants.length > 1,
        lastMessage: typeof last.text === 'string' ? last.text : '',
        lastAt: Number.isFinite(lastAt) ? lastAt : Date.now(),
        unreadCount: Number(row.unreadCount ?? 0) || 0,
        pinned: Boolean(row.pinned),
        muted: Boolean(row.muted),
      };
    });
  }

  async loadMessages(chatId: string, limit = 60): Promise<readonly ChatMessage[]> {
    if (!this.connected) return [];
    const guid = chatId.replace(/^imsg:/, '');
    const isSms = guid.startsWith('SMS;');
    const path =
      this.mode === 'openbubbles'
        ? `/v1/chats/${encodeURIComponent(guid)}/messages`
        : `/api/v1/chat/${encodeURIComponent(guid)}/message`;
    const res = await this.fetchFn(
      this.apiUrl(path, `limit=${limit}&sort=DESC&with=handle,attachment`),
      { headers: this.headers() },
    );
    if (!res.ok) throw new Error(`iMessage history HTTP ${res.status}`);
    const payload = (await res.json()) as { readonly data?: readonly Record<string, unknown>[] };
    const rows = Array.isArray(payload.data) ? payload.data : [];
    return rows
      .map((row): ChatMessage => {
        const handleObj = (typeof row.handle === 'object' && row.handle !== null
          ? row.handle
          : {}) as Record<string, unknown>;
        const senderHandle = String(handleObj.address ?? (row.isFromMe ? 'me' : ''));
        const dateRead = Number(row.dateRead ?? 0);
        const dateDelivered = Number(row.dateDelivered ?? 0);
        return {
          id: String(row.guid ?? row.id ?? Math.random().toString(36).slice(2)),
          chatId,
          transportId: this.id,
          service: isSms ? 'sms' : 'imessage',
          senderHandle,
          senderName: String(handleObj.displayName ?? senderHandle),
          fromMe: Boolean(row.isFromMe),
          text: typeof row.text === 'string' ? row.text : '',
          sentAt: Number(row.dateCreated ?? Date.now()) || Date.now(),
          status: dateRead > 0 ? 'read' : dateDelivered > 0 ? 'delivered' : 'sent',
          ...(dateRead > 0 ? { readAt: dateRead } : {}),
        };
      })
      .reverse();
  }

  async sendMessage(chatId: string, draft: OutgoingDraft): Promise<ChatMessage> {
    const guid = chatId.replace(/^imsg:/, '');
    const isSms = guid.startsWith('SMS;');
    const path = this.mode === 'openbubbles' ? `/v1/chats/${encodeURIComponent(guid)}/messages` : '/api/v1/message/text';
    const tempGuid = `temp-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    const res = await this.fetchFn(this.apiUrl(path), {
      method: 'POST',
      headers: this.headers(),
      body: JSON.stringify({ chatGuid: guid, tempGuid, message: draft.text, method: 'private-api' }),
    });
    if (!res.ok) throw new Error(`iMessage send HTTP ${res.status}`);
    const payload = (await res.json().catch(() => ({}))) as { readonly data?: { readonly guid?: string } };
    return {
      id: payload.data?.guid ?? tempGuid,
      chatId,
      transportId: this.id,
      service: isSms ? 'sms' : 'imessage',
      senderHandle: 'me',
      senderName: 'Me',
      fromMe: true,
      text: draft.text,
      sentAt: Date.now(),
      status: 'sent',
      ...(draft.attachments ? { attachments: draft.attachments } : {}),
    };
  }

  async sendReaction(chatId: string, messageId: string, kind: TapbackKind, remove = false): Promise<void> {
    if (!this.connected) return;
    const guid = chatId.replace(/^imsg:/, '');
    const reaction = `${remove ? '-' : ''}${TAPBACK_BB[kind]}`;
    const path = this.mode === 'openbubbles' ? '/v1/reactions' : '/api/v1/message/react';
    await this.fetchFn(this.apiUrl(path), {
      method: 'POST',
      headers: this.headers(),
      body: JSON.stringify({ chatGuid: guid, selectedMessageGuid: messageId, reaction }),
    });
  }

  async startConversation(handles: readonly string[], text = ''): Promise<ChatConversation> {
    const clean = handles.map((h) => h.trim()).filter(Boolean);
    const path = this.mode === 'openbubbles' ? '/v1/chats' : '/api/v1/chat/new';
    const res = await this.fetchFn(this.apiUrl(path), {
      method: 'POST',
      headers: this.headers(),
      body: JSON.stringify({ addresses: clean, message: text || undefined }),
    });
    if (!res.ok) throw new Error(`iMessage new chat HTTP ${res.status}`);
    const payload = (await res.json().catch(() => ({}))) as { readonly data?: { readonly guid?: string } };
    const guid = payload.data?.guid ?? `iMessage;-;${clean[0] ?? 'new'}`;
    return {
      id: `imsg:${guid}`,
      transportId: this.id,
      service: 'imessage',
      title: clean.join(', '),
      participants: clean.map((h) => ({ handle: h, displayName: h, initials: initialsOf(h), avatarTone: toneOf(h) })),
      isGroup: clean.length > 1,
      lastMessage: text,
      lastAt: Date.now(),
      unreadCount: 0,
      pinned: false,
      muted: false,
    };
  }
}
