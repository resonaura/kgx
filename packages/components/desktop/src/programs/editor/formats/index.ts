/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { detectDocument, detectLineEnding, extensionOf } from '../model/detect.js';
import { detectIndentation } from '../model/indent.js';
import {
  blocksToSource,
  sourceToBlocks,
  type Block,
  type DocumentFormat,
  type DocumentMode,
  type ExportFormat,
  type IndentConfig,
  type LineEnding,
} from '../model/types.js';
import { isOle2, readDoc } from './doc.js';
import { readDocx, writeDocx } from './docx.js';
import { readHtmlDocument, writeHtmlDocument } from './html.js';
import { readMarkdownBlocks, writeMarkdownBlocks, writePlainBlocks } from './markdown.js';
import { readOdt, writeOdt } from './odt.js';
import { readRtf, writeRtf } from './rtf.js';
import { readZip } from './zip.js';

export interface DecodedDocument {
  readonly blocks: readonly Block[];
  readonly mode: DocumentMode;
  readonly format: DocumentFormat;
  readonly language: string;
  readonly indent: IndentConfig;
  readonly eol: LineEnding;
  readonly readOnlyReason?: string;
}

export interface ExportedDocument {
  readonly bytes: Uint8Array;
  readonly mime: string;
  readonly extension: string;
}

/** Decodes text bytes honoring UTF-8 BOM and UTF-16LE/BE BOMs cleanly. */
export function decodeTextBytes(bytes: Uint8Array): string {
  if (bytes.byteLength >= 3 && bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf) {
    return new TextDecoder('utf-8').decode(bytes.subarray(3));
  }
  if (bytes.byteLength >= 2 && bytes[0] === 0xff && bytes[1] === 0xfe) {
    return new TextDecoder('utf-16le').decode(bytes.subarray(2));
  }
  if (bytes.byteLength >= 2 && bytes[0] === 0xfe && bytes[1] === 0xff) {
    return new TextDecoder('utf-16be').decode(bytes.subarray(2));
  }
  return new TextDecoder('utf-8', { fatal: false }).decode(bytes);
}

const isZipBytes = (bytes: Uint8Array): boolean =>
  bytes.byteLength >= 4 &&
  bytes[0] === 0x50 &&
  bytes[1] === 0x4b &&
  bytes[2] === 0x03 &&
  bytes[3] === 0x04;

/**
 * Opens any supported document from raw bytes:
 * - Rich binary/structured formats: `.docx`, `.doc`, `.odt`, `.rtf`, `.html`
 * - Code, Markdown & plain text with automatic language, indentation & EOL detection
 */
export async function openDocumentBytes(
  name: string,
  bytes: Uint8Array,
  defaultIndent: IndentConfig = { useTabs: false, width: 2 },
): Promise<DecodedDocument> {
  const ext = extensionOf(name);

  // 1. Sniff ZIP-based rich documents (.docx, .odt)
  if (ext === 'docx' || ext === 'odt' || isZipBytes(bytes)) {
    const entries = await readZip(bytes);
    if (entries.has('word/document.xml')) {
      return {
        blocks: await readDocx(bytes),
        mode: 'rich',
        format: 'docx',
        language: 'plaintext',
        indent: defaultIndent,
        eol: 'lf',
      };
    }
    if (entries.has('content.xml')) {
      return {
        blocks: await readOdt(bytes),
        mode: 'rich',
        format: 'odt',
        language: 'plaintext',
        indent: defaultIndent,
        eol: 'lf',
      };
    }
  }

  // 2. Legacy MS Word .doc (OLE2 CFBF or disguised RTF/HTML/DOCX)
  if (ext === 'doc' || isOle2(bytes)) {
    return {
      blocks: await readDoc(bytes),
      mode: 'rich',
      format: 'doc',
      language: 'plaintext',
      indent: defaultIndent,
      eol: 'lf',
    };
  }

  // 3. RTF
  const preview = new TextDecoder('latin1').decode(
    bytes.subarray(0, Math.min(64, bytes.byteLength)),
  );
  if (ext === 'rtf' || /^\s*\{\\rtf/i.test(preview)) {
    return {
      blocks: readRtf(new TextDecoder('latin1').decode(bytes)),
      mode: 'rich',
      format: 'rtf',
      language: 'plaintext',
      indent: defaultIndent,
      eol: 'lf',
    };
  }

  // 4. Text-based files: HTML, Markdown, Code, Plain Text
  const text = decodeTextBytes(bytes);
  const eol = detectLineEnding(text);
  const indent = detectIndentation(text, defaultIndent);

  if (ext === 'html' || ext === 'htm' || ext === 'xhtml') {
    return {
      blocks: readHtmlDocument(text),
      mode: 'rich',
      format: 'html',
      language: 'xml',
      indent,
      eol,
    };
  }

  const detected = detectDocument(name, text);
  return {
    blocks: sourceToBlocks(text),
    mode: detected.mode,
    format: detected.format,
    language: detected.language,
    indent,
    eol,
  };
}

/** Exports any document (rich, code, or plain) to the requested output format. */
export async function exportDocumentBytes(
  title: string,
  blocks: readonly Block[],
  mode: DocumentMode,
  format: ExportFormat,
  eol: LineEnding = 'lf',
): Promise<ExportedDocument> {
  const encoder = new TextEncoder();
  const richBlocks =
    mode === 'rich'
      ? blocks
      : format === 'md' || format === 'txt'
        ? blocks
        : readMarkdownBlocks(blocksToSource(blocks, 'lf'));

  switch (format) {
    case 'rtf':
      return {
        bytes: encoder.encode(writeRtf(richBlocks, title)),
        mime: 'application/rtf',
        extension: 'rtf',
      };
    case 'docx':
      return {
        bytes: await writeDocx(richBlocks, title),
        mime: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
        extension: 'docx',
      };
    case 'odt':
      return {
        bytes: await writeOdt(richBlocks, title),
        mime: 'application/vnd.oasis.opendocument.text',
        extension: 'odt',
      };
    case 'html':
      return {
        bytes: encoder.encode(writeHtmlDocument(title, richBlocks)),
        mime: 'text/html',
        extension: 'html',
      };
    case 'md': {
      const text = mode === 'rich' ? writeMarkdownBlocks(blocks) : blocksToSource(blocks, eol);
      return {
        bytes: encoder.encode(text),
        mime: 'text/markdown',
        extension: 'md',
      };
    }
    case 'txt': {
      const text =
        mode === 'rich'
          ? writePlainBlocks(blocks).replaceAll('\n', eol === 'crlf' ? '\r\n' : '\n')
          : blocksToSource(blocks, eol);
      return {
        bytes: encoder.encode(text),
        mime: 'text/plain',
        extension: 'txt',
      };
    }
  }
}

export {
  readDoc,
  readDocx,
  writeDocx,
  readHtmlDocument,
  writeHtmlDocument,
  readMarkdownBlocks,
  writeMarkdownBlocks,
  writePlainBlocks,
  readOdt,
  writeOdt,
  readRtf,
  writeRtf,
};
