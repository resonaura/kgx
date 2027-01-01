/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { DatabaseSync } from 'node:sqlite';

export interface BridgeParticipant {
  readonly address: string;
  readonly displayName: string;
}

export interface BridgeChat {
  readonly guid: string;
  readonly service: 'imessage' | 'sms';
  readonly displayName: string;
  readonly participants: readonly BridgeParticipant[];
  readonly lastText: string;
  readonly lastDate: number;
  readonly unreadCount: number;
  readonly pinned: boolean;
  readonly muted: boolean;
}

export interface BridgeReaction {
  readonly kind: string;
  readonly sender: string;
  readonly fromMe: boolean;
}

export interface BridgeMessage {
  readonly guid: string;
  readonly chatGuid: string;
  readonly service: 'imessage' | 'sms';
  readonly sender: string;
  readonly senderName: string;
  readonly isFromMe: boolean;
  readonly text: string;
  readonly dateCreated: number;
  readonly dateDelivered: number;
  readonly dateRead: number;
  readonly reactions: readonly BridgeReaction[];
}

/** Persistent SQLite store for `yuzu-imessaged` (`~/.local/share/yuzuos/messages/imessage.db`). */
export class IMessageBridgeStore {
  private readonly db: DatabaseSync;

  constructor(filePath: string) {
    mkdirSync(dirname(filePath), { recursive: true, mode: 0o700 });
    this.db = new DatabaseSync(filePath);
    this.db.exec(`
      PRAGMA journal_mode = WAL;
      PRAGMA busy_timeout = 5000;
      CREATE TABLE IF NOT EXISTS kv (
        key TEXT PRIMARY KEY,
        value TEXT NOT NULL
      ) STRICT;
      CREATE TABLE IF NOT EXISTS chats (
        guid TEXT PRIMARY KEY,
        service TEXT NOT NULL,
        display_name TEXT NOT NULL,
        participants_json TEXT NOT NULL,
        last_text TEXT NOT NULL,
        last_date INTEGER NOT NULL,
        unread_count INTEGER NOT NULL DEFAULT 0,
        pinned INTEGER NOT NULL DEFAULT 0,
        muted INTEGER NOT NULL DEFAULT 0
      ) STRICT;
      CREATE TABLE IF NOT EXISTS messages (
        guid TEXT PRIMARY KEY,
        chat_guid TEXT NOT NULL,
        service TEXT NOT NULL,
        sender TEXT NOT NULL,
        sender_name TEXT NOT NULL,
        is_from_me INTEGER NOT NULL,
        text TEXT NOT NULL,
        date_created INTEGER NOT NULL,
        date_delivered INTEGER NOT NULL DEFAULT 0,
        date_read INTEGER NOT NULL DEFAULT 0,
        reactions_json TEXT NOT NULL DEFAULT '[]'
      ) STRICT;
      CREATE INDEX IF NOT EXISTS idx_messages_chat_time ON messages(chat_guid, date_created DESC);
    `);
  }

  getKv(key: string): string | null {
    const row = this.db.prepare('SELECT value FROM kv WHERE key = ?').get(key);
    return typeof row?.value === 'string' ? row.value : null;
  }

  setKv(key: string, value: string | null): void {
    if (value === null) {
      this.db.prepare('DELETE FROM kv WHERE key = ?').run(key);
      return;
    }
    this.db
      .prepare('INSERT INTO kv(key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value')
      .run(key, value);
  }

  upsertChat(chat: BridgeChat): void {
    this.db
      .prepare(
        `INSERT INTO chats(guid, service, display_name, participants_json, last_text, last_date, unread_count, pinned, muted)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(guid) DO UPDATE SET
           service = excluded.service,
           display_name = excluded.display_name,
           participants_json = excluded.participants_json,
           last_text = excluded.last_text,
           last_date = excluded.last_date,
           unread_count = excluded.unread_count`,
      )
      .run(
        chat.guid,
        chat.service,
        chat.displayName,
        JSON.stringify(chat.participants),
        chat.lastText,
        Math.round(chat.lastDate),
        chat.unreadCount,
        chat.pinned ? 1 : 0,
        chat.muted ? 1 : 0,
      );
  }

  listChats(limit = 80): readonly BridgeChat[] {
    const rows = this.db
      .prepare('SELECT * FROM chats ORDER BY last_date DESC LIMIT ?')
      .all(limit);
    return rows.map((row) => ({
      guid: String(row.guid),
      service: row.service === 'sms' ? 'sms' : 'imessage',
      displayName: String(row.display_name),
      participants: JSON.parse(String(row.participants_json)) as BridgeParticipant[],
      lastText: String(row.last_text),
      lastDate: Number(row.last_date),
      unreadCount: Number(row.unread_count),
      pinned: Number(row.pinned) === 1,
      muted: Number(row.muted) === 1,
    }));
  }

  upsertMessage(msg: BridgeMessage): void {
    this.db
      .prepare(
        `INSERT INTO messages(guid, chat_guid, service, sender, sender_name, is_from_me, text, date_created, date_delivered, date_read, reactions_json)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(guid) DO UPDATE SET
           text = excluded.text,
           date_delivered = excluded.date_delivered,
           date_read = excluded.date_read,
           reactions_json = excluded.reactions_json`,
      )
      .run(
        msg.guid,
        msg.chatGuid,
        msg.service,
        msg.sender,
        msg.senderName,
        msg.isFromMe ? 1 : 0,
        msg.text,
        Math.round(msg.dateCreated),
        Math.round(msg.dateDelivered),
        Math.round(msg.dateRead),
        JSON.stringify(msg.reactions),
      );
  }

  listMessages(chatGuid: string, limit = 80): readonly BridgeMessage[] {
    const rows = this.db
      .prepare('SELECT * FROM messages WHERE chat_guid = ? ORDER BY date_created DESC LIMIT ?')
      .all(chatGuid, limit);
    return rows.map((row) => ({
      guid: String(row.guid),
      chatGuid: String(row.chat_guid),
      service: row.service === 'sms' ? 'sms' : 'imessage',
      sender: String(row.sender),
      senderName: String(row.sender_name),
      isFromMe: Number(row.is_from_me) === 1,
      text: String(row.text),
      dateCreated: Number(row.date_created),
      dateDelivered: Number(row.date_delivered),
      dateRead: Number(row.date_read),
      reactions: JSON.parse(String(row.reactions_json)) as BridgeReaction[],
    }));
  }

  toggleReaction(chatGuid: string, messageGuid: string, rawReaction: string): void {
    const row = this.db
      .prepare('SELECT reactions_json FROM messages WHERE guid = ? AND chat_guid = ?')
      .get(messageGuid, chatGuid);
    if (!row) return;
    const remove = rawReaction.startsWith('-');
    const kind = remove ? rawReaction.slice(1) : rawReaction;
    const prev = JSON.parse(String(row.reactions_json)) as BridgeReaction[];
    const filtered = prev.filter((r) => !(r.fromMe && r.kind === kind));
    const next = remove ? filtered : [...filtered, { kind, sender: 'me', fromMe: true }];
    this.db
      .prepare('UPDATE messages SET reactions_json = ? WHERE guid = ?')
      .run(JSON.stringify(next), messageGuid);
  }

  chatCount(): number {
    const row = this.db.prepare('SELECT COUNT(*) as c FROM chats').get();
    return Number(row?.c ?? 0);
  }

  close(): void {
    this.db.close();
  }
}
