/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

/**
 * Pure TypeScript Apple Notes Protobuf (`notestore.proto`) + Gzip decoder.
 * Decodes CloudKit `TextData` (gzip-compressed protobuf wire format) into clean GFM Markdown
 * preserving titles, headings, subheadings, monospaced blocks, checklists (checked/unchecked),
 * bullet/dash/numbered lists, blockquotes, indentation, bold/italic/underline/strike, and links.
 *
 * Wire schema (verified against community `notestore.proto` specifications):
 * - NoteStoreProto { 2: Document document }
 * - Document { 2: int32 version, 3: Note note }
 * - Note { 2: string note_text, 5: repeated AttributeRun attribute_run }
 * - AttributeRun {
 *     1: int32 length,
 *     2: ParagraphStyle paragraph_style,
 *     5: int32 font_weight (1=bold, 2=italic, 3=bold+italic),
 *     6: int32 underlined,
 *     7: int32 strikethrough,
 *     9: string link
 *   }
 * - ParagraphStyle {
 *     1: int32 style_type (0=title, 1=heading, 2=subheading, 4=mono, 100=bullet, 101=dash, 102=number, 103=checklist),
 *     2: int32 alignment,
 *     4: int32 indent_amount,
 *     5: Checklist { 1: bytes uuid, 2: int32 done },
 *     8: int32 block_quote
 *   }
 */

const decoder = new TextDecoder();

export interface AppleParagraphStyle {
  readonly styleType: number;
  readonly alignment: number;
  readonly indentAmount: number;
  readonly checklistDone?: boolean;
  readonly blockQuote: boolean;
}

export interface AppleAttachmentInfo {
  readonly identifier: string;
  readonly typeUti: string;
}

export interface AppleAttributeRun {
  readonly length: number;
  readonly paragraphStyle?: AppleParagraphStyle;
  readonly fontWeight: number;
  readonly underlined: boolean;
  readonly strikethrough: boolean;
  readonly link?: string;
  readonly attachmentInfo?: AppleAttachmentInfo;
}

export interface DecodedAppleNote {
  readonly text: string;
  readonly runs: readonly AppleAttributeRun[];
  readonly markdown: string;
  readonly attachments: readonly AppleAttachmentInfo[];
}

class ProtoReader {
  private pos = 0;

  constructor(private readonly buf: Uint8Array) {}

  get eof(): boolean {
    return this.pos >= this.buf.length;
  }

  readVarint(): number {
    let result = 0;
    let shift = 0;
    while (this.pos < this.buf.length) {
      const byte = this.buf[this.pos++]!;
      result += (byte & 0x7f) * 2 ** shift;
      if ((byte & 0x80) === 0) break;
      shift += 7;
      if (shift > 53) break;
    }
    return result;
  }

  readTag(): { readonly field: number; readonly wire: number } | null {
    if (this.eof) return null;
    const tag = this.readVarint();
    return { field: tag >>> 3, wire: tag & 0x07 };
  }

  readBytes(): Uint8Array {
    const len = this.readVarint();
    const slice = this.buf.subarray(this.pos, Math.min(this.buf.length, this.pos + len));
    this.pos += slice.length;
    return slice;
  }

  readString(): string {
    return decoder.decode(this.readBytes());
  }

  skip(wire: number): void {
    if (wire === 0) {
      this.readVarint();
    } else if (wire === 1) {
      this.pos += 8;
    } else if (wire === 2) {
      const len = this.readVarint();
      this.pos += len;
    } else if (wire === 5) {
      this.pos += 4;
    } else {
      this.pos = this.buf.length;
    }
  }
}

function readChecklist(bytes: Uint8Array): boolean {
  const reader = new ProtoReader(bytes);
  let done = false;
  while (!reader.eof) {
    const tag = reader.readTag();
    if (!tag) break;
    if (tag.field === 2 && tag.wire === 0) done = reader.readVarint() !== 0;
    else reader.skip(tag.wire);
  }
  return done;
}

function readParagraphStyle(bytes: Uint8Array): AppleParagraphStyle {
  const reader = new ProtoReader(bytes);
  let styleType = -1;
  let alignment = 0;
  let indentAmount = 0;
  let checklistDone: boolean | undefined;
  let blockQuote = false;

  while (!reader.eof) {
    const tag = reader.readTag();
    if (!tag) break;
    if (tag.field === 1 && tag.wire === 0) styleType = reader.readVarint();
    else if (tag.field === 2 && tag.wire === 0) alignment = reader.readVarint();
    else if (tag.field === 4 && tag.wire === 0) indentAmount = reader.readVarint();
    else if (tag.field === 5 && tag.wire === 2) checklistDone = readChecklist(reader.readBytes());
    else if (tag.field === 8 && tag.wire === 0) blockQuote = reader.readVarint() !== 0;
    else reader.skip(tag.wire);
  }

  return {
    styleType,
    alignment,
    indentAmount,
    ...(checklistDone !== undefined ? { checklistDone } : {}),
    blockQuote,
  };
}

