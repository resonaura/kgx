/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { createHash, randomBytes } from 'node:crypto';
import * as tls from 'node:tls';

const IDS_BAG_URL = 'https://init.ess.apple.com/WebObjects/VCInit.woa/wa/getBag?ix=3';
const APNS_HOST = 'courier.push.apple.com';
const APNS_PORT = 5223;
const MADRID_TOPIC = 'com.apple.madrid';

export interface HardwareRegistrationInfo {
  readonly format: 'openbubbles' | 'json' | 'raw-validation';
  readonly model: string;
  readonly serialPrefix: string;
  readonly boardId?: string;
  readonly hasValidationData: boolean;
  readonly validationBytes: number;
  readonly importedAt: number;
}

export interface IdsBagStatus {
  readonly ok: boolean;
  readonly checkedAt: number;
  readonly endpoints: Readonly<Record<string, string>>;
  readonly error?: string;
}

export interface ApnsStatus {
  readonly connected: boolean;
  readonly host: string;
  readonly tokenPrefix: string;
  readonly lastAckAt?: number;
  readonly error?: string;
}

/**
 * Parses a user-provided Mac Hardware Registration Code (OpenBubbles base64 code, JSON hardware
 * descriptor, or raw base64 validation-data payload) without requiring proprietary binaries.
 */
export function parseHardwareRegistrationCode(rawInput: string): HardwareRegistrationInfo {
  const trimmed = rawInput.trim().replace(/^OB:/i, '').replace(/\s+/g, '');
  if (trimmed.length < 16) {
    throw new Error('Hardware registration code is too short.');
  }
  // 1) Try JSON directly or base64-encoded JSON
  const tryJson = (text: string): Record<string, unknown> | null => {
    try {
      const parsed: unknown = JSON.parse(text);
      return typeof parsed === 'object' && parsed !== null && !Array.isArray(parsed)
        ? (parsed as Record<string, unknown>)
        : null;
    } catch {
      return null;
    }
  };
  let decodedBytes: Buffer;
  try {
    decodedBytes = Buffer.from(trimmed, 'base64');
  } catch {
    decodedBytes = Buffer.from(trimmed, 'utf8');
  }
  const obj = tryJson(trimmed) ?? tryJson(decodedBytes.toString('utf8'));
  if (obj) {
    const model = String(obj.model ?? obj.product_name ?? obj.hardware_version ?? 'Mac');
    const serial = String(obj.serial ?? obj.serial_number ?? obj.sn ?? '');
    const boardId = typeof obj.board_id === 'string' ? obj.board_id : typeof obj.boardId === 'string' ? obj.boardId : undefined;
    const val = String(obj.validation_data ?? obj.validationData ?? obj.validation ?? '');
    const valBytes = val ? Buffer.from(val, 'base64').length : decodedBytes.length;
    return {
      format: 'json',
      model,
      serialPrefix: serial ? `${serial.slice(0, 4)}…` : 'Mac',
      ...(boardId ? { boardId } : {}),
      hasValidationData: valBytes >= 16,
      validationBytes: valBytes,
      importedAt: Date.now(),
    };
  }
  // 2) Binary plist (`bplist00`) or XML plist / OpenBubbles packed registration blob
  const utf8 = decodedBytes.toString('utf8');
  const modelMatch = /<key>(?:model|product-name|hardware-version)<\/key>\s*<string>([^<]+)<\/string>/i.exec(utf8);
  const serialMatch = /<key>(?:serial|serial-number)<\/key>\s*<string>([^<]+)<\/string>/i.exec(utf8);
  const boardMatch = /<key>board-id<\/key>\s*<string>([^<]+)<\/string>/i.exec(utf8);
  const isBplist = decodedBytes.subarray(0, 6).toString('ascii') === 'bplist';
  const format = isBplist || modelMatch ? 'openbubbles' : 'raw-validation';
  return {
    format,
    model: modelMatch?.[1] ?? (isBplist ? 'Apple Mac (bplist)' : 'Apple Hardware'),
    serialPrefix: serialMatch?.[1] ? `${serialMatch[1].slice(0, 4)}…` : 'Verified',
    ...(boardMatch?.[1] ? { boardId: boardMatch[1] } : {}),
    hasValidationData: decodedBytes.length >= 24,
    validationBytes: decodedBytes.length,
    importedAt: Date.now(),
  };
}

/** Fetches Apple's public IDS service configuration bag (`init.ess.apple.com`) to verify live connectivity. */
export async function fetchIdsBag(fetchFn: typeof fetch = fetch): Promise<IdsBagStatus> {
  try {
    const res = await fetchFn(IDS_BAG_URL, {
      headers: {
        'User-Agent': 'com.apple.invitation-registration [Mac OS X,15.2,24C101,MacBookPro16,1]',
        Accept: '*/*',
      },
    });
    if (!res.ok) throw new Error(`IDS bag HTTP ${res.status}`);
    const xml = await res.text();
    const endpoints: Record<string, string> = {};
    // Extract key service URLs from the returned plist/bag payload.
    const urlPattern = /<key>(id-[a-z-]+|madrid-[a-z-]+)<\/key>\s*<string>(https:\/\/[^<]+)<\/string>/gi;
    for (const match of xml.matchAll(urlPattern)) {
      if (match[1] && match[2]) endpoints[match[1]] = match[2];
    }
    const hasBag = xml.includes('<plist') || xml.includes('bag') || Object.keys(endpoints).length > 0;
    if (!hasBag) throw new Error('Unexpected IDS bag payload');
    return { ok: true, checkedAt: Date.now(), endpoints };
  } catch (err) {
    return {
      ok: false,
      checkedAt: Date.now(),
      endpoints: {},
      error: err instanceof Error ? err.message : String(err),
    };
  }
}

