/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { AppleAccount } from './account.js';
import {
  downloadAppleAttachments,
  mimeForUti,
  type AppleAttachmentMeta,
  type DownloadedAppleAttachment,
} from './notes-files.js';
import { decodeAppleNoteProtobuf } from './notes-proto.js';
import {
  createAppleNote,
  defaultAppleNotesFolderId,
  deleteAppleNote,
  saveAppleNote,
  setAppleNotePinned,
} from './notes-write.js';
import { base64ToBytes } from './srp.js';

export {
  createAppleNote,
  defaultAppleNotesFolderId,
  deleteAppleNote,
  downloadAppleAttachments,
  mimeForUti,
  saveAppleNote,
  setAppleNotePinned,
};
export type { AppleAttachmentMeta, DownloadedAppleAttachment };

const PATH = '/database/1/com.apple.notes/production/private';
const ZONE = { zoneName: 'Notes' };
const TRASH = 'TrashFolder-CloudKit';
/** Notes whose text is asked for at once (streamed newest-first). */
const TEXTS = 25;
/** Parallel asset fetches per batch for large notes. */
const ASSET_CONCURRENCY = 6;

export interface AppleNote {
  readonly id: string;
  readonly title: string;
  readonly folder: string;
  readonly folderId?: string;
  readonly changeTag?: string;
  readonly markdown: string;
  readonly created: number;
  readonly edited: number;
  readonly pinned: boolean;
  readonly attachments: readonly AppleAttachmentMeta[];
}