function readAttachmentInfo(bytes: Uint8Array): AppleAttachmentInfo | undefined {
  const reader = new ProtoReader(bytes);
  let identifier = '';
  let typeUti = '';
  while (!reader.eof) {
    const tag = reader.readTag();
    if (!tag) break;
    if (tag.field === 1 && tag.wire === 2) identifier = reader.readString();
    else if (tag.field === 2 && tag.wire === 2) typeUti = reader.readString();
    else reader.skip(tag.wire);
  }
  return identifier ? { identifier, typeUti } : undefined;
}

function readAttributeRun(bytes: Uint8Array): AppleAttributeRun {
  const reader = new ProtoReader(bytes);
  let length = 0;
  let paragraphStyle: AppleParagraphStyle | undefined;
  let fontWeight = 0;
  let underlined = false;
  let strikethrough = false;
  let link: string | undefined;
  let attachmentInfo: AppleAttachmentInfo | undefined;

  while (!reader.eof) {
    const tag = reader.readTag();
    if (!tag) break;
    if (tag.field === 1 && tag.wire === 0) length = reader.readVarint();
    else if (tag.field === 2 && tag.wire === 2)
      paragraphStyle = readParagraphStyle(reader.readBytes());
    else if (tag.field === 5 && tag.wire === 0) fontWeight = reader.readVarint();
    else if (tag.field === 6 && tag.wire === 0) underlined = reader.readVarint() !== 0;
    else if (tag.field === 7 && tag.wire === 0) strikethrough = reader.readVarint() !== 0;
    else if (tag.field === 9 && tag.wire === 2) link = reader.readString();
    else if (tag.field === 12 && tag.wire === 2)
      attachmentInfo = readAttachmentInfo(reader.readBytes());
    else reader.skip(tag.wire);
  }

  return {
    length,
    ...(paragraphStyle ? { paragraphStyle } : {}),
    fontWeight,
    underlined,
    strikethrough,
    ...(link ? { link } : {}),
    ...(attachmentInfo ? { attachmentInfo } : {}),
  };
}

function readNoteMessage(bytes: Uint8Array): {
  readonly text: string;
  readonly runs: readonly AppleAttributeRun[];
} {
  const reader = new ProtoReader(bytes);
  let text = '';
  const runs: AppleAttributeRun[] = [];
  while (!reader.eof) {
    const tag = reader.readTag();
    if (!tag) break;
    if (tag.field === 2 && tag.wire === 2) text = reader.readString();
    else if (tag.field === 5 && tag.wire === 2) runs.push(readAttributeRun(reader.readBytes()));
    else reader.skip(tag.wire);
  }
  return { text, runs };
}

function readDocumentMessage(bytes: Uint8Array): {
  readonly text: string;
  readonly runs: readonly AppleAttributeRun[];
} {
  const reader = new ProtoReader(bytes);
  while (!reader.eof) {
    const tag = reader.readTag();
    if (!tag) break;
    if (tag.field === 3 && tag.wire === 2) return readNoteMessage(reader.readBytes());
    reader.skip(tag.wire);
  }
  return { text: '', runs: [] };
}

function formatRunInline(text: string, run: AppleAttributeRun): string {
  if (text === '') return '';
  const match = /^(\s*)([\s\S]*?)(\s*)$/.exec(text);
  const lead = match?.[1] ?? '';
  const core = match?.[2] ?? text;
  const tail = match?.[3] ?? '';
  if (core === '') return text;
  let out = core;
  if (run.strikethrough) out = `~~${out}~~`;
  if (run.underlined) out = `<u>${out}</u>`;
  if (run.fontWeight === 1) out = `**${out}**`;
  else if (run.fontWeight === 2) out = `*${out}*`;
  else if (run.fontWeight === 3) out = `***${out}***`;
  if (run.link) out = `[${out}](${run.link})`;
  return `${lead}${out}${tail}`;
}

