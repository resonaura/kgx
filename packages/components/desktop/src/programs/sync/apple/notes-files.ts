/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { AppleAccount } from './account.js';
import { bytesToBase64 } from './srp.js';

export interface AppleAttachmentMeta {
  readonly id: string;
  readonly noteId?: string;
  readonly parentId?: string;
  readonly mediaId?: string;
  readonly uti: string;
  readonly name: string;
  readonly mime: string;
  readonly size: number;
  readonly downloadUrl?: string;
  readonly previewUrl?: string;
  readonly webUrl?: string;
}

export interface DownloadedAppleAttachment {
  readonly id: string;
  readonly name: string;
  readonly mime: string;
  readonly size: number;
  readonly data: string;
}

const MAX_ATTACHMENT_BYTES = 18_000_000;
const DOWNLOAD_CONCURRENCY = 4;

const UTI_MAP: readonly (readonly [RegExp, string, string])[] = [
  [/public\.jpeg|public\.jpg/i, 'image/jpeg', '.jpg'],
  [/public\.png/i, 'image/png', '.png'],
  [/public\.heic|public\.heif/i, 'image/heic', '.heic'],
  [/com\.compuserve\.gif|public\.gif/i, 'image/gif', '.gif'],
  [/org\.webmproject\.webp|public\.webp/i, 'image/webp', '.webp'],
  [/public\.svg/i, 'image/svg+xml', '.svg'],
  [/com\.adobe\.pdf|public\.pdf/i, 'application/pdf', '.pdf'],
  [/m4a-audio|mpeg-4-audio/i, 'audio/mp4', '.m4a'],
  [/public\.mp3/i, 'audio/mpeg', '.mp3'],
  [/wav/i, 'audio/wav', '.wav'],
  [/quicktime-movie|mpeg-4$/i, 'video/mp4', '.mp4'],
  [/wordprocessingml\.document/i, 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', '.docx'],
  [/spreadsheetml\.sheet/i, 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', '.xlsx'],
  [/presentationml\.presentation/i, 'application/vnd.openxmlformats-officedocument.presentationml.presentation', '.pptx'],
  [/com\.microsoft\.word/i, 'application/msword', '.doc'],
  [/public\.plain-text|public\.utf8-plain-text/i, 'text/plain', '.txt'],
  [/net\.daringfireball\.markdown/i, 'text/markdown', '.md'],
  [/public\.comma-separated-values/i, 'text/csv', '.csv'],
  [/public\.json/i, 'application/json', '.json'],
  [/public\.zip-archive/i, 'application/zip', '.zip'],
  [/com\.apple\.notes\.gallery|com\.apple\.paper/i, 'image/jpeg', '.jpg'],
];

/** Maps an Apple UTI string to a standard MIME type and default file extension. */
export function mimeForUti(uti: string, filename = ''): readonly [string, string] {
  for (const [pattern, mime, ext] of UTI_MAP) {
    if (pattern.test(uti)) return [mime, ext];
  }
  const lower = filename.toLowerCase();
  if (lower.endsWith('.pdf')) return ['application/pdf', '.pdf'];
  if (lower.endsWith('.png')) return ['image/png', '.png'];
  if (lower.endsWith('.jpg') || lower.endsWith('.jpeg')) return ['image/jpeg', '.jpg'];
  if (lower.endsWith('.docx'))
    return ['application/vnd.openxmlformats-officedocument.wordprocessingml.document', '.docx'];
  if (lower.endsWith('.xlsx'))
    return ['application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', '.xlsx'];
  if (lower.endsWith('.txt')) return ['text/plain', '.txt'];
  if (lower.endsWith('.md')) return ['text/markdown', '.md'];
  if (lower.endsWith('.m4a')) return ['audio/mp4', '.m4a'];
  return ['application/octet-stream', ''];
}

function resolveDownloadUrl(template: string, filename: string): string {
  return template.replaceAll('${f}', encodeURIComponent(filename || 'attachment'));
}

function sniffImageMime(bytes: Uint8Array, fallback: string): string {
  if (bytes.length >= 4 && bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47)
    return 'image/png';
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff)
    return 'image/jpeg';
  if (bytes.length >= 4 && bytes[0] === 0x25 && bytes[1] === 0x50 && bytes[2] === 0x44 && bytes[3] === 0x46)
    return 'application/pdf';
  if (bytes.length >= 4 && bytes[0] === 0x47 && bytes[1] === 0x49 && bytes[2] === 0x46)
    return 'image/gif';
  return fallback;
}

/** Downloads uncached iCloud Notes attachments (PDFs, images, scans, docs, audio) as data URLs. */
export async function downloadAppleAttachments(
  account: Pick<AppleAccount, 'load'>,
  attachments: readonly AppleAttachmentMeta[],
  alreadyHave: ReadonlySet<string>,
): Promise<readonly DownloadedAppleAttachment[]> {
  const pending = attachments.filter((att) => {
    if (alreadyHave.has(att.id)) return false;
    if (att.size > MAX_ATTACHMENT_BYTES) return false;
    return Boolean(att.downloadUrl || att.previewUrl);
  });
  if (pending.length === 0) return [];
  const results: DownloadedAppleAttachment[] = [];
  for (let i = 0; i < pending.length; i += DOWNLOAD_CONCURRENCY) {
    const slice = pending.slice(i, i + DOWNLOAD_CONCURRENCY);
    const loaded = await Promise.all(
      slice.map(async (att): Promise<DownloadedAppleAttachment | null> => {
        const rawUrl = att.downloadUrl ?? att.previewUrl;
        if (!rawUrl) return null;
        try {
          const bytes = await account.load(resolveDownloadUrl(rawUrl, att.name));
          if (bytes.length === 0 || bytes.length > MAX_ATTACHMENT_BYTES) return null;
          const mime = sniffImageMime(bytes, att.mime);
          return {
            id: att.id,
            name: att.name,
            mime,
            size: bytes.length,
            data: `data:${mime};base64,${bytesToBase64(bytes)}`,
          };
        } catch {
          return null;
        }
      }),
    );
    for (const one of loaded) {
      if (one) results.push(one);
    }
  }
  return results;
}
