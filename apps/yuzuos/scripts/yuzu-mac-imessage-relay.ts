#!/usr/bin/env bun
/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

/**
 * YuzuOS Mac Companion iMessage Relay (100% Apache-2.0, zero external dependencies).
 *
 * Run this on your Mac (`bun apps/yuzuos/scripts/yuzu-mac-imessage-relay.ts`) to bridge your
 * native macOS Messages (`~/Library/Messages/chat.db` read-only + AppleScript Messages.app send)
 * directly to `yuzu-imessaged` / `Messages.app` on your YuzuOS laptop over LAN.
 *
 * Requires macOS Full Disk Access for your terminal (to read `~/Library/Messages/chat.db`) and
 * Automation permission for `Messages.app` (to send messages).
 */

import { execFile } from 'node:child_process';
import { randomBytes, timingSafeEqual } from 'node:crypto';
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { homedir, networkInterfaces } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { promisify } from 'node:util';

const execFileAsync = promisify(execFile);
const PORT = Number(process.env.YUZU_MAC_RELAY_PORT ?? 8789) || 8789;
const TOKEN = process.env.YUZU_MAC_RELAY_TOKEN?.trim() || randomBytes(16).toString('hex');
const CHAT_DB = join(homedir(), 'Library/Messages/chat.db');
const APPLE_EPOCH_MS = Date.UTC(2001, 0, 1);

function appleDateToUnixMs(raw: unknown): number {
  const n = Number(raw ?? 0);
  if (!Number.isFinite(n) || n <= 0) return 0;
  // Modern macOS stores nanoseconds since 2001-01-01; older macOS stored seconds.
  const ms = n > 1e12 ? Math.floor(n / 1e6) : Math.floor(n * 1000);
  return APPLE_EPOCH_MS + ms;
}

function checkToken(req: IncomingMessage): boolean {
  const got = req.headers.authorization?.replace(/^Bearer\s+/i, '').trim() ?? '';
  const a = Buffer.from(got);
  const b = Buffer.from(TOKEN);
  return a.length === b.length && timingSafeEqual(a, b);
}

async function readJson(req: IncomingMessage): Promise<Record<string, unknown>> {
  const chunks: Buffer[] = [];
  for await (const c of req) chunks.push(Buffer.isBuffer(c) ? c : Buffer.from(String(c)));
  if (chunks.length === 0) return {};
  return JSON.parse(Buffer.concat(chunks).toString('utf8')) as Record<string, unknown>;
}

function openChatDb(): DatabaseSync {
  return new DatabaseSync(CHAT_DB, { readOnly: true });
}

function listChats(limit = 60) {
  const db = openChatDb();
  try {
    const rows = db
      .prepare(
        `SELECT c.ROWID as rowid, c.guid, c.display_name, c.chat_identifier, c.service_name,
                (SELECT m.text FROM message m JOIN chat_message_join cmj ON cmj.message_id = m.ROWID
                 WHERE cmj.chat_id = c.ROWID ORDER BY m.date DESC LIMIT 1) as last_text,
                (SELECT MAX(m.date) FROM message m JOIN chat_message_join cmj ON cmj.message_id = m.ROWID
                 WHERE cmj.chat_id = c.ROWID) as last_date
         FROM chat c
         ORDER BY last_date DESC
         LIMIT ?`,
      )
      .all(limit);
    const partStmt = db.prepare(
      `SELECT h.id as address FROM handle h JOIN chat_handle_join chj ON chj.handle_id = h.ROWID WHERE chj.chat_id = ?`,
    );
    return rows.map((r) => {
      const parts = partStmt.all(Number(r.rowid)).map((p) => ({
        address: String(p.address),
        displayName: String(p.address),
      }));
      const ident = String(r.chat_identifier ?? '');
      return {
        guid: String(r.guid),
        displayName: String(r.display_name || ident || r.guid),
        participants: parts.length > 0 ? parts : [{ address: ident, displayName: ident }],
        lastMessage: { text: String(r.last_text ?? ''), dateCreated: appleDateToUnixMs(r.last_date) || Date.now() },
        unreadCount: 0,
      };
    });
  } finally {
    db.close();
  }
}

