/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { joinRuns } from '../model/runs.js';
import { ruleBlock, tableBlock, textBlock, type Block, type Run } from '../model/types.js';
import { readDocx } from './docx.js';
import { readHtmlDocument } from './html.js';
import { readRtf } from './rtf.js';

/**
 * Legacy Microsoft Word (`.doc`) binary reader.
 * - Sniffs real format first (RTF, HTML, or OOXML `.docx` renamed to `.doc`).
 * - Parses genuine OLE2 Compound File Binary Format (CFBF: FAT, DIFAT, MiniFAT, Directory)
 *   and Word 97–2003 FIB + CLX Piece Table (`PlcPcd`), supporting both UTF-16LE (Cyrillic,
 *   Unicode) and compressed CP1252 pieces, tables (`\x07`), page breaks (`\x0C`), and
 *   HYPERLINK field codes (`\x13 ... \x14 ... \x15`).
 */

const OLE2_MAGIC = [0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1] as const;
const ENDOFCHAIN = 0xfffffffe;
const FREESECT = 0xffffffff;
const MAX_CHAIN_STEPS = 200_000;

const CP1252_80_9F = '€\u0081‚ƒ„…†‡ˆ‰Š‹Œ\u008dŽ\u008f\u0090‘’“”•–—˜™š›œ\u009džŸ';

function decodeCp1252(bytes: Uint8Array): string {
  let out = '';
  for (let i = 0; i < bytes.length; i += 1) {
    const b = bytes[i]!;
    if (b >= 0x80 && b <= 0x9f) out += CP1252_80_9F[b - 0x80] ?? String.fromCharCode(b);
    else out += String.fromCharCode(b);
  }
  return out;
}

function decodeUtf16Le(bytes: Uint8Array): string {
  const len = bytes.byteLength - (bytes.byteLength % 2);
  let out = '';
  for (let i = 0; i < len; i += 2) {
    out += String.fromCharCode(bytes[i]! | (bytes[i + 1]! << 8));
  }
  return out;
}

export function isOle2(bytes: Uint8Array): boolean {
  if (bytes.byteLength < 512) return false;
  return OLE2_MAGIC.every((val, idx) => bytes[idx] === val);
}

interface CfbfEntry {
  readonly name: string;
  readonly type: number;
  readonly startSector: number;
  readonly size: number;
}

