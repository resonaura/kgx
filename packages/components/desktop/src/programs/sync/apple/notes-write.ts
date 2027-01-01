/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { AppleAccount } from './account.js';
import {
  encodeAppleNoteProtobuf,
  type AppleAttributeRun,
  type AppleParagraphStyle,
} from './notes-proto.js';
import { bytesToBase64 } from './srp.js';

const PATH = '/database/1/com.apple.notes/production/private';
const ZONE = { zoneName: 'Notes' };
const DEFAULT_FOLDER_ID = 'DefaultFolder-CloudKit';
const encoder = new TextEncoder();

interface CloudRecord {
  readonly recordName: string;
  readonly recordChangeTag?: string;
  readonly serverErrorCode?: string;
  readonly reason?: string;
}

/** Picks the primary iCloud Notes folder ID from a known CloudKit folder map. */
export function defaultAppleNotesFolderId(
  folders?: Readonly<Record<string, string>>,
): string {
  if (!folders) return DEFAULT_FOLDER_ID;
  if (DEFAULT_FOLDER_ID in folders) return DEFAULT_FOLDER_ID;
  for (const [id, name] of Object.entries(folders)) {
    if (name.trim().toLowerCase() === 'notes' && !id.includes('Trash')) return id;
  }
  const first = Object.keys(folders).find((id) => !id.includes('Trash'));
  return first ?? DEFAULT_FOLDER_ID;
}

/** Generates a standard uppercase UUIDv4 for new Apple CloudKit `Note` record names. */
function newCloudUuid(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID().toUpperCase();
  }
  const hex = (n: number): string => Math.floor(Math.random() * 16 ** n).toString(16).padStart(n, '0');
  return `${hex(8)}-${hex(4)}-4${hex(3)}-${((8 + Math.floor(Math.random() * 4)) & 0xf).toString(16)}${hex(3)}-${hex(12)}`.toUpperCase();
}

