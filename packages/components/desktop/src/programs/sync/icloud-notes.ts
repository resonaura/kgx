/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { decodeAppleNoteProtobuf } from './apple-notes-proto.js';
import { base64ToBytes, resolveAppleUrl, type AppleICloudSession } from './apple-srp.js';
import { buildProxiedHeaders } from './proxy.js';

/**
 * iCloud Notes CloudKit client querying `com.apple.notes/production/private` (`Folder` and `Note`
 * records) and decoding gzipped `TextData` protobuf payloads into standard GFM Markdown.
 */

const decoder = new TextDecoder();

export interface ICloudNoteFolder {
  readonly recordName: string;
  readonly title: string;
}

export interface ICloudNoteRecord {
  readonly recordName: string;
  readonly title: string;
  readonly snippet: string;
  readonly folderName: string;
  readonly markdown: string;
  readonly modifiedAt: number;
  readonly isPinned: boolean;
}

interface CloudKitField {
  readonly value?: unknown;
  readonly type?: string;
}

interface CloudKitRecord {
  readonly recordName: string;
  readonly recordType: string;
  readonly fields?: Readonly<Record<string, CloudKitField>>;
  readonly modified?: { readonly timestamp?: number };
  readonly deleted?: boolean;
}

function decodeBase64Utf8(raw: unknown): string {
  if (typeof raw !== 'string' || raw.trim() === '') return '';
  try {
    return decoder.decode(base64ToBytes(raw));
  } catch {
    return raw;
  }
}

export class ICloudNotesClient {
  private readonly fetchFn: typeof fetch;

  constructor(
    readonly session: AppleICloudSession,
    fetchFn?: typeof fetch,
  ) {
    this.fetchFn = fetchFn ?? globalThis.fetch.bind(globalThis);
  }

  private endpoint(path: string): string {
    const base = `${this.session.ckDatabaseWsUrl}/database/1/com.apple.notes/production/private${path}`;
    return resolveAppleUrl(base, this.session.proxyUrl);
  }

  private headers(): Record<string, string> {
    return buildProxiedHeaders(
      {
        Accept: 'application/json',
        'Content-Type': 'application/json',
        Origin: 'https://www.icloud.com',
        Referer: 'https://www.icloud.com/',
        ...(this.session.cookies ? { Cookie: this.session.cookies } : {}),
      },
      this.session.proxyUrl,
    );
  }

  private async queryRecords(recordType: string): Promise<readonly CloudKitRecord[]> {
    const res = await this.fetchFn(this.endpoint('/records/query'), {
      method: 'POST',
      headers: this.headers(),
      body: JSON.stringify({
        zoneID: { zoneName: 'Notes' },
        query: { recordType },
      }),
    });
    if (!res.ok) {
      throw new Error(`iCloud Notes CloudKit query failed (${res.status}) for ${recordType}`);
    }
    const data = (await res.json()) as { readonly records?: readonly CloudKitRecord[] };
    return (data.records ?? []).filter((r) => !r.deleted);
  }

  /** Fetches all non-deleted iCloud Notes folders and notes, decoding protobuf bodies to Markdown. */
  async fetchNotes(): Promise<{
    readonly folders: readonly ICloudNoteFolder[];
    readonly notes: readonly ICloudNoteRecord[];
  }> {
    const folderRecords = await this.queryRecords('Folder').catch(
      () => [] as readonly CloudKitRecord[],
    );
    const folders: ICloudNoteFolder[] = folderRecords.map((rec) => ({
      recordName: rec.recordName,
      title:
        decodeBase64Utf8(rec.fields?.TitleEncrypted?.value) ||
        String(rec.fields?.Title?.value ?? 'iCloud'),
    }));
    const folderById = new Map(folders.map((f) => [f.recordName, f.title]));

    const noteRecords = await this.queryRecords('Note');
    const notes: ICloudNoteRecord[] = [];

    for (const rec of noteRecords) {
      const fields = rec.fields ?? {};
      const title =
        decodeBase64Utf8(fields.TitleEncrypted?.value) ||
        String(fields.Title?.value ?? '').trim() ||
        'Untitled iCloud Note';
      const snippet = decodeBase64Utf8(fields.SnippetEncrypted?.value);
      const folderRef = fields.Folder?.value as { readonly recordName?: string } | undefined;
      const folderName =
        (folderRef?.recordName ? folderById.get(folderRef.recordName) : undefined) ?? 'iCloud';
      const isPinned = Boolean(fields.IsPinned?.value);
      const modifiedAt =
        typeof fields.ModificationDate?.value === 'number'
          ? fields.ModificationDate.value
          : (rec.modified?.timestamp ?? Date.now());

      let markdown = '';
      const textDataField = fields.TextData?.value;
      if (typeof textDataField === 'string' && textDataField.length > 0) {
        try {
          const decoded = await decodeAppleNoteProtobuf(base64ToBytes(textDataField));
          markdown = decoded.markdown;
        } catch {
          markdown = `# ${title}\n\n${snippet}`.trim();
        }
      } else if (
        typeof textDataField === 'object' &&
        textDataField !== null &&
        'downloadURL' in textDataField &&
        typeof textDataField.downloadURL === 'string'
      ) {
        try {
          const dl = await this.fetchFn(
            resolveAppleUrl(textDataField.downloadURL, this.session.proxyUrl),
          );
          if (dl.ok) {
            const decoded = await decodeAppleNoteProtobuf(new Uint8Array(await dl.arrayBuffer()));
            markdown = decoded.markdown;
          }
        } catch {
          markdown = `# ${title}\n\n${snippet}`.trim();
        }
      }
      if (markdown === '') markdown = `# ${title}\n\n${snippet}`.trim();

      notes.push({
        recordName: rec.recordName,
        title,
        snippet,
        folderName,
        markdown,
        modifiedAt,
        isPinned,
      });
    }

    return { folders, notes };
  }
}