export interface AppleNotesResult {
  readonly pins: ReadonlyMap<string, boolean>;
  readonly all: ReadonlySet<string>;
  readonly changed: readonly AppleNote[];
  readonly deleted: readonly string[];
  readonly folders: Readonly<Record<string, string>>;
  readonly nextSyncToken?: string;
  readonly full: boolean;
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

const decoder = new TextDecoder();

function wordsOf(field: Field | undefined): string {
  if (typeof field?.value !== 'string') return '';
  try {
    return decoder.decode(base64ToBytes(field.value));
  } catch {
    return field.value;
  }
}
const refOf = (field: Field | undefined): string | undefined => {
  const one: unknown = Array.isArray(field?.value) ? field.value[0] : field?.value;
  const name: unknown = typeof one === 'object' && one !== null && Reflect.get(one, 'recordName');
  return typeof name === 'string' ? name : undefined;
};
const timeOf = (field: Field | undefined, or: number | undefined): number => {
  if (typeof field?.value === 'number' && Number.isFinite(field.value) && field.value > 0) {
    return field.value;
  }
  return typeof or === 'number' && Number.isFinite(or) && or > 0 ? or : 0;
};

const urlOfAsset = (value: unknown): string | undefined => {
  if (typeof value !== 'object' || value === null) return undefined;
  const url = Reflect.get(value, 'downloadURL');
  return typeof url === 'string' && url.length > 0 ? url : undefined;
};

interface ChangesResult {
  readonly records: readonly CloudRecord[];
  readonly deletedIds: readonly string[];
  readonly nextSyncToken?: string;
  readonly expired: boolean;
}

/** Fetches records from the Notes CloudKit zone, optionally incrementally from `initialToken`. */
async function changes(
  account: AppleAccount,
  kinds: readonly string[],
  keys?: readonly string[],
  initialToken?: string,
): Promise<ChangesResult> {
  const records: CloudRecord[] = [];
  const deletedIds: string[] = [];
  let from = initialToken;
  for (;;) {
    const told = (await account.ask('ckdatabasews', `${PATH}/changes/zone`, {
      zones: [
        {
          zoneID: ZONE,
          desiredRecordTypes: kinds,
          ...(keys ? { desiredKeys: keys } : {}),
          reverse: false,
          ...(from === undefined ? {} : { syncToken: from }),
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
      return { records: [], deletedIds: [], expired: false };
    }
    if (zone?.serverErrorCode === 'CHANGE_TOKEN_EXPIRED') {
      return { records: [], deletedIds: [], expired: true };
    }
    if (zone?.serverErrorCode) throw new Error(`iCloud Notes: ${zone.serverErrorCode}`);
    for (const rec of zone?.records ?? []) {
      if (rec.deleted && rec.recordType === 'Note_UserSpecific') {
        records.push({...rec, fields:{...rec.fields, Deleted:{value:1}}});
      } else if (rec.deleted) deletedIds.push(rec.recordName);
      else if (rec.fields) records.push(rec);
    }
    const nextToken = zone?.syncToken;
    if (!zone?.moreComing || nextToken === undefined || nextToken === from) {
      return {
        records,
        deletedIds,
        ...(nextToken !== undefined ? { nextSyncToken: nextToken } : {}),
        expired: false,
      };
    }
    from = nextToken;
  }
}

async function textOf(
  record: CloudRecord,
  account: AppleAccount,
): Promise<{ readonly markdown: string; readonly protoAttIds: readonly string[] } | undefined> {
  const { fields = {} } = record;
  const inline = fields.TextDataEncrypted?.value ?? fields.TextData?.value;
  if (typeof inline === 'string' && inline) {
    const decoded = await decodeAppleNoteProtobuf(base64ToBytes(inline));
    return { markdown: decoded.markdown, protoAttIds: decoded.attachments.map((a) => a.identifier) };
  }
  const url = urlOfAsset(fields.TextDataAsset?.value);
  if (!url) return undefined;
  const answer = await account.load(url);
  const decoded = await decodeAppleNoteProtobuf(answer);
  return { markdown: decoded.markdown, protoAttIds: decoded.attachments.map((a) => a.identifier) };
}

function parseAttachments(
  attRecords: readonly CloudRecord[],
  mediaRecords: readonly CloudRecord[],
): {
  readonly byNote: ReadonlyMap<string, readonly AppleAttachmentMeta[]>;
  readonly childrenOfParent: ReadonlyMap<string, readonly string[]>;
} {
  const mediaById = new Map<string, { readonly url?: string; readonly filename: string; readonly size: number }>();
  for (const med of mediaRecords) {
    const f = med.fields ?? {};
    if (f.Deleted?.value) continue;
    const asset = f.Asset?.value;
    const size = typeof asset === 'object' && asset !== null ? Number(Reflect.get(asset, 'size') ?? 0) : 0;
    mediaById.set(med.recordName, {
      url: urlOfAsset(asset),
      filename: wordsOf(f.FilenameEncrypted),
      size: Number.isFinite(size) ? size : 0,
    });
  }

  // First pass: map parentAttachment -> noteId so child scan/gallery pages attach to their note.
  const noteOfAtt = new Map<string, string>();
  const rawAtts: { readonly rec: CloudRecord; readonly parentId?: string; readonly noteId?: string }[] = [];
  for (const rec of attRecords) {
    const f = rec.fields ?? {};
    if (f.Deleted?.value) continue;
    const noteId = refOf(f.Note);
    const parentId = refOf(f.ParentAttachment);
    if (noteId) noteOfAtt.set(rec.recordName, noteId);
    rawAtts.push({ rec, ...(parentId ? { parentId } : {}), ...(noteId ? { noteId } : {}) });
  }

  const byNote = new Map<string, AppleAttachmentMeta[]>();
  const childrenOfParent = new Map<string, string[]>();
  const childParents = new Set<string>();
  for (const item of rawAtts) {
    if (item.parentId) childParents.add(item.parentId);
  }

  // Keep attachments ordered by CreationDate so positional `{{icloud-att-slot}}` matching is deterministic.
  rawAtts.sort(
    (a, b) =>
      timeOf(a.rec.fields?.CreationDate, a.rec.created?.timestamp) -
      timeOf(b.rec.fields?.CreationDate, b.rec.created?.timestamp),
  );

  for (const { rec, parentId, noteId: directNote } of rawAtts) {
    const f = rec.fields ?? {};
    const resolvedNote = directNote ?? (parentId ? noteOfAtt.get(parentId) : undefined);
    if (!resolvedNote) continue;
    const uti =
      (typeof f.UTI?.value === 'string' && f.UTI.value) || wordsOf(f.UTIEncrypted) || 'public.data';
    const mediaId = refOf(f.Media);
    const media = mediaId ? mediaById.get(mediaId) : undefined;
    const previews = Array.isArray(f.PreviewImages?.value) ? f.PreviewImages.value : [];
    const previewUrl = urlOfAsset(previews[0]);
    const webUrl = typeof f.URLString?.value === 'string' ? f.URLString.value : undefined;
    if (childParents.has(rec.recordName) && !media?.url && !webUrl) continue;

    const title = wordsOf(f.TitleEncrypted) || (typeof f.UserTitle?.value === 'string' ? f.UserTitle.value : '');
    const rawName = media?.filename || title || `Attachment-${rec.recordName.slice(0, 8)}`;
    const [mime, ext] = mimeForUti(uti, rawName);
    const hasExt = /\.[a-z0-9]{2,5}$/i.test(rawName);
    const name = !hasExt && ext ? `${rawName}${ext}` : rawName;
    const size = Number(f.FileSize?.value ?? media?.size ?? 0) || 0;

    const meta: AppleAttachmentMeta = {
      id: rec.recordName,
      noteId: resolvedNote,
      ...(parentId ? { parentId } : {}),
      ...(mediaId ? { mediaId } : {}),
      uti,
      name,
      mime,
      size,
      ...(media?.url ? { downloadUrl: media.url } : {}),
      ...(previewUrl ? { previewUrl } : {}),
      ...(webUrl ? { webUrl } : {}),
    };
    if (parentId) {
      const kids = childrenOfParent.get(parentId) ?? [];
      kids.push(rec.recordName);
      childrenOfParent.set(parentId, kids);
    }
    const list = byNote.get(resolvedNote) ?? [];
    list.push(meta);
    byNote.set(resolvedNote, list);
  }
  return { byNote, childrenOfParent };
}

/**
 * Fetches notes (and embedded attachments/documents) from iCloud Notes.
 * Pass `syncToken` for fast (~250ms) incremental delta updates; falls back to full pull on expiry.
 */
export async function appleNotes(
  account: AppleAccount,
  known: ReadonlyMap<string, number> = new Map(),
  options?: {
    readonly syncToken?: string;
    readonly refreshPins?: boolean;
    readonly knownPins?: ReadonlyMap<string, boolean>;
    readonly knownFolders?: Readonly<Record<string, string>>;
    readonly onBatch?: (batch: readonly AppleNote[], total: number) => void;
  },
): Promise<AppleNotesResult> {
  const folderMap = new Map<string, string>(Object.entries(options?.knownFolders ?? {}));
  let syncToken = options?.syncToken;
  let full = syncToken === undefined;

  const ALL_TYPES = ['Note', 'Note_UserSpecific', 'Attachment', 'InlineAttachment', 'Media'];
  let zoneResult: ChangesResult;
  if (full) {
    const folderRes = await changes(account, ['Folder'], ['TitleEncrypted', 'ParentFolder']);
    for (const rec of folderRes.records) {
      const title = wordsOf(rec.fields?.TitleEncrypted);
      if (title) folderMap.set(rec.recordName, title);
    }
    zoneResult = await changes(account, ALL_TYPES);
  } else {
    zoneResult = await changes(account, ['Folder', ...ALL_TYPES], undefined, syncToken);
    if (zoneResult.expired) {
      syncToken = undefined;
      full = true;
      const folderRes = await changes(account, ['Folder'], ['TitleEncrypted', 'ParentFolder']);
      for (const rec of folderRes.records) {
        const title = wordsOf(rec.fields?.TitleEncrypted);
        if (title) folderMap.set(rec.recordName, title);
      }
      zoneResult = await changes(account, ALL_TYPES);
    }
  }

  const noteRecords: CloudRecord[] = [];
  const attRecords: CloudRecord[] = [];
  const mediaRecords: CloudRecord[] = [];
  const pinnedByNote = new Map<string, boolean>();
  const inlineTextById = new Map<string, string>();
  const deletedSet = new Set<string>(zoneResult.deletedIds);

  // A cursor from an older client can be up-to-date on bodies but missing all pins.
  const snapshot = !full && options?.refreshPins
    ? await changes(account, ['Note_UserSpecific'], ['IsPinned', 'Note', 'Deleted'])
    : undefined;
  for (const rec of [...(snapshot?.records ?? []), ...zoneResult.records]) {
    const type = rec.recordType;
    if (type === 'Folder') {
      const title = wordsOf(rec.fields?.TitleEncrypted);
      if (title) folderMap.set(rec.recordName, title);
    } else if (type === 'Note_UserSpecific') {
      const f = rec.fields ?? {};
      const noteId = refOf(f.Note) ?? rec.recordName.split('::').at(-1);
      if (noteId && (f.Deleted?.value || f.IsPinned !== undefined)) {
        pinnedByNote.set(noteId, !f.Deleted?.value && Boolean(f.IsPinned?.value));
      }
    } else if (type === 'InlineAttachment') {
      const alt = wordsOf(rec.fields?.AltTextEncrypted) || wordsOf(rec.fields?.TokenContentIdentifierEncrypted);
      if (alt) inlineTextById.set(rec.recordName, alt);
    } else if (type === 'Attachment') {
      attRecords.push(rec);
    } else if (type === 'Media') {
      mediaRecords.push(rec);
    } else if (type === 'Note' || rec.fields?.TitleEncrypted || rec.fields?.SnippetEncrypted) {
      const f = rec.fields ?? {};
      const folder = refOf(f.Folder) ?? refOf(f.Folders);
      if (f.Deleted?.value || folder === TRASH) deletedSet.add(rec.recordName);
      else noteRecords.push(rec);
    }
  }

  // If incremental delta touched attachments whose Media wasn't in the delta, resolve missing Media records.
  const haveMedia = new Set(mediaRecords.map((m) => m.recordName));
  const missingMediaIds = attRecords
    .map((a) => refOf(a.fields?.Media))
    .filter((id): id is string => Boolean(id && !haveMedia.has(id)));
  if (missingMediaIds.length > 0) {
    const looked = (await account
      .ask('ckdatabasews', `${PATH}/records/lookup`, {
        records: [...new Set(missingMediaIds)].slice(0, 100).map((recordName) => ({ recordName })),
        zoneID: ZONE,
      })
      .catch(() => ({ records: [] }))) as { readonly records?: readonly CloudRecord[] };
    mediaRecords.push(...(looked.records ?? []).filter((r) => !r.deleted && r.fields));
  }

  const { byNote: attachmentsByNote, childrenOfParent } = parseAttachments(attRecords, mediaRecords);
  const editedOf = (one: CloudRecord): number =>
    timeOf(one.fields?.ModificationDate, one.modified?.timestamp);

  // A change of pin alone needs no note body or attachment downloads.
  const wanted = noteRecords
    .filter((one) => known.get(one.recordName) !== editedOf(one) || (!full && attachmentsByNote.has(one.recordName)))
    .toSorted((a, b) => editedOf(b) - editedOf(a));

  const toAppleNote = (
    one: CloudRecord,
    decoded: { readonly markdown: string; readonly protoAttIds: readonly string[] } | undefined,
  ): AppleNote => {
    const { fields = {} } = one;
    const title = wordsOf(fields.TitleEncrypted);
    const edited = editedOf(one);
    const folderId = refOf(fields.Folder) ?? refOf(fields.Folders);
    const rawAtts = attachmentsByNote.get(one.recordName) ?? [];
    let markdown = decoded?.markdown ?? `# ${title}\n\n${wordsOf(fields.SnippetEncrypted)}`.trim();
    // Expand parent gallery/scan container IDs into their downloaded child page markers.
    for (const [parentId, childIds] of childrenOfParent) {
      const marker = `{{icloud-att:${parentId}}}`;
      if (markdown.includes(marker)) {
        markdown = markdown.replaceAll(
          marker,
          childIds.map((cid) => `{{icloud-att:${cid}}}`).join('\n'),
        );
      }
    }
    // Expand InlineAttachment markers (hashtags, mentions, links) into readable inline text.
    for (const [inlineId, text] of inlineTextById) {
      const marker = `{{icloud-att:${inlineId}}}`;
      if (markdown.includes(marker)) markdown = markdown.replaceAll(marker, text);
    }
    const fileAtts: AppleAttachmentMeta[] = [];
    for (const att of rawAtts) {
      if (att.webUrl && !att.downloadUrl && !att.previewUrl) {
        const linkMd = `[${att.name}](${att.webUrl})`;
        const marker = `{{icloud-att:${att.id}}}`;
        markdown = markdown.includes(marker)
          ? markdown.replaceAll(marker, linkMd)
          : `${markdown}\n\n${linkMd}`;
      } else {
        fileAtts.push(att);
      }
    }
    // Match positional `{{icloud-att-slot}}` placeholders (for runs whose protobuf omitted AttachmentInfo)
    // to unreferenced child attachments in creation order so `[OBJ]` never leaks into rendered notes.
    const unreferenced = fileAtts.filter((a) => !markdown.includes(`{{icloud-att:${a.id}}}`));
    let slotIdx = 0;
    while (markdown.includes('{{icloud-att-slot}}')) {
      const next = unreferenced[slotIdx++];
      markdown = markdown.replace('{{icloud-att-slot}}', next ? `{{icloud-att:${next.id}}}` : '');
    }
    markdown = markdown.replaceAll('\ufffc', '');
    return {
      id: one.recordName,
      title,
      folder: (folderId ? folderMap.get(folderId) : undefined) || 'iCloud',
      ...(folderId ? { folderId } : {}),
      ...(one.recordChangeTag ? { changeTag: one.recordChangeTag } : {}),
      markdown,
      created: timeOf(fields.CreationDate, one.created?.timestamp) || edited,
      edited,
      pinned: pinnedByNote.get(one.recordName) ?? (fields.IsPinned ? Boolean(fields.IsPinned.value) : options?.knownPins?.get(one.recordName) ?? false),
      attachments: fileAtts,
    };
  };

  const changed: AppleNote[] = [];
  for (let from = 0; from < wanted.length; from += TEXTS) {
    const slice = wanted.slice(from, from + TEXTS);
    const told = (await account.ask('ckdatabasews', `${PATH}/records/lookup`, {
      records: slice.map(({ recordName }) => ({ recordName })),
      zoneID: ZONE,
    })) as { readonly records?: readonly CloudRecord[] };
    const fetched = told.records ?? [];
    const byId = new Map<string, CloudRecord>(fetched.map((r) => [r.recordName, r]));
    const texts = new Map<string, { readonly markdown: string; readonly protoAttIds: readonly string[] }>();
    for (let i = 0; i < fetched.length; i += ASSET_CONCURRENCY) {
      const group = fetched.slice(i, i + ASSET_CONCURRENCY);
      const resolved = await Promise.all(
        group.map(async (one) => [one.recordName, await textOf(one, account).catch(() => undefined)] as const),
      );
      for (const [id, text] of resolved) {
        if (text !== undefined) texts.set(id, text);
      }
    }
    const batch = slice.map((one) => {
      const fresh = byId.get(one.recordName) ?? one;
      return toAppleNote(fresh, texts.get(one.recordName));
    });
    changed.push(...batch);
    options?.onBatch?.(batch, noteRecords.length);
  }

  return {
    pins: pinnedByNote,
    all: new Set(noteRecords.map(({ recordName }) => recordName)),
    changed,
    deleted: [...deletedSet],
    folders: Object.fromEntries(folderMap),
    ...(zoneResult.nextSyncToken !== undefined ? { nextSyncToken: zoneResult.nextSyncToken } : {}),
    full,
  };
}