/** Converts Markdown lines to Apple Notes plain text + AttributeRuns for protobuf encoding. */
export function markdownToAppleRuns(markdown: string): {
  readonly text: string;
  readonly runs: readonly AppleAttributeRun[];
  readonly title: string;
  readonly snippet: string;
} {
  const lines = markdown.replaceAll('\r\n', '\n').split('\n');
  let text = '';
  const runs: AppleAttributeRun[] = [];
  let title = '';
  const snippets: string[] = [];

  for (let i = 0; i < lines.length; i += 1) {
    const raw = lines[i] ?? '';
    const suffix = i < lines.length - 1 ? '\n' : '';
    let style: AppleParagraphStyle = { styleType: -1, alignment: 0, indentAmount: 0, blockQuote: false };
    let content = raw;
    const attMatch = /^\{\{icloud-att:([^}]+)\}\}$/.exec(raw.trim());
    if (attMatch?.[1]) {
      text += `\ufffc${suffix}`;
      runs.push({
        length: 1,
        fontWeight: 0,
        underlined: false,
        strikethrough: false,
        attachmentInfo: { identifier: attMatch[1], typeUti: 'public.data' },
      });
      if (suffix) {
        runs.push({ length: suffix.length, fontWeight: 0, underlined: false, strikethrough: false });
      }
      continue;
    }
    const quote = /^>\s?/.test(content);
    if (quote) content = content.replace(/^>\s?/, '');
    const indentMatch = /^( +)/.exec(content);
    const indentAmount = Math.min(6, Math.floor((indentMatch?.[1]?.length ?? 0) / 2));
    content = content.slice(indentMatch?.[1]?.length ?? 0);

    const h = /^(#{1,3})\s+(.*)$/.exec(content);
    const chk = /^[-*+]\s+\[([ xX])\]\s+(.*)$/.exec(content);
    const num = /^\d+[.)]\s+(.*)$/.exec(content);
    const bul = /^([*-])\s+(.*)$/.exec(content);
    if (h?.[1]) {
      style = { styleType: h[1].length - 1, alignment: 0, indentAmount, blockQuote: quote };
      content = h[2] ?? '';
    } else if (chk) {
      style = {
        styleType: 103,
        alignment: 0,
        indentAmount,
        checklistDone: chk[1] !== ' ',
        blockQuote: quote,
      };
      content = chk[2] ?? '';
    } else if (num) {
      style = { styleType: 102, alignment: 0, indentAmount, blockQuote: quote };
      content = num[1] ?? '';
    } else if (bul) {
      style = { styleType: bul[1] === '-' ? 101 : 100, alignment: 0, indentAmount, blockQuote: quote };
      content = bul[2] ?? '';
    } else {
      style = { styleType: -1, alignment: 0, indentAmount, blockQuote: quote };
    }

    const plain = content.replaceAll(/[*_~`]/g, '');
    if (!title && plain.trim()) title = plain.trim();
    else if (plain.trim() && snippets.length < 3) snippets.push(plain.trim());
    const seg = `${plain}${suffix}`;
    text += seg;
    if (seg.length > 0) {
      runs.push({
        length: seg.length,
        ...(style.styleType >= 0 || style.indentAmount > 0 || style.blockQuote
          ? { paragraphStyle: style }
          : {}),
        fontWeight: 0,
        underlined: false,
        strikethrough: false,
      });
    }
  }
  return { text, runs, title: title || 'New Note', snippet: snippets.join(' ').slice(0, 140) };
}

async function lookupTag(account: AppleAccount, recordName: string): Promise<string | undefined> {
  const res = (await account.ask('ckdatabasews', `${PATH}/records/lookup`, {
    records: [{ recordName }],
    zoneID: ZONE,
  })) as { readonly records?: readonly CloudRecord[] };
  return res.records?.[0]?.recordChangeTag;
}

/** Updates a note's pinned state on Apple's separate `Note_UserSpecific` CloudKit record. */
export async function setAppleNotePinned(
  account: AppleAccount,
  noteId: string,
  pinned: boolean,
): Promise<void> {
  const recordName = `Note_UserSpecific::${noteId}`;
  const tag = await lookupTag(account, recordName).catch(() => undefined);
  await account
    .ask('ckdatabasews', `${PATH}/records/modify`, {
      operations: [
        {
          operationType: tag ? 'update' : 'forceUpdate',
          record: {
            recordName,
            recordType: 'Note_UserSpecific',
            ...(tag ? { recordChangeTag: tag } : {}),
            fields: {
              Note: { value: { recordName: noteId, action: 'NONE' }, type: 'REFERENCE' },
              IsPinned: { value: pinned ? 1 : 0, type: 'INT64' },
              ModificationDate: { value: Date.now(), type: 'TIMESTAMP' },
            },
          },
        },
      ],
      zoneID: ZONE,
      atomic: false,
    })
    .catch(() => undefined);
}

/** Creates a brand-new iCloud Note directly on Apple CloudKit `com.apple.notes`. */
export async function createAppleNote(
  account: AppleAccount,
  input: {
    readonly id?: string;
    readonly folderId?: string;
    readonly markdown: string;
    readonly created: number;
    readonly edited: number;
    readonly pinned?: boolean;
  },
): Promise<{
  readonly id: string;
  readonly folderId: string;
  readonly changeTag?: string;
  readonly edited: number;
}> {
  const recordName = input.id || newCloudUuid();
  const folderId = input.folderId || DEFAULT_FOLDER_ID;
  const { text, runs, title, snippet } = markdownToAppleRuns(input.markdown);
  const protoBytes = await encodeAppleNoteProtobuf(text, runs);
  const created = Math.round(input.created || Date.now());
  const edited = Math.round(input.edited || created);
  const told = (await account.ask('ckdatabasews', `${PATH}/records/modify`, {
    operations: [
      {
        operationType: 'create',
        record: {
          recordName,
          recordType: 'Note',
          fields: {
            Folder: { value: { recordName: folderId, action: 'NONE' }, type: 'REFERENCE' },
            Folders: { value: [{ recordName: folderId, action: 'NONE' }], type: 'REFERENCE_LIST' },
            TitleEncrypted: { value: bytesToBase64(encoder.encode(title)), type: 'ENCRYPTED_BYTES' },
            SnippetEncrypted: { value: bytesToBase64(encoder.encode(snippet)), type: 'ENCRYPTED_BYTES' },
            TextDataEncrypted: { value: bytesToBase64(protoBytes), type: 'ENCRYPTED_BYTES' },
            CreationDate: { value: created, type: 'TIMESTAMP' },
            ModificationDate: { value: edited, type: 'TIMESTAMP' },
            FoldersModificationDate: { value: edited, type: 'TIMESTAMP' },
            Deleted: { value: 0, type: 'INT64' },
            MinimumSupportedNotesVersion: { value: 0, type: 'INT64' },
          },
        },
      },
    ],
    zoneID: ZONE,
    atomic: false,
  })) as { readonly records?: readonly CloudRecord[] };
  const rec = told.records?.[0];
  if (rec?.serverErrorCode) {
    throw new Error(`iCloud Notes create: ${rec.serverErrorCode} ${rec.reason ?? ''}`.trim());
  }
  const finalId = rec?.recordName ?? recordName;
  if (input.pinned) await setAppleNotePinned(account, finalId, true);
  return {
    id: finalId,
    folderId,
    ...(rec?.recordChangeTag ? { changeTag: rec.recordChangeTag } : {}),
    edited,
  };
}

/** Pushes an edited iCloud note back to Apple CloudKit in place (preserving recordName & changeTag). */
export async function saveAppleNote(
  account: AppleAccount,
  input: {
    readonly id: string;
    readonly markdown: string;
    readonly edited: number;
    readonly pinned: boolean;
    readonly pinnedChanged?: boolean;
    readonly changeTag?: string;
  },
): Promise<{ readonly changeTag?: string; readonly edited: number }> {
  const { text, runs, title, snippet } = markdownToAppleRuns(input.markdown);
  const protoBytes = await encodeAppleNoteProtobuf(text, runs);
  let tag = input.changeTag ?? (await lookupTag(account, input.id));
  const buildOp = (changeTag?: string) => ({
    operationType: 'update',
    record: {
      recordName: input.id,
      recordType: 'Note',
      ...(changeTag ? { recordChangeTag: changeTag } : {}),
      // Only send schema-valid `Note` fields (pinning lives on `Note_UserSpecific`, not `Note`).
      fields: {
        TitleEncrypted: { value: bytesToBase64(encoder.encode(title)), type: 'ENCRYPTED_BYTES' },
        SnippetEncrypted: { value: bytesToBase64(encoder.encode(snippet)), type: 'ENCRYPTED_BYTES' },
        TextDataEncrypted: { value: bytesToBase64(protoBytes), type: 'ENCRYPTED_BYTES' },
        ModificationDate: { value: Math.round(input.edited), type: 'TIMESTAMP' },
      },
    },
  });
  for (let attempt = 0; attempt < 2; attempt += 1) {
    const told = (await account.ask('ckdatabasews', `${PATH}/records/modify`, {
      operations: [buildOp(tag)],
      zoneID: ZONE,
      atomic: false,
    })) as { readonly records?: readonly CloudRecord[] };
    const rec = told.records?.[0];
    if (rec?.serverErrorCode === 'CONFLICT' && attempt === 0) {
      tag = await lookupTag(account, input.id);
      continue;
    }
    if (rec?.serverErrorCode) {
      throw new Error(`iCloud Notes save: ${rec.serverErrorCode} ${rec.reason ?? ''}`.trim());
    }
    if (input.pinnedChanged) {
      await setAppleNotePinned(account, input.id, input.pinned);
    }
    return { ...(rec?.recordChangeTag ? { changeTag: rec.recordChangeTag } : {}), edited: input.edited };
  }
  return { edited: input.edited };
}

/** Moves an iCloud note to/from Deleted/Trash on Apple CloudKit in place. */
export async function deleteAppleNote(
  account: AppleAccount,
  id: string,
  changeTag?: string,
  deleted = true,
): Promise<void> {
  const tag = changeTag ?? (await lookupTag(account, id));
  const told = (await account.ask('ckdatabasews', `${PATH}/records/modify`, {
    operations: [
      {
        operationType: 'update',
        record: {
          recordName: id,
          recordType: 'Note',
          ...(tag ? { recordChangeTag: tag } : {}),
          fields: {
            Deleted: { value: deleted ? 1 : 0, type: 'INT64' },
            ModificationDate: { value: Date.now(), type: 'TIMESTAMP' },
          },
        },
      },
    ],
    zoneID: ZONE,
    atomic: false,
  })) as { readonly records?: readonly CloudRecord[] };
  const rec = told.records?.[0];
  if (rec?.serverErrorCode) {
    throw new Error(`iCloud Notes delete: ${rec.serverErrorCode} ${rec.reason ?? ''}`.trim());
  }
}
