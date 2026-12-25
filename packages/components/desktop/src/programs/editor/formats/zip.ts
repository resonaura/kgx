/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

/**
 * Minimal, standards-compliant PKZIP reader & writer for OOXML (`.docx`) and ODF (`.odt`).
 * Uses native Web Streams `CompressionStream` / `DecompressionStream` (`deflate-raw`) with
 * safe Stored (method 0) support, CRC-32 validation, and zip-slip / zip-bomb protection.
 */

export interface ZipWriteEntry {
  readonly name: string;
  readonly data: Uint8Array;
  /** Store uncompressed (required for ODF's first `mimetype` entry). */
  readonly store?: boolean;
}

const MAX_ENTRIES = 2000;
const MAX_ENTRY_BYTES = 20 * 1024 * 1024;
const MAX_TOTAL_BYTES = 50 * 1024 * 1024;

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let i = 0; i < 256; i += 1) {
    let c = i;
    for (let bit = 0; bit < 8; bit += 1) {
      c = (c & 1) !== 0 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[i] = c >>> 0;
  }
  return table;
})();

export function crc32(bytes: Uint8Array): number {
  let crc = 0xffffffff;
  for (let i = 0; i < bytes.length; i += 1) {
    crc = (CRC_TABLE[(crc ^ bytes[i]!) & 0xff]! ^ (crc >>> 8)) >>> 0;
  }
  return (crc ^ 0xffffffff) >>> 0;
}

/** Rejects path traversal, NUL bytes, and absolute paths from untrusted archives. */
export function safeZipPath(name: string): string {
  const clean = name.replaceAll('\\', '/');
  if (
    clean === '' ||
    clean.startsWith('/') ||
    clean.includes('\0') ||
    clean.split('/').some((part) => part === '..')
  ) {
    throw new Error(`Unsafe archive path: ${name}`);
  }
  return clean;
}

interface RawByteStream {
  readonly readable: ReadableStream<Uint8Array>;
  readonly writable: WritableStream<BufferSource>;
}

async function runStream(
  stream: RawByteStream,
  input: Uint8Array,
  maxBytes?: number,
): Promise<Uint8Array> {
  const writer = stream.writable.getWriter();
  const payload = new Uint8Array(input.byteLength);
  payload.set(input);
  const writing = writer.write(payload).then(() => writer.close());
  const reader = stream.readable.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  try {
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      if (!value) continue;
      total += value.byteLength;
      if (maxBytes !== undefined && total > maxBytes) {
        await reader.cancel();
        throw new Error('Archive entry exceeds safe size limit.');
      }
      chunks.push(value);
    }
  } finally {
    await writing.catch(() => undefined);
  }
  const out = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    out.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return out;
}

async function inflateRaw(data: Uint8Array, limit: number): Promise<Uint8Array> {
  if (typeof DecompressionStream === 'undefined') {
    throw new Error('This runtime does not support deflate decompression.');
  }
  return runStream(new DecompressionStream('deflate-raw'), data, limit);
}

async function deflateRaw(data: Uint8Array): Promise<Uint8Array | null> {
  if (typeof CompressionStream === 'undefined') return null;
  try {
    return await runStream(new CompressionStream('deflate-raw'), data);
  } catch {
    return null;
  }
}

/** Reads a ZIP archive into a map of normalized entry paths to decompressed bytes. */
export async function readZip(bytes: Uint8Array): Promise<Map<string, Uint8Array>> {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  // Locate End of Central Directory (EOCD) signature 0x06054b50
  const minOffset = Math.max(0, bytes.byteLength - 65_557);
  let eocd = -1;
  for (let i = bytes.byteLength - 22; i >= minOffset; i -= 1) {
    if (view.getUint32(i, true) === 0x06054b50) {
      eocd = i;
      break;
    }
  }
  if (eocd < 0) throw new Error('Not a valid ZIP archive.');

  const entryCount = view.getUint16(eocd + 10, true);
  if (entryCount > MAX_ENTRIES) throw new Error('Archive has too many entries.');
  const cdOffset = view.getUint32(eocd + 16, true);
  const decoder = new TextDecoder('utf-8');
  const files = new Map<string, Uint8Array>();

  let pos = cdOffset;
  let totalBytes = 0;
  for (let i = 0; i < entryCount; i += 1) {
    if (pos + 46 > bytes.byteLength || view.getUint32(pos, true) !== 0x02014b50) {
      throw new Error('Corrupt ZIP central directory.');
    }
    const method = view.getUint16(pos + 10, true);
    const expectedCrc = view.getUint32(pos + 16, true);
    const compressedSize = view.getUint32(pos + 20, true);
    const uncompressedSize = view.getUint32(pos + 24, true);
    const nameLen = view.getUint16(pos + 28, true);
    const extraLen = view.getUint16(pos + 30, true);
    const commentLen = view.getUint16(pos + 32, true);
    const localOffset = view.getUint32(pos + 42, true);
    const rawName = decoder.decode(bytes.subarray(pos + 46, pos + 46 + nameLen));
    pos += 46 + nameLen + extraLen + commentLen;

    const name = safeZipPath(rawName);
    if (name.endsWith('/')) continue;
    if (uncompressedSize > MAX_ENTRY_BYTES) {
      throw new Error(`Archive entry too large: ${name}`);
    }
    if (localOffset + 30 > bytes.byteLength || view.getUint32(localOffset, true) !== 0x04034b50) {
      throw new Error(`Corrupt local header for ${name}`);
    }
    const localNameLen = view.getUint16(localOffset + 26, true);
    const localExtraLen = view.getUint16(localOffset + 28, true);
    const dataStart = localOffset + 30 + localNameLen + localExtraLen;
    const dataEnd = dataStart + compressedSize;
    if (dataEnd > bytes.byteLength) throw new Error(`Truncated archive entry: ${name}`);

    const payload = bytes.subarray(dataStart, dataEnd);
    let content: Uint8Array;
    if (method === 0) {
      content = payload.slice();
    } else if (method === 8) {
      content = await inflateRaw(payload, MAX_ENTRY_BYTES);
    } else {
      throw new Error(`Unsupported ZIP compression method (${method}) for ${name}`);
    }
    totalBytes += content.byteLength;
    if (totalBytes > MAX_TOTAL_BYTES) throw new Error('Archive exceeds safe total size.');
    if (expectedCrc !== 0 && crc32(content) !== expectedCrc) {
      throw new Error(`Checksum mismatch for ${name}`);
    }
    files.set(name, content);
  }
  return files;
}