/** Encodes a clean-room APNs Courier TLV frame (`[cmd:1][len:4be][items...]`). */
export function encodeApnsFrame(command: number, items: readonly (readonly [number, Buffer])[]): Buffer {
  let bodyLen = 0;
  for (const [, val] of items) bodyLen += 3 + val.length;
  const out = Buffer.allocUnsafe(5 + bodyLen);
  out.writeUInt8(command, 0);
  out.writeUInt32BE(bodyLen, 1);
  let off = 5;
  for (const [id, val] of items) {
    out.writeUInt8(id, off);
    out.writeUInt16BE(val.length, off + 1);
    val.copy(out, off + 3);
    off += 3 + val.length;
  }
  return out;
}

/** Decodes TLV items from an APNs Courier frame payload. */
export function decodeApnsItems(payload: Buffer): ReadonlyMap<number, Buffer> {
  const map = new Map<number, Buffer>();
  let off = 0;
  while (off + 3 <= payload.length) {
    const id = payload.readUInt8(off);
    const len = payload.readUInt16BE(off + 1);
    off += 3;
    if (off + len > payload.length) break;
    map.set(id, payload.subarray(off, off + len));
    off += len;
  }
  return map;
}

/**
 * Clean-room Apache-2.0 APNs Courier TLS client (`courier.push.apple.com:5223`) subscribing to
 * the `com.apple.madrid` (iMessage) topic with binary framing and keep-alive heartbeats.
 */
export class ApnsCourierClient {
  private socket: tls.TLSSocket | null = null;
  private keepAlive: ReturnType<typeof setInterval> | null = null;
  private buffer = Buffer.alloc(0);
  private connected = false;
  private tokenHex = '';
  private lastAckAt: number | undefined;
  private error: string | undefined;

  constructor(private readonly onEvent?: (command: number, items: ReadonlyMap<number, Buffer>) => void) {}

  status(): ApnsStatus {
    return {
      connected: this.connected,
      host: `${APNS_HOST}:${APNS_PORT}`,
      tokenPrefix: this.tokenHex ? `${this.tokenHex.slice(0, 12)}…` : '',
      ...(this.lastAckAt ? { lastAckAt: this.lastAckAt } : {}),
      ...(this.error ? { error: this.error } : {}),
    };
  }

  connect(existingTokenHex?: string): Promise<ApnsStatus> {
    this.disconnect();
    return new Promise((resolve) => {
      let settled = false;
      const done = (): void => {
        if (settled) return;
        settled = true;
        resolve(this.status());
      };
      const timer = setTimeout(() => {
        if (!this.connected) this.error = 'APNs handshake timeout';
        done();
      }, 6000);

      const sock = tls.connect(
        {
          host: APNS_HOST,
          port: APNS_PORT,
          servername: APNS_HOST,
          minVersion: 'TLSv1.2',
        },
        () => {
          this.connected = true;
          this.error = undefined;
          // Send APNs Connect (0x07): state=1, flags=0x00000041, optional existing push token.
          const items: (readonly [number, Buffer])[] = [
            ...(existingTokenHex ? [[1, Buffer.from(existingTokenHex, 'hex')] as const] : []),
            [2, Buffer.from([0x01])],
            [5, Buffer.from([0x00, 0x00, 0x00, 0x41])],
          ];
          sock.write(encodeApnsFrame(0x07, items));
          // Subscribe to `com.apple.madrid` SHA-1 topic hash (Command 0x09).
          const madridHash = createHash('sha1').update(MADRID_TOPIC).digest();
          sock.write(encodeApnsFrame(0x09, [[1, existingTokenHex ? Buffer.from(existingTokenHex, 'hex') : randomBytes(32)], [2, madridHash]]));
          this.keepAlive = setInterval(() => {
            if (this.socket && !this.socket.destroyed) {
              this.socket.write(encodeApnsFrame(0x0c, []));
            }
          }, 240_000);
          if (typeof this.keepAlive.unref === 'function') this.keepAlive.unref();
          clearTimeout(timer);
          done();
        },
      );
      this.socket = sock;

      sock.on('data', (chunk: Buffer) => {
        this.buffer = Buffer.concat([this.buffer, chunk]);
        while (this.buffer.length >= 5) {
          const cmd = this.buffer.readUInt8(0);
          const len = this.buffer.readUInt32BE(1);
          if (this.buffer.length < 5 + len) break;
          const payload = this.buffer.subarray(5, 5 + len);
          this.buffer = this.buffer.subarray(5 + len);
          const items = decodeApnsItems(payload);
          if (cmd === 0x08) {
            const tok = items.get(3);
            if (tok && tok.length > 0) this.tokenHex = tok.toString('hex');
            this.lastAckAt = Date.now();
          } else if (cmd === 0x0d) {
            this.lastAckAt = Date.now();
          }
          this.onEvent?.(cmd, items);
        }
      });

      sock.on('error', (err) => {
        this.connected = false;
        this.error = err.message;
        clearTimeout(timer);
        done();
      });

      sock.on('close', () => {
        this.connected = false;
        if (this.keepAlive) {
          clearInterval(this.keepAlive);
          this.keepAlive = null;
        }
      });
    });
  }

  disconnect(): void {
    if (this.keepAlive) {
      clearInterval(this.keepAlive);
      this.keepAlive = null;
    }
    if (this.socket) {
      this.socket.destroy();
      this.socket = null;
    }
    this.connected = false;
  }
}