/** Parses an OLE2 Compound File into named streams. */
export function readOle2Streams(bytes: Uint8Array): Map<string, Uint8Array> {
  if (!isOle2(bytes)) throw new Error('Not an OLE2 Compound File.');
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const sectorShift = view.getUint16(30, true);
  const miniShift = view.getUint16(32, true);
  const sectorSize = 1 << sectorShift;
  const miniSectorSize = 1 << miniShift;
  if (sectorSize !== 512 && sectorSize !== 4096) {
    throw new Error(`Unsupported OLE2 sector size: ${sectorSize}`);
  }

  const firstDirSector = view.getUint32(48, true);
  const miniCutoff = view.getUint32(56, true);
  const firstMiniFatSector = view.getUint32(60, true);
  const firstDifatSector = view.getUint32(68, true);
  const difatCount = view.getUint32(72, true);

  const sectorSlice = (sector: number): Uint8Array => {
    const start = (sector + 1) * sectorSize;
    return bytes.subarray(start, Math.min(bytes.byteLength, start + sectorSize));
  };

  // Collect FAT sector numbers from inline DIFAT (109 entries) + chained DIFAT sectors
  const fatSectors: number[] = [];
  for (let i = 0; i < 109; i += 1) {
    const s = view.getUint32(76 + i * 4, true);
    if (s !== FREESECT && s !== ENDOFCHAIN) fatSectors.push(s);
  }
  let difatSector = firstDifatSector;
  for (let c = 0; c < difatCount && difatSector < 0xfffffff0; c += 1) {
    const slice = sectorSlice(difatSector);
    const dv = new DataView(slice.buffer, slice.byteOffset, slice.byteLength);
    const entriesPerSector = sectorSize / 4 - 1;
    for (let i = 0; i < entriesPerSector; i += 1) {
      const s = dv.getUint32(i * 4, true);
      if (s !== FREESECT && s !== ENDOFCHAIN) fatSectors.push(s);
    }
    difatSector = dv.getUint32(entriesPerSector * 4, true);
  }

  // Build FAT table
  const fat = new Uint32Array(fatSectors.length * (sectorSize / 4));
  let fatPos = 0;
  for (const sector of fatSectors) {
    const slice = sectorSlice(sector);
    const dv = new DataView(slice.buffer, slice.byteOffset, slice.byteLength);
    for (let i = 0; i + 4 <= slice.byteLength; i += 4) {
      fat[fatPos] = dv.getUint32(i, true);
      fatPos += 1;
    }
  }

  const readRegularStream = (start: number, expectedSize?: number): Uint8Array => {
    const chunks: Uint8Array[] = [];
    let current = start;
    let steps = 0;
    while (current < 0xfffffff0 && steps < MAX_CHAIN_STEPS) {
      chunks.push(sectorSlice(current));
      current = fat[current] ?? ENDOFCHAIN;
      steps += 1;
    }
    const rawLen = chunks.reduce((sum, ch) => sum + ch.byteLength, 0);
    const outLen = expectedSize !== undefined ? Math.min(expectedSize, rawLen) : rawLen;
    const out = new Uint8Array(outLen);
    let offset = 0;
    for (const chunk of chunks) {
      const take = Math.min(chunk.byteLength, outLen - offset);
      if (take <= 0) break;
      out.set(chunk.subarray(0, take), offset);
      offset += take;
    }
    return out;
  };

  // Parse directory entries (128 bytes each)
  const dirBytes = readRegularStream(firstDirSector);
  const entries: CfbfEntry[] = [];
  for (let off = 0; off + 128 <= dirBytes.byteLength; off += 128) {
    const dv = new DataView(dirBytes.buffer, dirBytes.byteOffset + off, 128);
    const type = dv.getUint8(66);
    if (type === 0) continue;
    const nameBytes = Math.min(64, dv.getUint16(64, true));
    const name = decodeUtf16Le(dirBytes.subarray(off, off + Math.max(0, nameBytes - 2)));
    const startSector = dv.getUint32(116, true);
    const size = dv.getUint32(120, true);
    entries.push({ name, type, startSector, size });
  }

  // MiniFAT & Root mini-stream for streams < miniCutoff
  const rootEntry = entries.find((entry) => entry.type === 5);
  const miniStream =
    rootEntry && rootEntry.startSector < 0xfffffff0
      ? readRegularStream(rootEntry.startSector, rootEntry.size)
      : new Uint8Array(0);
  const miniFatBytes =
    firstMiniFatSector < 0xfffffff0 ? readRegularStream(firstMiniFatSector) : new Uint8Array(0);
  const miniFat = new Uint32Array(Math.floor(miniFatBytes.byteLength / 4));
  if (miniFat.length > 0) {
    const dv = new DataView(miniFatBytes.buffer, miniFatBytes.byteOffset, miniFatBytes.byteLength);
    for (let i = 0; i < miniFat.length; i += 1) miniFat[i] = dv.getUint32(i * 4, true);
  }

  const readMiniStream = (start: number, expectedSize: number): Uint8Array => {
    const out = new Uint8Array(expectedSize);
    let current = start;
    let offset = 0;
    let steps = 0;
    while (current < 0xfffffff0 && offset < expectedSize && steps < MAX_CHAIN_STEPS) {
      const startOff = current * miniSectorSize;
      const take = Math.min(
        miniSectorSize,
        expectedSize - offset,
        miniStream.byteLength - startOff,
      );
      if (take <= 0) break;
      out.set(miniStream.subarray(startOff, startOff + take), offset);
      offset += take;
      current = miniFat[current] ?? ENDOFCHAIN;
      steps += 1;
    }
    return out;
  };

  const streams = new Map<string, Uint8Array>();
  for (const entry of entries) {
    if (entry.type !== 2) continue;
    const data =
      entry.size < miniCutoff && miniStream.byteLength > 0
        ? readMiniStream(entry.startSector, entry.size)
        : readRegularStream(entry.startSector, entry.size);
    streams.set(entry.name, data);
  }
  return streams;
}