/** Creates a valid PKZIP archive suitable for `.docx` and `.odt` documents. */
export async function writeZip(entries: readonly ZipWriteEntry[]): Promise<Uint8Array> {
  const encoder = new TextEncoder();
  const locals: Uint8Array[] = [];
  const centrals: Uint8Array[] = [];
  let offset = 0;

  for (const entry of entries) {
    const safeName = safeZipPath(entry.name);
    const nameBytes = encoder.encode(safeName);
    const raw = entry.data;
    const checksum = crc32(raw);

    let method = 0;
    let payload = raw;
    if (!entry.store && raw.byteLength > 32) {
      const deflated = await deflateRaw(raw);
      if (deflated && deflated.byteLength < raw.byteLength) {
        method = 8;
        payload = deflated;
      }
    }

    // Local file header (30 bytes + name + payload)
    const local = new Uint8Array(30 + nameBytes.byteLength + payload.byteLength);
    const lv = new DataView(local.buffer);
    lv.setUint32(0, 0x04034b50, true);
    lv.setUint16(4, 20, true); // version needed 2.0
    lv.setUint16(6, 0x0800, true); // UTF-8 filename flag
    lv.setUint16(8, method, true);
    lv.setUint16(10, 0, true); // mod time
    lv.setUint16(12, 0x5421, true); // mod date
    lv.setUint32(14, checksum, true);
    lv.setUint32(18, payload.byteLength, true);
    lv.setUint32(22, raw.byteLength, true);
    lv.setUint16(26, nameBytes.byteLength, true);
    lv.setUint16(28, 0, true);
    local.set(nameBytes, 30);
    local.set(payload, 30 + nameBytes.byteLength);
    locals.push(local);

    // Central directory header (46 bytes + name)
    const central = new Uint8Array(46 + nameBytes.byteLength);
    const cv = new DataView(central.buffer);
    cv.setUint32(0, 0x02014b50, true);
    cv.setUint16(4, 20, true);
    cv.setUint16(6, 20, true);
    cv.setUint16(8, 0x0800, true);
    cv.setUint16(10, method, true);
    cv.setUint16(12, 0, true);
    cv.setUint16(14, 0x5421, true);
    cv.setUint32(16, checksum, true);
    cv.setUint32(20, payload.byteLength, true);
    cv.setUint32(24, raw.byteLength, true);
    cv.setUint16(28, nameBytes.byteLength, true);
    cv.setUint16(30, 0, true);
    cv.setUint16(32, 0, true);
    cv.setUint16(34, 0, true);
    cv.setUint16(36, 0, true);
    cv.setUint32(38, 0, true);
    cv.setUint32(42, offset, true);
    central.set(nameBytes, 46);
    centrals.push(central);

    offset += local.byteLength;
  }

  const cdSize = centrals.reduce((sum, part) => sum + part.byteLength, 0);
  const eocd = new Uint8Array(22);
  const ev = new DataView(eocd.buffer);
  ev.setUint32(0, 0x06054b50, true);
  ev.setUint16(4, 0, true);
  ev.setUint16(6, 0, true);
  ev.setUint16(8, entries.length, true);
  ev.setUint16(10, entries.length, true);
  ev.setUint32(12, cdSize, true);
  ev.setUint32(16, offset, true);
  ev.setUint16(20, 0, true);

  const total = offset + cdSize + eocd.byteLength;
  const result = new Uint8Array(total);
  let pos = 0;
  for (const part of [...locals, ...centrals, eocd]) {
    result.set(part, pos);
    pos += part.byteLength;
  }
  return result;
}
