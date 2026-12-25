/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { describe, expect, it } from 'vitest';
import {
  exportDocumentBytes,
  openDocumentBytes,
  readDoc,
  readDocx,
  readHtmlDocument,
  readOdt,
  readRtf,
  writeDocx,
  writeHtmlDocument,
  writeOdt,
  writeRtf,
} from '../../src/programs/editor/formats/index.js';
import { readZip, safeZipPath } from '../../src/programs/editor/formats/zip.js';
import { blockText } from '../../src/programs/editor/model/runs.js';
import {
  ruleBlock,
  tableBlock,
  textBlock,
  type Block,
} from '../../src/programs/editor/model/types.js';

/** Builds a genuine minimal OLE2 CFBF Word 97-2003 `.doc` binary with FIB + CLX Piece Table. */
function buildSyntheticOle2Doc(
  pieces: readonly { readonly text: string; readonly unicode: boolean }[],
): Uint8Array {
  const sectorSize = 512;
  // Build WordDocument stream: 512-byte FIB followed by piece payloads
  const piecePayloads: { offset: number; bytes: Uint8Array; unicode: boolean; chars: number }[] =
    [];
  let cursor = 512;
  let totalChars = 0;
  for (const p of pieces) {
    const bytes = p.unicode
      ? (() => {
          const out = new Uint8Array(p.text.length * 2);
          for (let i = 0; i < p.text.length; i += 1) {
            const code = p.text.charCodeAt(i);
            out[i * 2] = code & 0xff;
            out[i * 2 + 1] = code >>> 8;
          }
          return out;
        })()
      : Uint8Array.from(p.text, (ch) => ch.charCodeAt(0) & 0xff);
    piecePayloads.push({ offset: cursor, bytes, unicode: p.unicode, chars: p.text.length });
    cursor += bytes.byteLength;
    totalChars += p.text.length;
  }

  // Ensure >= 4096 bytes so streams live in regular FAT sectors
  const wordDocLen = Math.max(4096, Math.ceil(cursor / sectorSize) * sectorSize);
  const wordDoc = new Uint8Array(wordDocLen);
  const wv = new DataView(wordDoc.buffer);
  wv.setUint16(0x0000, 0xa5ec, true); // Word 97-2003 magic
  wv.setUint16(0x000a, 0x0200, true); // fWhichTblStm = 1 -> 1Table
  wv.setInt32(0x004c, totalChars, true); // ccpText

  for (const p of piecePayloads) wordDoc.set(p.bytes, p.offset);

  // Build 1Table stream with CLX Piece Table (clxt=0x02, lcb, CPs, PCDs)
  const n = piecePayloads.length;
  const pcdtLen = (n + 1) * 4 + n * 8;
  const clxLen = 1 + 4 + pcdtLen;
  wv.setUint32(0x01a2, 0, true); // fcClx = 0
  wv.setUint32(0x01a6, clxLen, true); // lcbClx

  const tableStream = new Uint8Array(4096);
  const tv = new DataView(tableStream.buffer);
  tableStream[0] = 0x02;
  tv.setUint32(1, pcdtLen, true);
  let cp = 0;
  for (let i = 0; i < n; i += 1) {
    tv.setUint32(5 + i * 4, cp, true);
    cp += piecePayloads[i]!.chars;
  }
  tv.setUint32(5 + n * 4, cp, true);
  const pcdBase = 5 + (n + 1) * 4;
  for (let i = 0; i < n; i += 1) {
    const p = piecePayloads[i]!;
    const fc = p.unicode ? p.offset : (p.offset * 2) | 0x40000000;
    tv.setUint32(pcdBase + i * 8 + 2, fc >>> 0, true);
  }

  const wordSectors = wordDoc.byteLength / sectorSize;
  const tableSectors = tableStream.byteLength / sectorSize;
  // Layout: [Header] [Sector 0: FAT] [Sector 1: Directory] [2..: WordDocument] [..: 1Table]
  const wordStart = 2;
  const tableStart = wordStart + wordSectors;
  const totalSectors = tableStart + tableSectors;
  const file = new Uint8Array((totalSectors + 1) * sectorSize);
  const hv = new DataView(file.buffer);

  // Header
  file.set([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1], 0);
  hv.setUint16(24, 0x003e, true);
  hv.setUint16(26, 0x0003, true);
  hv.setUint16(28, 0xfffe, true);
  hv.setUint16(30, 9, true); // sector size 512
  hv.setUint16(32, 6, true); // mini sector size 64
  hv.setUint32(44, 1, true); // num FAT sectors
  hv.setUint32(48, 1, true); // first dir sector = 1
  hv.setUint32(56, 4096, true); // mini stream cutoff
  hv.setUint32(60, 0xfffffffe, true); // no MiniFAT
  hv.setUint32(68, 0xfffffffe, true); // no extra DIFAT
  hv.setUint32(72, 0, true);
  // DIFAT[0] = sector 0 (FAT), rest FREESECT
  hv.setUint32(76, 0, true);
  for (let i = 1; i < 109; i += 1) hv.setUint32(76 + i * 4, 0xffffffff, true);

  // Sector 0: FAT
  const fatView = new DataView(file.buffer, sectorSize, sectorSize);
  for (let i = 0; i < sectorSize / 4; i += 1) fatView.setUint32(i * 4, 0xffffffff, true);
  fatView.setUint32(0, 0xfffffffd, true); // FATSECT
  fatView.setUint32(4, 0xfffffffe, true); // Dir ENDOFCHAIN
  for (let i = 0; i < wordSectors; i += 1) {
    fatView.setUint32(
      (wordStart + i) * 4,
      i + 1 < wordSectors ? wordStart + i + 1 : 0xfffffffe,
      true,
    );
  }
  for (let i = 0; i < tableSectors; i += 1) {
    fatView.setUint32(
      (tableStart + i) * 4,
      i + 1 < tableSectors ? tableStart + i + 1 : 0xfffffffe,
      true,
    );
  }

  // Sector 1: Directory (Root Entry, WordDocument, 1Table)
  const writeDirEntry = (idx: number, name: string, type: number, start: number, size: number) => {
    const base = 2 * sectorSize + idx * 128;
    const dv = new DataView(file.buffer, base, 128);
    for (let i = 0; i < name.length; i += 1) dv.setUint16(i * 2, name.charCodeAt(i), true);
    dv.setUint16(64, (name.length + 1) * 2, true);
    dv.setUint8(66, type);
    dv.setUint32(116, start, true);
    dv.setUint32(120, size, true);
  };
  writeDirEntry(0, 'Root Entry', 5, 0xfffffffe, 0);
  writeDirEntry(1, 'WordDocument', 2, wordStart, wordDoc.byteLength);
  writeDirEntry(2, '1Table', 2, tableStart, tableStream.byteLength);

  // Stream payloads
  file.set(wordDoc, (wordStart + 1) * sectorSize);
  file.set(tableStream, (tableStart + 1) * sectorSize);
  return file;
}