/** Extracts text from Word 97–2003 CLX Piece Table (`PlcPcd`). */
function extractPieceTableText(wordDoc: Uint8Array, tableStream: Uint8Array): string | null {
  if (wordDoc.byteLength < 0x1aa) return null;
  const view = new DataView(wordDoc.buffer, wordDoc.byteOffset, wordDoc.byteLength);
  const ccpText = view.getInt32(0x004c, true);
  const fcClx = view.getUint32(0x01a2, true);
  const lcbClx = view.getUint32(0x01a6, true);
  if (lcbClx === 0 || fcClx + lcbClx > tableStream.byteLength) return null;

  const tv = new DataView(tableStream.buffer, tableStream.byteOffset, tableStream.byteLength);
  let pos = fcClx;
  const end = fcClx + lcbClx;

  // Skip optional Prc entries (clxt === 0x01)
  while (pos < end && tableStream[pos] === 0x01) {
    if (pos + 3 > end) return null;
    const cbGrpprl = tv.getUint16(pos + 1, true);
    pos += 3 + cbGrpprl;
  }

  if (pos + 5 > end || tableStream[pos] !== 0x02) return null;
  const pcdtLen = tv.getUint32(pos + 1, true);
  const plcStart = pos + 5;
  if (plcStart + pcdtLen > end || pcdtLen < 16) return null;

  const count = Math.floor((pcdtLen - 4) / 12);
  const pcdBase = plcStart + (count + 1) * 4;
  let full = '';

  for (let i = 0; i < count; i += 1) {
    const cpStart = tv.getUint32(plcStart + i * 4, true);
    const cpEnd = tv.getUint32(plcStart + (i + 1) * 4, true);
    const charCount = cpEnd - cpStart;
    if (charCount <= 0) continue;

    const pcdOffset = pcdBase + i * 8;
    const fcRaw = tv.getUint32(pcdOffset + 2, true);
    const compressed = (fcRaw & 0x40000000) !== 0;
    const fc = fcRaw & 0x3fffffff;

    if (compressed) {
      const byteStart = Math.floor(fc / 2);
      const slice = wordDoc.subarray(
        byteStart,
        Math.min(wordDoc.byteLength, byteStart + charCount),
      );
      full += decodeCp1252(slice);
    } else {
      const slice = wordDoc.subarray(fc, Math.min(wordDoc.byteLength, fc + charCount * 2));
      full += decodeUtf16Le(slice);
    }
  }

  return ccpText > 0 && ccpText <= full.length ? full.slice(0, ccpText) : full;
}

/** Parses Word internal control chars (fields, hyperlinks, tables, paragraphs) into Editor blocks. */
function parseWordControlText(raw: string): readonly Block[] {
  // First resolve field codes: \x13 code \x14 display \x15
  interface Segment {
    readonly text: string;
    readonly link?: string;
  }
  const segments: Segment[] = [];
  let i = 0;
  let plain = '';

  const flushPlain = (): void => {
    if (plain !== '') {
      segments.push({ text: plain });
      plain = '';
    }
  };

  while (i < raw.length) {
    const code = raw.charCodeAt(i);
    if (code === 0x13) {
      flushPlain();
      let depth = 1;
      let sep = -1;
      let end = i + 1;
      while (end < raw.length && depth > 0) {
        const c = raw.charCodeAt(end);
        if (c === 0x13) depth += 1;
        else if (c === 0x14 && depth === 1 && sep < 0) sep = end;
        else if (c === 0x15) depth -= 1;
        end += 1;
      }
      const fieldCode = sep >= 0 ? raw.slice(i + 1, sep) : raw.slice(i + 1, end - 1);
      const display = sep >= 0 ? raw.slice(sep + 1, end - 1) : '';
      const href = /HYPERLINK\s+"([^"]+)"/i.exec(fieldCode)?.[1];
      if (display !== '') {
        segments.push(
          href && /^https?:|^mailto:/i.test(href)
            ? { text: display, link: href }
            : { text: display },
        );
      }
      i = end;
      continue;
    }
    plain += raw[i]!;
    i += 1;
  }
  flushPlain();

  // Build paragraphs & tables from segments
  const blocks: Block[] = [];
  let currentRuns: Run[] = [];
  let tableRows: string[][] = [];
  let currentRow: string[] = [];

  const flushTable = (): void => {
    if (tableRows.length === 0) return;
    const cols = Math.max(1, ...tableRows.map((row) => row.length));
    blocks.push(
      tableBlock(
        tableRows.map((row) => Array.from({ length: cols }, (_, idx) => row[idx] ?? '')),
        tableRows.length > 1,
      ),
    );
    tableRows = [];
    currentRow = [];
  };

  const flushPara = (): void => {
    flushTable();
    const runs = joinRuns(currentRuns);
    blocks.push(textBlock('body', runs));
    currentRuns = [];
  };

  for (const seg of segments) {
    const marks = seg.link ? { link: seg.link } : {};
    let buf = '';
    const flushBuf = (): void => {
      if (buf !== '') {
        currentRuns.push({ text: buf, marks });
        buf = '';
      }
    };

    for (let c = 0; c < seg.text.length; c += 1) {
      const ch = seg.text.charCodeAt(c);
      if (ch === 0x07) {
        flushBuf();
        const cellText = currentRuns
          .map((r) => r.text)
          .join('')
          .trim();
        currentRuns = [];
        // Row end marker is an empty cell immediately after the last cell in a row
        if (cellText === '' && currentRow.length > 0) {
          tableRows.push(currentRow);
          currentRow = [];
        } else {
          currentRow.push(cellText);
        }
      } else if (ch === 0x0d) {
        flushBuf();
        flushPara();
      } else if (ch === 0x0c) {
        flushBuf();
        if (currentRuns.length > 0) flushPara();
        blocks.push(ruleBlock());
      } else if (ch === 0x0b) {
        buf += '\n';
      } else if (ch === 0x09 || ch >= 0x20) {
        buf += seg.text[c]!;
      }
    }
    flushBuf();
  }

  if (currentRow.length > 0) tableRows.push(currentRow);
  flushTable();
  if (currentRuns.length > 0 || blocks.length === 0) flushPara();
  return blocks;
}