function listMessages(chatGuid: string, limit = 60) {
  const db = openChatDb();
  try {
    const rows = db
      .prepare(
        `SELECT m.guid, m.text, m.is_from_me, m.date, m.date_delivered, m.date_read, h.id as sender
         FROM message m
         JOIN chat_message_join cmj ON cmj.message_id = m.ROWID
         JOIN chat c ON c.ROWID = cmj.chat_id
         LEFT JOIN handle h ON h.ROWID = m.handle_id
         WHERE c.guid = ? AND m.text IS NOT NULL AND m.text != ''
         ORDER BY m.date DESC
         LIMIT ?`,
      )
      .all(chatGuid, limit);
    return rows.map((r) => ({
      guid: String(r.guid),
      text: String(r.text ?? ''),
      isFromMe: Number(r.is_from_me) === 1,
      dateCreated: appleDateToUnixMs(r.date) || Date.now(),
      dateDelivered: appleDateToUnixMs(r.date_delivered),
      dateRead: appleDateToUnixMs(r.date_read),
      handle: { address: String(r.sender ?? 'me'), displayName: String(r.sender ?? 'Me') },
    }));
  } finally {
    db.close();
  }
}

async function sendViaAppleScript(target: string, text: string, service: 'iMessage' | 'SMS'): Promise<void> {
  const script = `
    on run argv
      set targetBuddy to item 1 of argv
      set msgText to item 2 of argv
      set svcType to item 3 of argv
      tell application "Messages"
        if svcType is "SMS" then
          set targetService to 1st account whose service type = SMS
        else
          set targetService to 1st account whose service type = iMessage
        end if
        set targetParticipant to participant targetBuddy of targetService
        send msgText to targetParticipant
      end tell
    end run
  `;
  await execFileAsync('osascript', ['-e', script, target, text, service]);
}

function lanAddresses(): readonly string[] {
  const out: string[] = [];
  for (const entries of Object.values(networkInterfaces())) {
    for (const info of entries ?? []) {
      if (info.family === 'IPv4' && !info.internal) out.push(info.address);
    }
  }
  return out;
}

const server = createServer(async (req: IncomingMessage, res: ServerResponse) => {
  const send = (code: number, data: unknown): void => {
    res.writeHead(code, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify(data));
  };
  if (!checkToken(req)) return send(401, { error: 'Unauthorized' });
  const url = new URL(req.url ?? '/', `http://127.0.0.1:${PORT}`);
  try {
    if (req.method === 'GET' && url.pathname === '/v1/status') {
      return send(200, { data: { ok: true, handle: 'macOS Messages Relay' } });
    }
    if (req.method === 'GET' && url.pathname === '/v1/chats') {
      return send(200, { data: listChats(Number(url.searchParams.get('limit') ?? 60) || 60) });
    }
    const m = /^\/v1\/chats\/([^/]+)\/messages$/.exec(url.pathname);
    if (m?.[1]) {
      const chatGuid = decodeURIComponent(m[1]);
      if (req.method === 'GET') {
        return send(200, { data: listMessages(chatGuid, Number(url.searchParams.get('limit') ?? 60) || 60) });
      }
      if (req.method === 'POST') {
        const body = await readJson(req);
        const text = String(body.message ?? '').trim();
        const recipient = chatGuid.split(';').at(-1) ?? chatGuid;
        const service = chatGuid.startsWith('SMS;') ? 'SMS' : 'iMessage';
        await sendViaAppleScript(recipient, text, service);
        return send(200, { data: { guid: `mac-${Date.now()}` } });
      }
    }
    if (req.method === 'POST' && url.pathname === '/v1/chats') {
      const body = await readJson(req);
      const addresses = Array.isArray(body.addresses) ? body.addresses.map(String) : [];
      const text = String(body.message ?? '').trim();
      const first = addresses[0] ?? '';
      if (first && text) await sendViaAppleScript(first, text, 'iMessage');
      return send(200, { data: { guid: `iMessage;-;${first}` } });
    }
    send(404, { error: 'Not Found' });
  } catch (err) {
    send(500, { error: err instanceof Error ? err.message : String(err) });
  }
});

server.listen(PORT, '0.0.0.0', () => {
  const ips = lanAddresses();
  console.log('\nYuzuOS Mac Companion iMessage Relay is running!');
  for (const ip of ips) console.log(`  URL:   http://${ip}:${PORT}`);
  console.log(`  Token: ${TOKEN}\n`);
  console.log('Paste URL + Token into YuzuOS Messages -> Accounts & Services -> Mac Companion Relay.');
});
