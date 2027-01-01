/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { randomBytes, timingSafeEqual } from 'node:crypto';
import { chmodSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import { dirname, join } from 'node:path';
import type { KeyringEntryFactory } from '@kgx/platform-desktop';
import { appleAuthdBinaryPath, createAppleAuthdClient } from '../apple/daemon.js';
import { openYuzuKeyring } from '../access/keyring.js';
import {
  ApnsCourierClient,
  fetchIdsBag,
  parseHardwareRegistrationCode,
  type ApnsStatus,
  type HardwareRegistrationInfo,
  type IdsBagStatus,
} from './apns-ids.js';
import { UpstreamRelayClient, type RelayConfig } from './relay.js';
import { IMessageBridgeStore } from './store.js';

export type { RelayConfig };

export interface BridgeStatusPayload {
  readonly running: boolean;
  readonly port: number;
  readonly mode: 'unpaired' | 'native-apns' | 'mac-relay' | 'bluebubbles';
  readonly handle: string;
  readonly appleAuthdState: string;
  readonly idsBag: IdsBagStatus;
  readonly apns: ApnsStatus;
  readonly hardware: HardwareRegistrationInfo | null;
  readonly relay: (RelayConfig & { readonly connected: boolean; readonly error?: string }) | null;
  readonly chatCount: number;
}

export interface IMessageBridgeOptions {
  readonly dataDir: string;
  readonly port?: number;
  readonly keyring?: KeyringEntryFactory;
  readonly env?: NodeJS.ProcessEnv;
  readonly fetchFn?: typeof fetch;
}

function readOrCreateToken(tokenFile: string): string {
  mkdirSync(dirname(tokenFile), { recursive: true, mode: 0o700 });
  if (existsSync(tokenFile)) {
    const existing = readFileSync(tokenFile, 'utf8').trim();
    if (existing.length >= 24) return existing;
  }
  const fresh = randomBytes(32).toString('hex');
  writeFileSync(tokenFile, `${fresh}\n`, { mode: 0o600 });
  chmodSync(tokenFile, 0o600);
  return fresh;
}

function tokenMatches(actual: string, expected: string): boolean {
  const a = Buffer.from(actual);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}

async function readJsonBody(req: IncomingMessage): Promise<Record<string, unknown>> {
  const chunks: Buffer[] = [];
  let total = 0;
  for await (const chunk of req) {
    const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(String(chunk));
    total += buf.length;
    if (total > 2_000_000) throw new Error('Request body too large');
    chunks.push(buf);
  }
  if (chunks.length === 0) return {};
  const parsed: unknown = JSON.parse(Buffer.concat(chunks).toString('utf8'));
  return typeof parsed === 'object' && parsed !== null && !Array.isArray(parsed)
    ? (parsed as Record<string, unknown>)
    : {};
}

/**
 * Local loopback iMessage bridge daemon (`yuzu-imessaged`, 100% Apache-2.0).
 * Combines APNs Courier TLS + Apple IDS bag + Mac Hardware Registration Codes + optional LAN
 * Mac Companion Relay / BlueBubbles upstream + local SQLite history + YuzuOS Keychain + SSE push.
 */
export class YuzuIMessageBridge {
  readonly port: number;
  readonly tokenFile: string;
  readonly token: string;
  private readonly store: IMessageBridgeStore;
  private readonly keyring: KeyringEntryFactory;
  private readonly fetchFn: typeof fetch;
  private readonly env: NodeJS.ProcessEnv;
  private readonly apns: ApnsCourierClient;
  private readonly upstream: UpstreamRelayClient;
  private readonly sseClients = new Set<ServerResponse>();
  private server: Server | null = null;
  private syncTimer: ReturnType<typeof setInterval> | null = null;
  private idsBag: IdsBagStatus = { ok: false, checkedAt: 0, endpoints: {} };
  private hardware: HardwareRegistrationInfo | null = null;
  private relay: RelayConfig | null = null;
  private relaySecret = '';
  private appleAuthdState = 'unavailable';
  private appleHandle = '';

  constructor(options: IMessageBridgeOptions) {
    this.port = options.port ?? 8788;
    this.env = options.env ?? process.env;
    this.fetchFn = options.fetchFn ?? fetch;
    this.keyring = options.keyring ?? openYuzuKeyring({ env: this.env });
    this.tokenFile = join(options.dataDir, 'bridge.token');
    this.token = readOrCreateToken(this.tokenFile);
    this.store = new IMessageBridgeStore(join(options.dataDir, 'imessage.db'));
    this.upstream = new UpstreamRelayClient(this.store, this.fetchFn);
    this.apns = new ApnsCourierClient((cmd) => {
      if (cmd === 0x0a || cmd === 0x0b) this.broadcast({ type: 'apns_message' });
    });
    this.restoreConfig();
  }

  private restoreConfig(): void {
    const hwRaw = this.store.getKv('hardware_info');
    if (hwRaw) {
      try { this.hardware = JSON.parse(hwRaw) as HardwareRegistrationInfo; } catch { this.hardware = null; }
    }
    const relayRaw = this.store.getKv('relay_config');
    if (relayRaw) {
      try { this.relay = JSON.parse(relayRaw) as RelayConfig; } catch { this.relay = null; }
    }
  }

  private async loadSecret(account: string): Promise<string> {
    try {
      return (await (await this.keyring('yuzuos.imessaged', account)).getPassword()) ?? '';
    } catch {
      return '';
    }
  }

  private async saveSecret(account: string, value: string | null): Promise<void> {
    const entry = await this.keyring('yuzuos.imessaged', account);
    if (value === null) await entry.deleteCredential().catch(() => undefined);
    else await entry.setPassword(value);
  }

  private async refreshAppleAuthd(): Promise<void> {
    const authd = createAppleAuthdClient({
      binaryPath: appleAuthdBinaryPath(dirname(dirname(dirname(dirname(this.tokenFile))))),
      env: this.env,
    });
    if (!authd.available()) {
      this.appleAuthdState = 'not_running';
      return;
    }
    try {
      const st = await authd.call<{ readonly state: string; readonly apple_id: string }>('auth.status');
      this.appleAuthdState = st.state;
      if (st.apple_id) this.appleHandle = st.apple_id;
    } catch {
      this.appleAuthdState = 'unreachable';
    }
  }

  private broadcast(event: Record<string, unknown>): void {
    const payload = `data: ${JSON.stringify(event)}\n\n`;
    for (const client of this.sseClients) {
      try { client.write(payload); } catch { this.sseClients.delete(client); }
    }
  }

  status(): BridgeStatusPayload {
    const mode = this.relay ? this.relay.kind : this.hardware ? 'native-apns' : 'unpaired';
    return {
      running: this.server !== null,
      port: this.port,
      mode,
      handle: this.appleHandle || (this.relay ? this.relay.url.replace(/^https?:\/\//, '') : 'yuzu-imessaged'),
      appleAuthdState: this.appleAuthdState,
      idsBag: this.idsBag,
      apns: this.apns.status(),
      hardware: this.hardware,
      relay: this.relay
        ? { ...this.relay, connected: this.upstream.connected, ...(this.upstream.error ? { error: this.upstream.error } : {}) }
        : null,
      chatCount: this.store.chatCount(),
    };
  }

  private async handleRequest(req: IncomingMessage, res: ServerResponse): Promise<void> {
    const url = new URL(req.url ?? '/', `http://127.0.0.1:${this.port}`);
    const auth = req.headers.authorization?.replace(/^Bearer\s+/i, '').trim() ?? url.searchParams.get('token') ?? '';
    if (!tokenMatches(auth, this.token)) {
      res.writeHead(401, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: 'Unauthorized' }));
      return;
    }
    const sendJson = (code: number, data: unknown): void => {
      res.writeHead(code, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify(data));
    };

    try {
      if (req.method === 'GET' && url.pathname === '/v1/status') {
        await this.refreshAppleAuthd();
        return sendJson(200, { data: this.status() });
      }
      if (req.method === 'GET' && url.pathname === '/v1/events') {
        res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache', Connection: 'keep-alive' });
        res.write(`data: ${JSON.stringify({ type: 'ready', status: this.status() })}\n\n`);
        this.sseClients.add(res);
        req.on('close', () => this.sseClients.delete(res));
        return;
      }
      if (req.method === 'POST' && url.pathname === '/v1/pair/hardware') {
        const code = String((await readJsonBody(req)).code ?? '');
        const info = parseHardwareRegistrationCode(code);
        await this.saveSecret('hardware_code', code.trim());
        this.hardware = info;
        this.store.setKv('hardware_info', JSON.stringify(info));
        this.idsBag = await fetchIdsBag(this.fetchFn);
        await this.apns.connect(this.store.getKv('apns_token') ?? undefined);
        this.broadcast({ type: 'status', status: this.status() });
        return sendJson(200, { data: this.status() });
      }
      if (req.method === 'POST' && url.pathname === '/v1/pair/relay') {
        const body = await readJsonBody(req);
        const kind = body.kind === 'bluebubbles' ? 'bluebubbles' : 'mac-relay';
        const relayUrl = String(body.url ?? '').trim().replace(/\/+$/, '');
        const secret = String(body.secret ?? '');
        if (!relayUrl) return sendJson(400, { error: 'Relay URL is required' });
        this.relay = { kind, url: relayUrl };
        this.relaySecret = secret;
        this.store.setKv('relay_config', JSON.stringify(this.relay));
        await this.saveSecret('relay_secret', secret);
        await this.upstream.syncChats(this.relay, this.relaySecret);
        if (!this.upstream.connected) return sendJson(502, { error: this.upstream.error ?? 'Relay unreachable' });
        this.broadcast({ type: 'status', status: this.status() });
        return sendJson(200, { data: this.status() });
      }
      if (req.method === 'POST' && url.pathname === '/v1/unpair') {
        this.relay = null;
        this.relaySecret = '';
        this.upstream.connected = false;
        this.upstream.error = undefined;
        this.hardware = null;
        this.apns.disconnect();
        this.store.setKv('relay_config', null);
        this.store.setKv('hardware_info', null);
        await this.saveSecret('relay_secret', null);
        await this.saveSecret('hardware_code', null);
        this.broadcast({ type: 'status', status: this.status() });
        return sendJson(200, { data: this.status() });
      }
      if (req.method === 'GET' && url.pathname === '/v1/chats') {
        if (this.relay) await this.upstream.syncChats(this.relay, this.relaySecret);
        const data = this.store.listChats(80).map((c) => ({
          guid: c.guid,
          displayName: c.displayName,
          participants: c.participants,
          lastMessage: { text: c.lastText, dateCreated: c.lastDate },
          unreadCount: c.unreadCount,
          pinned: c.pinned,
          muted: c.muted,
        }));
        return sendJson(200, { data });
      }
      if (req.method === 'POST' && url.pathname === '/v1/chats') {
        const body = await readJsonBody(req);
        const addresses = Array.isArray(body.addresses) ? body.addresses.map(String) : [];
        const text = String(body.message ?? '');
        let guid = `iMessage;-;${addresses[0] ?? 'new'}`;
        if (this.relay) {
          guid = (await this.upstream.startChat(this.relay, this.relaySecret, addresses, text)) ?? guid;
        }
        const now = Date.now();
        this.store.upsertChat({
          guid,
          service: guid.startsWith('SMS;') ? 'sms' : 'imessage',
          displayName: addresses.join(', '),
          participants: addresses.map((a) => ({ address: a, displayName: a })),
          lastText: text,
          lastDate: now,
          unreadCount: 0,
          pinned: false,
          muted: false,
        });
        if (text) {
          this.store.upsertMessage({
            guid: `local-${now}`,
            chatGuid: guid,
            service: guid.startsWith('SMS;') ? 'sms' : 'imessage',
            sender: 'me',
            senderName: 'Me',
            isFromMe: true,
            text,
            dateCreated: now,
            dateDelivered: this.upstream.connected ? now : 0,
            dateRead: 0,
            reactions: [],
          });
        }
        this.broadcast({ type: 'chat', chatGuid: guid });
        return sendJson(200, { data: { guid } });
      }
      const msgMatch = /^\/v1\/chats\/([^/]+)\/messages$/.exec(url.pathname);
      if (msgMatch?.[1]) {
        const chatGuid = decodeURIComponent(msgMatch[1]);
        if (req.method === 'GET') {
          const limit = Number(url.searchParams.get('limit') ?? 60) || 60;
          if (this.relay) await this.upstream.syncMessages(this.relay, this.relaySecret, chatGuid, limit).catch(() => undefined);
          const data = this.store.listMessages(chatGuid, limit).map((m) => ({
            guid: m.guid,
            text: m.text,
            isFromMe: m.isFromMe,
            dateCreated: m.dateCreated,
            dateDelivered: m.dateDelivered,
            dateRead: m.dateRead,
            handle: { address: m.sender, displayName: m.senderName },
          }));
          return sendJson(200, { data });
        }
        if (req.method === 'POST') {
          const body = await readJsonBody(req);
          const text = String(body.message ?? '');
          const tempGuid = String(body.tempGuid ?? `yuzu-${Date.now()}`);
          let sentGuid = tempGuid;
          if (this.relay) {
            sentGuid = (await this.upstream.sendText(this.relay, this.relaySecret, chatGuid, tempGuid, text)) ?? tempGuid;
          } else if (!this.hardware) {
            return sendJson(409, { error: 'Pair a Mac Hardware Registration Code or Mac Companion Relay in Accounts & Services first.' });
          }
          const now = Date.now();
          this.store.upsertMessage({
            guid: sentGuid,
            chatGuid,
            service: chatGuid.startsWith('SMS;') ? 'sms' : 'imessage',
            sender: 'me',
            senderName: 'Me',
            isFromMe: true,
            text,
            dateCreated: now,
            dateDelivered: this.upstream.connected ? now : 0,
            dateRead: 0,
            reactions: [],
          });
          this.broadcast({ type: 'message', chatGuid, guid: sentGuid });
          return sendJson(200, { data: { guid: sentGuid } });
        }
      }
      if (req.method === 'POST' && url.pathname === '/v1/reactions') {
        const body = await readJsonBody(req);
        const chatGuid = String(body.chatGuid ?? '');
        const messageGuid = String(body.selectedMessageGuid ?? '');
        const reaction = String(body.reaction ?? '');
        if (this.relay) await this.upstream.sendReaction(this.relay, this.relaySecret, chatGuid, messageGuid, reaction);
        this.store.toggleReaction(chatGuid, messageGuid, reaction);
        this.broadcast({ type: 'reaction', chatGuid, messageGuid });
        return sendJson(200, { data: { ok: true } });
      }
      sendJson(404, { error: 'Not Found' });
    } catch (err) {
      sendJson(500, { error: err instanceof Error ? err.message : String(err) });
    }
  }

  async start(): Promise<void> {
    this.relaySecret = await this.loadSecret('relay_secret');
    await this.refreshAppleAuthd();
    this.idsBag = await fetchIdsBag(this.fetchFn);
    if (this.hardware) await this.apns.connect(this.store.getKv('apns_token') ?? undefined);
    if (this.relay) await this.upstream.syncChats(this.relay, this.relaySecret);
    await new Promise<void>((resolve, reject) => {
      const srv = createServer((req, res) => {
        void this.handleRequest(req, res);
      });
      srv.on('error', reject);
      srv.listen(this.port, '127.0.0.1', () => {
        this.server = srv;
        resolve();
      });
    });
    this.syncTimer = setInterval(() => {
      if (this.relay) {
        void this.upstream.syncChats(this.relay, this.relaySecret).then(() => this.broadcast({ type: 'sync' }));
      }
    }, 5_000);
    if (typeof this.syncTimer.unref === 'function') this.syncTimer.unref();
  }

  async stop(): Promise<void> {
    if (this.syncTimer) {
      clearInterval(this.syncTimer);
      this.syncTimer = null;
    }
    for (const client of this.sseClients) client.end();
    this.sseClients.clear();
    this.apns.disconnect();
    if (this.server) {
      await new Promise<void>((resolve) => this.server?.close(() => resolve()));
      this.server = null;
    }
    this.store.close();
  }
}
