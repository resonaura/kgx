/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { Color } from '../../calendar/library/types.js';
import type { Priority } from '../../reminders/library/types.js';
import type { AppleAccount } from './account.js';
import { decodeAppleNoteProtobuf, encodeAppleNoteProtobuf } from './notes-proto.js';
import { base64ToBytes, bytesToBase64 } from './srp.js';

const PATH = '/database/1/com.apple.reminders/production/private';
const ZONE = { zoneName: 'Reminders' };
const decoder = new TextDecoder();

export interface AppleReminderList {
  readonly id: string;
  readonly name: string;
  readonly color: Color;
  readonly changeTag?: string;
}

export interface AppleReminder {
  readonly id: string;
  readonly listId: string;
  readonly title: string;
  readonly notes: string;
  readonly flagged: boolean;
  readonly priority: Priority;
  readonly done: number | null;
  readonly due: string | null;
  readonly created: number;
  readonly edited: number;
  readonly changeTag?: string;
}

export interface AppleRemindersResult {
  readonly lists: readonly AppleReminderList[];
  readonly reminders: readonly AppleReminder[];
  readonly deleted: readonly string[];
  readonly nextSyncToken?: string;
}

interface Field {
  readonly value?: unknown;
}
interface CloudRecord {
  readonly recordName: string;
  readonly recordType?: string;
  readonly recordChangeTag?: string;
  readonly fields?: Readonly<Record<string, Field>>;
  readonly created?: { readonly timestamp?: number };
  readonly modified?: { readonly timestamp?: number };
  readonly deleted?: boolean;
}

const COLOR_MAP: Readonly<Record<string, Color>> = {
  red: 'hueRed',
  orange: 'hueOrange',
  yellow: 'hueYellow',
  green: 'hueGreen',
  blue: 'hueBlue',
  indigo: 'hueViolet',
  purple: 'hueViolet',
  pink: 'hueRose',
  teal: 'hueTeal',
  brown: 'hueOrange',
  gray: 'hueBlue',
};

const refOf = (field: Field | undefined): string | undefined => {
  const one: unknown = Array.isArray(field?.value) ? field.value[0] : field?.value;
  const name: unknown = typeof one === 'object' && one !== null && Reflect.get(one, 'recordName');
  return typeof name === 'string' ? name : undefined;
};

const timeOf = (field: Field | undefined, fallback?: number): number => {
  if (typeof field?.value === 'number' && Number.isFinite(field.value) && field.value > 0) {
    return field.value;
  }
  return typeof fallback === 'number' && Number.isFinite(fallback) && fallback > 0 ? fallback : 0;
};

function priorityFromApple(raw: unknown): Priority {
  const n = typeof raw === 'number' ? raw : 0;
  if (n >= 1 && n <= 4) return 3; // High
  if (n === 5) return 2; // Medium
  if (n >= 6 && n <= 9) return 1; // Low
  return 0;
}

function priorityToApple(p: Priority): number {
  if (p === 3) return 1;
  if (p === 2) return 5;
  if (p === 1) return 9;
  return 0;
}

async function decodeDoc(field: Field | undefined): Promise<string> {
  if (typeof field?.value !== 'string' || !field.value) return '';
  try {
    const bytes = base64ToBytes(field.value);
    const decoded = await decodeAppleNoteProtobuf(bytes);
    const clean = decoded.text.replaceAll('\ufffc', '').trim();
    if (clean) return clean;
  } catch {
    // Fall back to plain UTF-8 decoding when field is encrypted plain text.
  }
  try {
    return decoder.decode(base64ToBytes(field.value)).replace(/\p{Cc}/gu, '').trim();
  } catch {
    return field.value;
  }
}

function parseColor(fields: Readonly<Record<string, Field>>): Color {
  const sym = typeof fields.SymbolicColorName?.value === 'string' ? fields.SymbolicColorName.value.toLowerCase() : '';
  if (sym && COLOR_MAP[sym]) return COLOR_MAP[sym];
  return 'hueBlue';
}

