/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

/**
 * Pure TypeScript OpenType / TrueType / TTC binary header parser.
 * Extracts family name, designer, license, version, and color-emoji / variable table tags
 * directly from `.ttf`, `.otf`, and `.ttc` (e.g. Apple Color Emoji.ttc) files.
 */

export interface ParsedFontMeta {
  readonly family: string;
  readonly subfamily: string;
  readonly fullName: string;
  readonly postScriptName: string;
  readonly version: string;
  readonly designer: string;
  readonly license: string;
  readonly tables: readonly string[];
  readonly isColorEmoji: boolean;
  readonly isVariable: boolean;
  readonly faceCount: number;
}

const COLOR_EMOJI_TABLES = new Set(['CBDT', 'CBLC', 'sbix', 'COLR', 'SVG ']);

function tagAt(view: DataView, offset: number): string {
  return String.fromCharCode(
    view.getUint8(offset),
    view.getUint8(offset + 1),
    view.getUint8(offset + 2),
    view.getUint8(offset + 3),
  );
}

function decodeUtf16Be(bytes: Uint8Array): string {
  let out = '';
  for (let i = 0; i + 1 < bytes.length; i += 2) {
    out += String.fromCharCode((bytes[i]! << 8) | bytes[i + 1]!);
  }
  return out;
}

function decodeLatin1(bytes: Uint8Array): string {
  let out = '';
  for (let i = 0; i < bytes.length; i++) {
    out += String.fromCharCode(bytes[i]!);
  }
  return out;
}

function fallbackNameFromFile(fileName: string): string {
  return fileName
    .replace(/\.[^.]+$/, '')
    .replace(/[-_]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function parseNameTable(bytes: Uint8Array, offset: number, length: number): Map<number, string> {
  const result = new Map<number, string>();
  if (offset + 6 > bytes.length || length < 6) return result;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const count = view.getUint16(offset + 2, false);
  const stringOffset = offset + view.getUint16(offset + 4, false);
  const priority = new Map<number, number>();

  for (let i = 0; i < count; i++) {
    const rec = offset + 6 + i * 12;
    if (rec + 12 > bytes.length) break;
    const platformId = view.getUint16(rec, false);
    const encodingId = view.getUint16(rec + 2, false);
    const languageId = view.getUint16(rec + 4, false);
    const nameId = view.getUint16(rec + 6, false);
    const strLen = view.getUint16(rec + 8, false);
    const strOff = view.getUint16(rec + 10, false);
    const start = stringOffset + strOff;
    if (start + strLen > bytes.length || strLen === 0) continue;

    // Prefer Windows Unicode English (3,1,0x409) > Unicode (0) > Windows Unicode any > Mac Roman English (1,0,0).
    let rank = 0;
    let decoded = '';
    const slice = bytes.subarray(start, start + strLen);
    if (platformId === 3 && (encodingId === 1 || encodingId === 10)) {
      rank = languageId === 0x0409 ? 5 : 3;
      decoded = decodeUtf16Be(slice);
    } else if (platformId === 0) {
      rank = 4;
      decoded = decodeUtf16Be(slice);
    } else if (platformId === 1 && encodingId === 0) {
      rank = languageId === 0 ? 2 : 1;
      decoded = decodeLatin1(slice);
    } else {
      continue;
    }

    const trimmed = decoded.replace(/\0/g, '').trim();
    if (!trimmed) continue;
    if ((priority.get(nameId) ?? 0) < rank) {
      priority.set(nameId, rank);
      result.set(nameId, trimmed);
    }
  }
  return result;
}

/** Parses metadata from a TrueType/OpenType/TTC font buffer; falls back gracefully for WOFF2. */
export function parseFontMetadata(bytes: Uint8Array, fileName: string): ParsedFontMeta {
  const baseName = fallbackNameFromFile(fileName) || 'Installed Font';
  const fallback: ParsedFontMeta = {
    family: baseName,
    subfamily: 'Regular',
    fullName: baseName,
    postScriptName: baseName.replace(/\s+/g, ''),
    version: '1.0',
    designer: 'User Installed',
    license: 'User Provided',
    tables: [],
    isColorEmoji: /emoji/i.test(baseName),
    isVariable: false,
    faceCount: 1,
  };
  if (bytes.length < 16) return fallback;

  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const magic = tagAt(view, 0);

  let sfntOffset = 0;
  let faceCount = 1;
  if (magic === 'ttcf') {
    faceCount = view.getUint32(8, false);
    if (faceCount < 1 || 16 > bytes.length) return fallback;
    sfntOffset = view.getUint32(12, false);
  } else if (magic === 'wOF2' || magic === 'wOFF') {
    return {
      ...fallback,
      tables: [magic],
      isColorEmoji: /emoji/i.test(baseName),
    };
  } else if (
    magic !== 'OTTO' &&
    magic !== 'true' &&
    magic !== 'typ1' &&
    view.getUint32(0, false) !== 0x00010000
  ) {
    return fallback;
  }

  if (sfntOffset + 12 > bytes.length) return fallback;
  const numTables = view.getUint16(sfntOffset + 4, false);
  const tables: string[] = [];
  let nameOffset = 0;
  let nameLength = 0;

  for (let i = 0; i < numTables; i++) {
    const entry = sfntOffset + 12 + i * 16;
    if (entry + 16 > bytes.length) break;
    const tag = tagAt(view, entry);
    tables.push(tag);
    if (tag === 'name') {
      nameOffset = view.getUint32(entry + 8, false);
      nameLength = view.getUint32(entry + 12, false);
    }
  }

  const names =
    nameLength > 0 ? parseNameTable(bytes, nameOffset, nameLength) : new Map<number, string>();
  const family = names.get(16) ?? names.get(1) ?? baseName;
  const subfamily = names.get(17) ?? names.get(2) ?? 'Regular';
  const fullName = names.get(4) ?? `${family} ${subfamily}`.trim();
  const postScriptName = names.get(6) ?? family.replace(/\s+/g, '');
  const version = names.get(5) ?? '1.0';
  const designer = names.get(9) ?? names.get(8) ?? 'Unknown Foundry';
  const license = names.get(13) ?? 'User Provided';
  const isColorEmoji =
    tables.some((tag) => COLOR_EMOJI_TABLES.has(tag)) || /emoji/i.test(`${family} ${fullName}`);

  return {
    family,
    subfamily,
    fullName,
    postScriptName,
    version,
    designer,
    license,
    tables,
    isColorEmoji,
    isVariable: tables.includes('fvar'),
    faceCount,
  };
}