/** Converts decoded Apple Notes text + AttributeRuns into clean GFM Markdown. */
export function appleRunsToMarkdown(text: string, runs: readonly AppleAttributeRun[]): string {
  if (runs.length === 0) return text;
  // Apple Notes run lengths are UTF-16 code unit counts (matching JS string indices).
  interface LineAcc {
    style?: AppleParagraphStyle;
    parts: string[];
  }
  const lines: LineAcc[] = [{ parts: [] }];
  let offset = 0;

  for (const run of runs) {
    const slice = text.slice(offset, offset + run.length);
    offset += run.length;
    if (slice.includes('\ufffc')) {
      const marker = run.attachmentInfo
        ? `{{icloud-att:${run.attachmentInfo.identifier}}}`
        : '{{icloud-att-slot}}';
      const replaced = slice.replaceAll('\ufffc', `\n${marker}\n`).split('\n');
      for (let i = 0; i < replaced.length; i += 1) {
        const chunk = replaced[i] ?? '';
        const isMarker = chunk === marker;
        const current = lines.at(-1)!;
        if (isMarker) {
          // Place attachments on their own clean line so checklist/bullet items never wrap them as `[ ] [OBJ]`.
          if (current.parts.length > 0) lines.push({ parts: [chunk] });
          else {
            delete current.style;
            current.parts.push(chunk);
          }
        } else if (chunk !== '') {
          if (run.paragraphStyle && !current.style) current.style = run.paragraphStyle;
          current.parts.push(formatRunInline(chunk, run));
        }
        if (i < replaced.length - 1) lines.push({ parts: [] });
      }
      continue;
    }
    const chunks = slice.split('\n');
    for (let i = 0; i < chunks.length; i += 1) {
      const chunk = chunks[i] ?? '';
      const isTrailingBoundary = i === chunks.length - 1 && i > 0 && chunk === '';
      if (!isTrailingBoundary) {
        const current = lines.at(-1)!;
        if (run.paragraphStyle && !current.style) current.style = run.paragraphStyle;
        if (chunk !== '') {
          const isMono = current.style?.styleType === 4;
          current.parts.push(isMono ? chunk : formatRunInline(chunk, run));
        }
      }
      if (i < chunks.length - 1) lines.push({ parts: [] });
    }
  }
  if (offset < text.length) {
    const rest = text.slice(offset).split('\n');
    for (let i = 0; i < rest.length; i += 1) {
      lines.at(-1)!.parts.push(rest[i] ?? '');
      if (i < rest.length - 1) lines.push({ parts: [] });
    }
  }

  const out: string[] = [];
  let inMono = false;
  let numCounter = 0;

  for (const line of lines) {
    const style = line.style;
    const content = line.parts.join('');
    const isMono = style?.styleType === 4;
    if (isMono !== inMono) {
      out.push('```');
      inMono = isMono;
    }
    if (isMono) {
      out.push(content);
      continue;
    }
    if (style?.styleType !== 102) numCounter = 0;
    const quote = style?.blockQuote ? '> ' : '';
    const indent = '  '.repeat(Math.max(0, Math.min(6, style?.indentAmount ?? 0)));

    let prefix = '';
    if (style?.styleType === 0) prefix = '# ';
    else if (style?.styleType === 1) prefix = '## ';
    else if (style?.styleType === 2) prefix = '### ';
    else if (style?.styleType === 100) prefix = '* ';
    else if (style?.styleType === 101) prefix = '- ';
    else if (style?.styleType === 102) {
      numCounter += 1;
      prefix = `${numCounter}. `;
    } else if (style?.styleType === 103) {
      prefix = `- [${style.checklistDone ? 'x' : ' '}] `;
    }
    out.push(`${quote}${indent}${prefix}${content}`);
  }
  if (inMono) out.push('```');
  return out.join('\n').trimEnd();
}

