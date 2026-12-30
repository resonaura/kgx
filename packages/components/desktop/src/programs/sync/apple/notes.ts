/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { AppleAccount } from './account.js';
import { decodeAppleNoteProtobuf } from './notes-proto.js';
import { base64ToBytes } from './srp.js';

const PATH = '/database/1/com.apple.notes/production/private';
const ZONE = { zoneName: 'Notes' };
const TRASH = 'TrashFolder-CloudKit';
/** Notes whose text is asked for at once. */
const TEXTS = 50;

export interface AppleNote {
  readonly id: string;
  readonly title: string;
  readonly folder: string;
  readonly markdown: string;
  readonly created: number;
  readonly edited: number;
  readonly pinned: boolean;
}

interface Field {
  readonly value?: unknown;
}
interface CloudRecord {
  readonly recordName: string;
  readonly recordType?: string;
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
    // Some accounts give the text as it is.
    return field.value;
  }
}
const refOf = (field: Field | undefined): string | undefined => {
  const one: unknown = Array.isArray(field?.value) ? field.value[0] : field?.value;
  const name: unknown = typeof one === 'object' && one !== null && Reflect.get(one, 'recordName');
  return typeof name === 'string' ? name : undefined;
};
const timeOf = (field: Field | undefined, or: number | undefined): number =>
  typeof field?.value === 'number' ? field.value : (or ?? 0);

/** All records of these kinds. The service gives them in parts. */
async function changes(
  account: AppleAccount,
  kinds: readonly string[],
  keys: readonly string[],
): Promise<readonly CloudRecord[]> {
  const found: CloudRecord[] = [];
  let from: string | undefined;
  for (;;) {
    const told = (await account.ask('ckdatabasews', `${PATH}/changes/zone`, {
      zones: [
        {
          zoneID: ZONE,
          desiredRecordTypes: kinds,
          desiredKeys: keys,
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
    // An account that never had a note has no place for them either.
    if (zone?.serverErrorCode === 'ZONE_NOT_FOUND') return [];
    if (zone?.serverErrorCode) throw new Error(`iCloud Notes: ${zone.serverErrorCode}`);
    found.push(...(zone?.records ?? []).filter(({ deleted, fields }) => !deleted && fields));
    if (!zone?.moreComing || zone.syncToken === undefined || zone.syncToken === from) return found;
    from = zone.syncToken;
  }
}

async function textOf(record: CloudRecord, account: AppleAccount): Promise<string | undefined> {
  const { fields = {} } = record;
  const inline = fields.TextDataEncrypted?.value ?? fields.TextData?.value;
  if (typeof inline === 'string' && inline)
    return (await decodeAppleNoteProtobuf(base64ToBytes(inline))).markdown;
  const asset = fields.TextDataAsset?.value;
  const url: unknown =
    typeof asset === 'object' && asset !== null && Reflect.get(asset, 'downloadURL');
  if (typeof url !== 'string') return undefined;
  const answer = await account.load(url);
  return (await decodeAppleNoteProtobuf(answer)).markdown;
}

/**
 * The notes of iCloud. Those that are `known` with the same time of their last change are left out.
 * Locked ones stay with Apple: only a person who knows their password can read them.
 */
export async function appleNotes(
  account: AppleAccount,
  known: ReadonlyMap<string, number>,
): Promise<{ readonly all: ReadonlySet<string>; readonly changed: readonly AppleNote[] }> {
  const folders = new Map(
    (await changes(account, ['Folder'], ['TitleEncrypted', 'ParentFolder'])).map((one) => [
      one.recordName,
      wordsOf(one.fields?.TitleEncrypted),
    ]),
  );
  const records = (
    await changes(
      account,
      ['Note'],
      [
        'TitleEncrypted',
        'SnippetEncrypted',
        'CreationDate',
        'ModificationDate',
        'Deleted',
        'Folder',
        'Folders',
        'IsPinned',
      ],
    )
  ).filter(({ fields = {} }) => {
    const folder = refOf(fields.Folder) ?? refOf(fields.Folders);
    return !fields.Deleted?.value && folder !== TRASH;
  });
  const editedOf = (one: CloudRecord): number =>
    timeOf(one.fields?.ModificationDate, one.modified?.timestamp);
  const wanted = records.filter((one) => known.get(one.recordName) !== editedOf(one));
  const texts = new Map<string, string>();
  for (let from = 0; from < wanted.length; from += TEXTS) {
    const told = (await account.ask('ckdatabasews', `${PATH}/records/lookup`, {
      records: wanted.slice(from, from + TEXTS).map(({ recordName }) => ({ recordName })),
      zoneID: ZONE,
    })) as { readonly records?: readonly CloudRecord[] };
    for (const one of told.records ?? []) {
      const text = await textOf(one, account);
      if (text !== undefined) texts.set(one.recordName, text);
    }
  }
  return {
    all: new Set(records.map(({ recordName }) => recordName)),
    changed: wanted.map((one) => {
      const { fields = {} } = one;
      const title = wordsOf(fields.TitleEncrypted);
      const edited = editedOf(one);
      return {
        id: one.recordName,
        title,
        folder: folders.get(refOf(fields.Folder) ?? refOf(fields.Folders) ?? '') || 'iCloud',
        markdown:
          texts.get(one.recordName) ?? `# ${title}\n\n${wordsOf(fields.SnippetEncrypted)}`.trim(),
        created: timeOf(fields.CreationDate, one.created?.timestamp) || edited,
        edited,
        pinned: Boolean(fields.IsPinned?.value),
      };
    }),
  };
}