/** Reads a `.doc` file (OLE2 binary Word, or RTF/HTML/DOCX masquerading as `.doc`). */
export async function readDoc(bytes: Uint8Array): Promise<readonly Block[]> {
  // Sniff ZIP (.docx saved with .doc extension)
  if (
    bytes.byteLength >= 4 &&
    bytes[0] === 0x50 &&
    bytes[1] === 0x4b &&
    bytes[2] === 0x03 &&
    bytes[3] === 0x04
  ) {
    return readDocx(bytes);
  }
  const headText = new TextDecoder('utf-8', { fatal: false }).decode(
    bytes.subarray(0, Math.min(256, bytes.byteLength)),
  );
  if (/^\s*\{\\rtf/i.test(headText)) {
    return readRtf(new TextDecoder('latin1').decode(bytes));
  }
  if (/^\s*(<!doctype\s+html|<html|<body|<\?xml)/i.test(headText)) {
    return readHtmlDocument(new TextDecoder('utf-8', { fatal: false }).decode(bytes));
  }

  if (!isOle2(bytes)) {
    // Plain text fallback if someone saved plain text as `.doc`
    const text = new TextDecoder('utf-8', { fatal: false }).decode(bytes);
    return text
      .replaceAll('\r\n', '\n')
      .split('\n')
      .map((line) => textBlock('body', line));
  }

  const streams = readOle2Streams(bytes);
  const wordDoc = streams.get('WordDocument');
  if (!wordDoc || wordDoc.byteLength < 32) {
    throw new Error('This OLE2 file does not contain a WordDocument stream.');
  }

  const view = new DataView(wordDoc.buffer, wordDoc.byteOffset, wordDoc.byteLength);
  const flags = view.getUint16(0x000a, true);
  // Bit 8 = fEncrypted
  if ((flags & 0x0100) !== 0) {
    throw new Error('Password-protected legacy .doc files are not supported.');
  }
  const tableName = (flags & 0x0200) !== 0 ? '1Table' : '0Table';
  const tableStream = streams.get(tableName);

  const pieceText = tableStream ? extractPieceTableText(wordDoc, tableStream) : null;
  if (pieceText !== null) {
    return parseWordControlText(pieceText);
  }

  // Word 6 / 95 fallback: direct text slice between fcMin and fcMac
  const fcMin = view.getUint32(0x0018, true);
  const fcMac = view.getUint32(0x001c, true);
  if (fcMin > 0 && fcMac > fcMin && fcMac <= wordDoc.byteLength) {
    return parseWordControlText(decodeCp1252(wordDoc.subarray(fcMin, fcMac)));
  }

  throw new Error('Could not extract text from this .doc document.');
}