const SAMPLE_BLOCKS: readonly Block[] = [
  textBlock('title', 'Quarterly Report — Отчёт'),
  textBlock('body', [
    { text: 'Normal ', marks: {} },
    { text: 'bold', marks: { bold: true } },
    { text: ' ', marks: {} },
    { text: 'italic', marks: { italic: true } },
    { text: ' ', marks: {} },
    { text: 'highlighted', marks: { highlight: 'gold' } },
    { text: ' ', marks: {} },
    { text: 'YuzuOS', marks: { link: 'https://kazumigx.dev' } },
  ]),
  textBlock('bullet', 'First bullet item'),
  textBlock('number', 'Ordered item'),
  ruleBlock(),
  tableBlock([
    ['Name', 'Value'],
    ['Alpha', '42'],
  ]),
];

describe('rich document codecs', () => {
  it('round-trips RTF with formatting, Cyrillic Unicode, links, and tables', () => {
    const rtf = writeRtf(SAMPLE_BLOCKS, 'Report');
    expect(rtf).toContain('{\\rtf1');
    const parsed = readRtf(rtf);
    const texts = parsed.filter((b) => b.type === 'text').map(blockText);
    expect(texts[0]).toBe('Quarterly Report — Отчёт');
    expect(texts[1]).toContain('bold italic highlighted YuzuOS');
    const body = parsed[1];
    expect(body?.type).toBe('text');
    if (body?.type === 'text') {
      expect(body.runs.some((r) => r.text === 'bold' && r.marks.bold)).toBe(true);
      expect(body.runs.some((r) => r.text === 'italic' && r.marks.italic)).toBe(true);
      expect(body.runs.some((r) => r.text === 'highlighted' && r.marks.highlight === 'gold')).toBe(
        true,
      );
      expect(
        body.runs.some((r) => r.text === 'YuzuOS' && r.marks.link === 'https://kazumigx.dev'),
      ).toBe(true);
    }
    const table = parsed.find((b) => b.type === 'table');
    expect(table?.type === 'table' ? table.rows : []).toEqual([
      ['Name', 'Value'],
      ['Alpha', '42'],
    ]);
  });

  it('decodes Windows-1251 Cyrillic RTF hex escapes and skips non-body destinations', () => {
    // CP1251 bytes for "Привет": CF F0 E8 E2 E5 F2
    const rtf =
      "{\\rtf1\\ansi\\ansicpg1251{\\fonttbl{\\f0 Arial;}}{\\stylesheet{\\s0 Normal;}}Hello \\'cf\\'f0\\'e8\\'e2\\'e5\\'f2!\\par}";
    const blocks = readRtf(rtf);
    expect(blocks.map(blockText).join('').trim()).toBe('Hello Привет!');
  });

  it('round-trips genuine OOXML .docx binary archives with headings, marks, links, and tables', async () => {
    const bytes = await writeDocx(SAMPLE_BLOCKS, 'Report');
    expect(bytes[0]).toBe(0x50); // 'P'
    expect(bytes[1]).toBe(0x4b); // 'K'
    const parsed = await readDocx(bytes);
    expect(parsed[0]?.type === 'text' ? parsed[0].kind : '').toBe('title');
    expect(blockText(parsed[0]!)).toBe('Quarterly Report — Отчёт');
    const body = parsed[1];
    expect(body?.type).toBe('text');
    if (body?.type === 'text') {
      expect(body.runs.some((r) => r.text === 'bold' && r.marks.bold)).toBe(true);
      expect(
        body.runs.some((r) => r.text === 'YuzuOS' && r.marks.link === 'https://kazumigx.dev'),
      ).toBe(true);
    }
    expect(parsed.some((b) => b.type === 'rule')).toBe(true);
    const tbl = parsed.find((b) => b.type === 'table');
    expect(tbl?.type === 'table' ? tbl.rows : []).toEqual([
      ['Name', 'Value'],
      ['Alpha', '42'],
    ]);

    // Auto-sniffs DOCX by magic bytes even without .docx extension
    const opened = await openDocumentBytes('unknown.bin', bytes);
    expect(opened.format).toBe('docx');
    expect(opened.mode).toBe('rich');
  });

  it('reads genuine legacy OLE2 binary .doc (CP1252 + UTF-16LE Cyrillic + hyperlink + table)', async () => {
    const ole2 = buildSyntheticOle2Doc([
      { text: 'Hello from Word 97\r', unicode: false },
      {
        text: 'Привет из UTF-16LE \x13 HYPERLINK "https://yuzu.os" \x14YuzuOS\x15\r',
        unicode: true,
      },
      { text: 'Col A\x07Col B\x07\x07One\x07Two\x07\x07', unicode: false },
    ]);
    const blocks = await readDoc(ole2);
    expect(blockText(blocks[0]!)).toBe('Hello from Word 97');
    expect(blockText(blocks[1]!)).toBe('Привет из UTF-16LE YuzuOS');
    if (blocks[1]?.type === 'text') {
      expect(
        blocks[1].runs.some((r) => r.text === 'YuzuOS' && r.marks.link === 'https://yuzu.os'),
      ).toBe(true);
    }
    const table = blocks.find((b) => b.type === 'table');
    expect(table?.type === 'table' ? table.rows : []).toEqual([
      ['Col A', 'Col B'],
      ['One', 'Two'],
    ]);
  });

  it('handles RTF and DOCX files disguised with a .doc extension', async () => {
    const rtfBytes = new TextEncoder().encode(writeRtf([textBlock('body', 'Disguised RTF')]));
    const fromRtf = await readDoc(rtfBytes);
    expect(blockText(fromRtf[0]!)).toBe('Disguised RTF');

    const docxBytes = await writeDocx([textBlock('body', 'Disguised DOCX')]);
    const fromDocx = await readDoc(docxBytes);
    expect(blockText(fromDocx[0]!)).toBe('Disguised DOCX');
  });

  it('round-trips genuine OpenDocument .odt archives with uncompressed mimetype first', async () => {
    const bytes = await writeOdt(SAMPLE_BLOCKS, 'Report');
    const entries = await readZip(bytes);
    expect(new TextDecoder().decode(entries.get('mimetype'))).toBe(
      'application/vnd.oasis.opendocument.text',
    );
    const parsed = await readOdt(bytes);
    expect(parsed[0]?.type === 'text' ? parsed[0].kind : '').toBe('title');
    expect(blockText(parsed[0]!)).toBe('Quarterly Report — Отчёт');
    const tbl = parsed.find((b) => b.type === 'table');
    expect(tbl?.type === 'table' ? tbl.rows : []).toEqual([
      ['Name', 'Value'],
      ['Alpha', '42'],
    ]);
  });

  it('parses and exports HTML while stripping scripts and dangerous links', async () => {
    const dirty =
      '<html><head><title>X</title><script>alert(1)</script></head><body><h1>Hello</h1><p><strong>Safe</strong> <a href="javascript:alert(1)">bad</a> <a href="https://ok.dev">good</a></p></body></html>';
    const blocks = readHtmlDocument(dirty);
    expect(blockText(blocks[0]!)).toBe('Hello');
    expect(blocks.map(blockText).join(' ')).not.toContain('alert(1)');
    if (blocks[1]?.type === 'text') {
      expect(blocks[1].runs.some((r) => r.marks.link === 'https://ok.dev')).toBe(true);
      expect(blocks[1].runs.some((r) => r.marks.link?.startsWith('javascript:'))).toBe(false);
    }
    const exported = await exportDocumentBytes('Doc', blocks, 'rich', 'html');
    expect(new TextDecoder().decode(exported.bytes)).toContain(
      '<h1 style="text-align:left">Hello</h1>',
    );
    expect(writeHtmlDocument('Doc', blocks)).toContain('<!doctype html>');
  });

  it('blocks unsafe zip-slip archive paths', () => {
    expect(() => safeZipPath('../etc/passwd')).toThrow();
    expect(() => safeZipPath('/absolute/path')).toThrow();
    expect(() => safeZipPath('bad\0name')).toThrow();
    expect(safeZipPath('word/document.xml')).toBe('word/document.xml');
  });
});
