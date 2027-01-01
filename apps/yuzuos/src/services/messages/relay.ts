/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { BridgeChat, BridgeMessage, IMessageBridgeStore } from './store.js';

export interface RelayConfig {
  readonly kind: 'mac-relay' | 'bluebubbles';
  readonly url: string;
}

const cleanUrl = (url: string): string => url.trim().replace(/\/+$/, '');

/** Upstream sync & send client for YuzuOS Mac Companion Relay or BlueBubbles Server. */
export class UpstreamRelayClient {
  connected = false;
  error: string | undefined;

  constructor(
    private readonly store: IMessageBridgeStore,
    private readonly fetchFn: typeof fetch = fetch,
  ) {}

  private urlOf(relay: RelayConfig, secret: string, path: string, extra = ''): string {
    const base = `${cleanUrl(relay.url)}${path}`;
    if (relay.kind === 'bluebubbles') {
      const auth = `password=${encodeURIComponent(secret)}`;
      return `${base}?${extra ? `${auth}&${extra}` : auth}`;
    }
    return extra ? `${base}?${extra}` : base;
  }

  private headersOf(relay: RelayConfig, secret: string): Record<string, string> {
    const out: Record<string, string> = { 'Content-Type': 'application/json' };
    if (relay.kind === 'mac-relay' && secret) out.Authorization = `Bearer ${secret}`;
    return out;
  }

  async syncChats(relay: RelayConfig, secret: string): Promise<void> {
    try {
      const path = relay.kind === 'bluebubbles' ? '/api/v1/chat/query' : '/v1/chats';
      const res = await this.fetchFn(this.urlOf(relay, secret, path), {
        method: relay.kind === 'bluebubbles' ? 'POST' : 'GET',
        headers: this.headersOf(relay, secret),
        ...(relay.kind === 'bluebubbles'
          ? { body: JSON.stringify({ limit: 80, offset: 0, with: ['lastMessage', 'participants'], sort: 'lastmessage' }) }
          : {}),
      });
      if (!res.ok) throw new Error(`Relay HTTP ${res.status}`);
      const body = (await res.json()) as { readonly data?: readonly Record<string, unknown>[] };
      for (const row of Array.isArray(body.data) ? body.data : []) {
        const guid = String(row.guid ?? row.id ?? '');
        if (!guid) continue;
        const rawParts: readonly unknown[] = Array.isArray(row.participants) ? row.participants : [];
        const participants = rawParts.map((p: unknown) => {
          const o = (typeof p === 'object' && p !== null ? p : {}) as Record<string, unknown>;
          const address = String(o.address ?? o.handle ?? '');
          return { address, displayName: String(o.displayName ?? o.name ?? address) || address };
        });
        const last = (typeof row.lastMessage === 'object' && row.lastMessage !== null
          ? row.lastMessage
          : {}) as Record<string, unknown>;
        const chat: BridgeChat = {
          guid,
          service: guid.startsWith('SMS;') ? 'sms' : 'imessage',
          displayName: String(row.displayName ?? '').trim() || participants.map((p) => p.displayName).join(', ') || guid,
          participants,
          lastText: typeof last.text === 'string' ? last.text : String(row.lastText ?? ''),
          lastDate: Number(last.dateCreated ?? row.lastDate ?? Date.now()) || Date.now(),
          unreadCount: Number(row.unreadCount ?? 0) || 0,
          pinned: Boolean(row.pinned),
          muted: Boolean(row.muted),
        };
        this.store.upsertChat(chat);
      }
      this.connected = true;
      this.error = undefined;
    } catch (err) {
      this.connected = false;
      this.error = err instanceof Error ? err.message : String(err);
    }
  }

  async syncMessages(relay: RelayConfig, secret: string, chatGuid: string, limit: number): Promise<void> {
    const path =
      relay.kind === 'bluebubbles'
        ? `/api/v1/chat/${encodeURIComponent(chatGuid)}/message`
        : `/v1/chats/${encodeURIComponent(chatGuid)}/messages`;
    const res = await this.fetchFn(
      this.urlOf(relay, secret, path, `limit=${limit}&sort=DESC&with=handle`),
      { headers: this.headersOf(relay, secret) },
    );
    if (!res.ok) return;
    const body = (await res.json()) as { readonly data?: readonly Record<string, unknown>[] };
    for (const row of Array.isArray(body.data) ? body.data : []) {
      const handleObj = (typeof row.handle === 'object' && row.handle !== null
        ? row.handle
        : {}) as Record<string, unknown>;
      const sender = String(handleObj.address ?? row.sender ?? (row.isFromMe ? 'me' : ''));
      const msg: BridgeMessage = {
        guid: String(row.guid ?? row.id ?? ''),
        chatGuid,
        service: chatGuid.startsWith('SMS;') ? 'sms' : 'imessage',
        sender,
        senderName: String(handleObj.displayName ?? row.senderName ?? sender),
        isFromMe: Boolean(row.isFromMe),
        text: typeof row.text === 'string' ? row.text : '',
        dateCreated: Number(row.dateCreated ?? Date.now()) || Date.now(),
        dateDelivered: Number(row.dateDelivered ?? 0) || 0,
        dateRead: Number(row.dateRead ?? 0) || 0,
        reactions: [],
      };
      if (msg.guid) this.store.upsertMessage(msg);
    }
  }

  async startChat(relay: RelayConfig, secret: string, addresses: readonly string[], text: string): Promise<string | undefined> {
    const path = relay.kind === 'bluebubbles' ? '/api/v1/chat/new' : '/v1/chats';
    const res = await this.fetchFn(this.urlOf(relay, secret, path), {
      method: 'POST',
      headers: this.headersOf(relay, secret),
      body: JSON.stringify({ addresses, message: text || undefined }),
    });
    if (!res.ok) throw new Error(`Upstream HTTP ${res.status}`);
    const up = (await res.json().catch(() => ({}))) as { readonly data?: { readonly guid?: string } };
    return up.data?.guid;
  }

  async sendText(relay: RelayConfig, secret: string, chatGuid: string, tempGuid: string, text: string): Promise<string | undefined> {
    const path =
      relay.kind === 'bluebubbles'
        ? '/api/v1/message/text'
        : `/v1/chats/${encodeURIComponent(chatGuid)}/messages`;
    const res = await this.fetchFn(this.urlOf(relay, secret, path), {
      method: 'POST',
      headers: this.headersOf(relay, secret),
      body: JSON.stringify({ chatGuid, tempGuid, message: text, method: 'private-api' }),
    });
    if (!res.ok) throw new Error(`Upstream send HTTP ${res.status}`);
    const up = (await res.json().catch(() => ({}))) as { readonly data?: { readonly guid?: string } };
    return up.data?.guid;
  }

  async sendReaction(relay: RelayConfig, secret: string, chatGuid: string, messageGuid: string, reaction: string): Promise<void> {
    if (relay.kind !== 'bluebubbles') return;
    await this.fetchFn(this.urlOf(relay, secret, '/api/v1/message/react'), {
      method: 'POST',
      headers: this.headersOf(relay, secret),
      body: JSON.stringify({ chatGuid, selectedMessageGuid: messageGuid, reaction }),
    }).catch(() => undefined);
  }
}