function formatDueFromTimestamp(ms: number, allDay: boolean): string {
  const d = new Date(ms);
  const pad = (v: number): string => String(v).padStart(2, '0');
  const day = `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  return allDay ? day : `${day}T${pad(d.getHours())}:${pad(d.getMinutes())}:00`;
}

/** Fetches upgraded iOS/macOS iCloud Reminders & Lists from CloudKit `com.apple.reminders`. */
export async function appleReminders(
  account: AppleAccount,
  syncToken?: string,
): Promise<AppleRemindersResult> {
  const records: CloudRecord[] = [];
  const deleted: string[] = [];
  let from = syncToken;

  for (;;) {
    const told = (await account.ask('ckdatabasews', `${PATH}/changes/zone`, {
      zones: [
        {
          zoneID: ZONE,
          desiredRecordTypes: ['List', 'Reminder', 'Alarm', 'AlarmTrigger'],
          reverse: false,
          ...(from ? { syncToken: from } : {}),
        },
      ],
    })) as {
      readonly zones?: readonly {
        readonly records?: readonly CloudRecord[];
        readonly moreComing?: boolean;
        readonly syncToken?: string;
        readonly serverErrorCode?: string;
      }[];
    };
    const zone = told.zones?.[0];
    if (zone?.serverErrorCode === 'ZONE_NOT_FOUND') {
      return { lists: [], reminders: [], deleted: [] };
    }
    if (zone?.serverErrorCode === 'CHANGE_TOKEN_EXPIRED') {
      return appleReminders(account, undefined);
    }
    if (zone?.serverErrorCode) throw new Error(`iCloud Reminders: ${zone.serverErrorCode}`);
    for (const rec of zone?.records ?? []) {
      if (rec.deleted) deleted.push(rec.recordName);
      else if (rec.fields) records.push(rec);
    }
    const next = zone?.syncToken;
    if (!zone?.moreComing || !next || next === from) {
      from = next;
      break;
    }
    from = next;
  }

  const lists: AppleReminderList[] = [];
  const reminders: AppleReminder[] = [];

  for (const rec of records) {
    const f = rec.fields ?? {};
    if (f.Deleted?.value) {
      deleted.push(rec.recordName);
      continue;
    }
    if (rec.recordType === 'List') {
      const name =
        (typeof f.Name?.value === 'string' && f.Name.value) ||
        (await decodeDoc(f.NameEncrypted)) ||
        'Reminders';
      lists.push({
        id: rec.recordName,
        name,
        color: parseColor(f),
        ...(rec.recordChangeTag ? { changeTag: rec.recordChangeTag } : {}),
      });
    } else if (rec.recordType === 'Reminder') {
      const title = (await decodeDoc(f.TitleDocument)) || (typeof f.Title?.value === 'string' ? f.Title.value : '');
      if (!title) continue;
      const notes = await decodeDoc(f.NotesDocument);
      const listId = refOf(f.List) ?? 'default';
      const created = timeOf(f.CreationDate, rec.created?.timestamp) || Date.now();
      const edited = timeOf(f.LastModifiedDate, rec.modified?.timestamp) || created;
      const completed = Boolean(f.Completed?.value);
      const doneAt = completed
        ? timeOf(f.CompletionDate, edited) || edited
        : null;
      const dueMs = timeOf(f.DueDate);
      const allDay = Boolean(f.AllDay?.value);
      reminders.push({
        id: rec.recordName,
        listId,
        title,
        notes,
        flagged: Boolean(f.Flagged?.value),
        priority: priorityFromApple(f.Priority?.value),
        done: doneAt,
        due: dueMs > 0 ? formatDueFromTimestamp(dueMs, allDay) : null,
        created,
        edited,
        ...(rec.recordChangeTag ? { changeTag: rec.recordChangeTag } : {}),
      });
    }
  }

  return {
    lists,
    reminders,
    deleted,
    ...(from ? { nextSyncToken: from } : {}),
  };
}

function parseDueToTimestamp(due: string | null | undefined): {
  readonly ms: number | null;
  readonly allDay: boolean;
} {
  if (!due) return { ms: null, allDay: true };
  const allDay = !due.includes('T');
  const parsed = Date.parse(allDay ? `${due}T00:00:00` : due);
  return Number.isFinite(parsed) ? { ms: parsed, allDay } : { ms: null, allDay: true };
}

function newReminderUuid(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID().toUpperCase();
  }
  const hex = (n: number): string => Math.floor(Math.random() * 16 ** n).toString(16).padStart(n, '0');
  return `${hex(8)}-${hex(4)}-4${hex(3)}-${((8 + Math.floor(Math.random() * 4)) & 0xf).toString(16)}${hex(3)}-${hex(12)}`.toUpperCase();
}

async function encodeReminderText(text: string): Promise<Uint8Array> {
  return encodeAppleNoteProtobuf(text, [
    { length: text.length, fontWeight: 0, underlined: false, strikethrough: false },
  ]);
}

async function lookupReminderTag(account: AppleAccount, id: string): Promise<string | undefined> {
  const res = (await account.ask('ckdatabasews', `${PATH}/records/lookup`, {
    records: [{ recordName: id }],
    zoneID: ZONE,
  })) as { readonly records?: readonly CloudRecord[] };
  return res.records?.[0]?.recordChangeTag;
}

/** Creates a brand-new iCloud Reminder directly in Apple CloudKit `com.apple.reminders`. */
export async function createAppleReminder(
  account: AppleAccount,
  input: {
    readonly id?: string;
    readonly listId: string;
    readonly title: string;
    readonly notes: string;
    readonly flagged: boolean;
    readonly priority: Priority;
    readonly done: number | null;
    readonly due?: string | null;
    readonly created?: number;
  },
): Promise<{ readonly id: string; readonly changeTag?: string }> {
  const recordName = input.id || newReminderUuid();
  const titleBytes = await encodeReminderText(input.title);
  const notesBytes = input.notes ? await encodeReminderText(input.notes) : null;
  const now = Math.round(input.created || Date.now());
  const { ms: dueMs, allDay } = parseDueToTimestamp(input.due);
  const fields: Record<string, { readonly value: unknown; readonly type: string }> = {
    List: { value: { recordName: input.listId, action: 'NONE' }, type: 'REFERENCE' },
    TitleDocument: { value: bytesToBase64(titleBytes), type: 'ENCRYPTED_BYTES' },
    Completed: { value: input.done !== null ? 1 : 0, type: 'NUMBER_INT64' },
    Flagged: { value: input.flagged ? 1 : 0, type: 'NUMBER_INT64' },
    Priority: { value: priorityToApple(input.priority), type: 'NUMBER_INT64' },
    AllDay: { value: allDay ? 1 : 0, type: 'NUMBER_INT64' },
    Deleted: { value: 0, type: 'NUMBER_INT64' },
    CreationDate: { value: now, type: 'TIMESTAMP' },
    LastModifiedDate: { value: now, type: 'TIMESTAMP' },
  };
  if (input.done !== null) {
    fields.CompletionDate = { value: Math.round(input.done), type: 'TIMESTAMP' };
  }
  if (dueMs !== null) {
    fields.DueDate = { value: Math.round(dueMs), type: 'TIMESTAMP' };
  }
  if (notesBytes) {
    fields.NotesDocument = { value: bytesToBase64(notesBytes), type: 'ENCRYPTED_BYTES' };
  }
  const res = (await account.ask('ckdatabasews', `${PATH}/records/modify`, {
    operations: [{ operationType: 'create', record: { recordName, recordType: 'Reminder', fields } }],
    zoneID: ZONE,
    atomic: false,
  })) as { readonly records?: readonly (CloudRecord & { readonly serverErrorCode?: string })[] };
  const rec = res.records?.[0];
  if (rec?.serverErrorCode) throw new Error(`iCloud Reminders create: ${rec.serverErrorCode}`);
  return {
    id: rec?.recordName ?? recordName,
    ...(rec?.recordChangeTag ? { changeTag: rec.recordChangeTag } : {}),
  };
}

/** Pushes an updated iCloud Reminder (completion, title, notes, due, flag, priority) back to CloudKit. */
export async function saveAppleReminder(
  account: AppleAccount,
  input: {
    readonly id: string;
    readonly title: string;
    readonly notes: string;
    readonly flagged: boolean;
    readonly priority: Priority;
    readonly done: number | null;
    readonly due?: string | null;
    readonly listId?: string;
    readonly changeTag?: string;
  },
): Promise<{ readonly changeTag?: string }> {
  const titleBytes = await encodeReminderText(input.title);
  const notesBytes = input.notes ? await encodeReminderText(input.notes) : null;
  let tag = input.changeTag ?? (await lookupReminderTag(account, input.id));
  const now = Date.now();
  const { ms: dueMs, allDay } = parseDueToTimestamp(input.due);
  const fields: Record<string, { readonly value: unknown; readonly type: string }> = {
    TitleDocument: { value: bytesToBase64(titleBytes), type: 'ENCRYPTED_BYTES' },
    Completed: { value: input.done !== null ? 1 : 0, type: 'NUMBER_INT64' },
    Flagged: { value: input.flagged ? 1 : 0, type: 'NUMBER_INT64' },
    Priority: { value: priorityToApple(input.priority), type: 'NUMBER_INT64' },
    AllDay: { value: allDay ? 1 : 0, type: 'NUMBER_INT64' },
    LastModifiedDate: { value: now, type: 'TIMESTAMP' },
  };
  if (input.listId) {
    fields.List = { value: { recordName: input.listId, action: 'NONE' }, type: 'REFERENCE' };
  }
  if (input.done !== null) {
    fields.CompletionDate = { value: Math.round(input.done), type: 'TIMESTAMP' };
  }
  if (dueMs !== null) {
    fields.DueDate = { value: Math.round(dueMs), type: 'TIMESTAMP' };
  }
  if (notesBytes) {
    fields.NotesDocument = { value: bytesToBase64(notesBytes), type: 'ENCRYPTED_BYTES' };
  }
  for (let attempt = 0; attempt < 2; attempt += 1) {
    const res = (await account.ask('ckdatabasews', `${PATH}/records/modify`, {
      operations: [
        {
          operationType: 'update',
          record: {
            recordName: input.id,
            recordType: 'Reminder',
            ...(tag ? { recordChangeTag: tag } : {}),
            fields,
          },
        },
      ],
      zoneID: ZONE,
      atomic: false,
    })) as { readonly records?: readonly (CloudRecord & { readonly serverErrorCode?: string })[] };
    const rec = res.records?.[0];
    if (rec?.serverErrorCode === 'CONFLICT' && attempt === 0) {
      tag = await lookupReminderTag(account, input.id);
      continue;
    }
    if (rec?.serverErrorCode) throw new Error(`iCloud Reminders save: ${rec.serverErrorCode}`);
    return rec?.recordChangeTag ? { changeTag: rec.recordChangeTag } : {};
  }
  return {};
}

/** Marks an iCloud Reminder as deleted in Apple CloudKit. */
export async function deleteAppleReminder(
  account: AppleAccount,
  id: string,
  changeTag?: string,
): Promise<void> {
  const tag = changeTag ?? (await lookupReminderTag(account, id));
  const res = (await account.ask('ckdatabasews', `${PATH}/records/modify`, {
    operations: [
      {
        operationType: 'update',
        record: {
          recordName: id,
          recordType: 'Reminder',
          ...(tag ? { recordChangeTag: tag } : {}),
          fields: {
            Deleted: { value: 1, type: 'NUMBER_INT64' },
            LastModifiedDate: { value: Date.now(), type: 'TIMESTAMP' },
          },
        },
      },
    ],
    zoneID: ZONE,
    atomic: false,
  })) as { readonly records?: readonly (CloudRecord & { readonly serverErrorCode?: string })[] };
  const rec = res.records?.[0];
  if (rec?.serverErrorCode) throw new Error(`iCloud Reminders delete: ${rec.serverErrorCode}`);
}