/** Decompresses gzip bytes using the standard Web Streams `DecompressionStream` (DOM & Node 24+). */
export async function gunzipBytes(bytes: Uint8Array): Promise<Uint8Array> {
  const isGzip = bytes.length >= 2 && bytes[0] === 0x1f && bytes[1] === 0x8b;
  // The other wrapping of the same method: its two bytes are a multiple of 31.
  const isZlib = bytes[0] === 0x78 && (0x7800 + (bytes[1] ?? 0)) % 31 === 0;
  if (!isGzip && !isZlib) return bytes;
  if (typeof DecompressionStream === 'undefined') {
    throw new Error('Gzip decompression requires DecompressionStream');
  }
  const stream = new Blob([bytes as Uint8Array<ArrayBuffer>])
    .stream()
    .pipeThrough(new DecompressionStream(isGzip ? 'gzip' : 'deflate'));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

/** Decodes raw or gzip-compressed Apple Notes `NoteStoreProto` bytes into text, runs & Markdown. */
export async function decodeAppleNoteProtobuf(rawBytes: Uint8Array): Promise<DecodedAppleNote> {
  const data = await gunzipBytes(rawBytes);
  const reader = new ProtoReader(data);
  const collect = (runs: readonly AppleAttributeRun[]): readonly AppleAttachmentInfo[] =>
    runs.flatMap((r) => (r.attachmentInfo ? [r.attachmentInfo] : []));
  while (!reader.eof) {
    const tag = reader.readTag();
    if (!tag) break;
    if (tag.field === 2 && tag.wire === 2) {
      const { text, runs } = readDocumentMessage(reader.readBytes());
      return { text, runs, markdown: appleRunsToMarkdown(text, runs), attachments: collect(runs) };
    }
    reader.skip(tag.wire);
  }
  // Fallback: tolerate direct `Note` message payloads.
  const direct = readNoteMessage(data);
  return {
    text: direct.text,
    runs: direct.runs,
    markdown: appleRunsToMarkdown(direct.text, direct.runs),
    attachments: collect(direct.runs),
  };
}

const encoder = new TextEncoder();

class ProtoWriter {
  private readonly out: number[] = [];

  writeVarint(value: number): void {
    let v = Math.max(0, Math.floor(value));
    while (v >= 0x80) {
      this.out.push((v & 0x7f) | 0x80);
      v = Math.floor(v / 128);
    }
    this.out.push(v & 0x7f);
  }

  writeTag(field: number, wire: number): void {
    this.writeVarint((field << 3) | wire);
  }

  writeBytes(field: number, bytes: Uint8Array): void {
    this.writeTag(field, 2);
    this.writeVarint(bytes.length);
    for (const byte of bytes) this.out.push(byte);
  }

  writeString(field: number, value: string): void {
    this.writeBytes(field, encoder.encode(value));
  }

  writeInt(field: number, value: number): void {
    this.writeTag(field, 0);
    this.writeVarint(value);
  }

  finish(): Uint8Array {
    return new Uint8Array(this.out);
  }
}

function encodeParagraphStyle(style: AppleParagraphStyle): Uint8Array {
  const w = new ProtoWriter();
  if (style.styleType >= 0) w.writeInt(1, style.styleType);
  if (style.alignment) w.writeInt(2, style.alignment);
  if (style.indentAmount > 0) w.writeInt(4, style.indentAmount);
  if (style.styleType === 103) {
    const c = new ProtoWriter();
    c.writeBytes(1, new Uint8Array(16));
    c.writeInt(2, style.checklistDone ? 1 : 0);
    w.writeBytes(5, c.finish());
  }
  if (style.blockQuote) w.writeInt(8, 1);
  return w.finish();
}

function encodeRun(run: AppleAttributeRun): Uint8Array {
  const w = new ProtoWriter();
  w.writeInt(1, run.length);
  if (run.paragraphStyle) w.writeBytes(2, encodeParagraphStyle(run.paragraphStyle));
  if (run.fontWeight > 0) w.writeInt(5, run.fontWeight);
  if (run.underlined) w.writeInt(6, 1);
  if (run.strikethrough) w.writeInt(7, 1);
  if (run.link) w.writeString(9, run.link);
  if (run.attachmentInfo) {
    const a = new ProtoWriter();
    a.writeString(1, run.attachmentInfo.identifier);
    if (run.attachmentInfo.typeUti) a.writeString(2, run.attachmentInfo.typeUti);
    w.writeBytes(12, a.finish());
  }
  return w.finish();
}

export async function gzipBytes(bytes: Uint8Array): Promise<Uint8Array> {
  if (typeof CompressionStream === 'undefined') return bytes;
  const stream = new Blob([bytes as Uint8Array<ArrayBuffer>])
    .stream()
    .pipeThrough(new CompressionStream('gzip'));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

/** Encodes plain text + Apple AttributeRuns into gzip-compressed `NoteStoreProto` bytes for CloudKit. */
export async function encodeAppleNoteProtobuf(
  text: string,
  runs: readonly AppleAttributeRun[],
): Promise<Uint8Array> {
  const note = new ProtoWriter();
  note.writeString(2, text);
  for (const run of runs) note.writeBytes(5, encodeRun(run));
  const doc = new ProtoWriter();
  doc.writeInt(2, 0);
  doc.writeBytes(3, note.finish());
  const root = new ProtoWriter();
  root.writeBytes(2, doc.finish());
  return gzipBytes(root.finish());
}
