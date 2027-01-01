/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { connect as tlsConnect, type TLSSocket } from 'node:tls';
import { fields, number, text } from '../bus.js';

const NS_CONN = 'urn:x-cast:com.google.cast.tp.connection';
const NS_HEARTBEAT = 'urn:x-cast:com.google.cast.tp.heartbeat';
const NS_RECEIVER = 'urn:x-cast:com.google.cast.receiver';
const NS_MEDIA = 'urn:x-cast:com.google.cast.media';
const RECEIVER_ID = 'receiver-0';
const DEFAULT_MEDIA_APP = 'CC1AD845';

interface CastPacket {
  readonly sourceId: string;
  readonly destinationId: string;
  readonly namespace: string;
  readonly payloadUtf8: string;
}

function encodeVarint(val: number): number[] {
  const out: number[] = [];
  let v = val >>> 0;
  while (v >= 0x80) {
    out.push((v & 0x7f) | 0x80);
    v >>>= 7;
  }
  out.push(v);
  return out;
}

function encodeFieldString(field: number, value: string): Buffer {
  const bytes = Buffer.from(value, 'utf8');
  return Buffer.concat([Buffer.from([(field << 3) | 2, ...encodeVarint(bytes.length)]), bytes]);
}

function encodeCastMessage(pkt: CastPacket): Buffer {
  // CastMessage proto: 1:protocol_version=0, 2:source_id, 3:destination_id, 4:namespace, 5:payload_type=0 (STRING), 6:payload_utf8
  const payload = Buffer.concat([
    Buffer.from([0x08, 0x00]),
    encodeFieldString(2, pkt.sourceId),
    encodeFieldString(3, pkt.destinationId),
    encodeFieldString(4, pkt.namespace),
    Buffer.from([0x28, 0x00]),
    encodeFieldString(6, pkt.payloadUtf8),
  ]);
  const frame = Buffer.allocUnsafe(4 + payload.length);
  frame.writeUInt32BE(payload.length, 0);
  payload.copy(frame, 4);
  return frame;
}

function decodeCastMessage(buf: Buffer): CastPacket | null {
  let pos = 0;
  let sourceId = '';
  let destinationId = '';
  let namespace = '';
  let payloadUtf8 = '';
  const readVarint = (): number => {
    let val = 0;
    let shift = 0;
    while (pos < buf.length) {
      const b = buf[pos++]!;
      val |= (b & 0x7f) << shift;
      if ((b & 0x80) === 0) break;
      shift += 7;
    }
    return val >>> 0;
  };
  while (pos < buf.length) {
    const tag = readVarint();
    const field = tag >>> 3;
    const wire = tag & 7;
    if (wire === 0) {
      readVarint();
    } else if (wire === 2) {
      const len = readVarint();
      const slice = buf.subarray(pos, pos + len);
      pos += len;
      if (field === 2) sourceId = slice.toString('utf8');
      else if (field === 3) destinationId = slice.toString('utf8');
      else if (field === 4) namespace = slice.toString('utf8');
      else if (field === 6) payloadUtf8 = slice.toString('utf8');
    } else if (wire === 1) {
      pos += 8;
    } else if (wire === 5) {
      pos += 4;
    } else {
      break;
    }
  }
  return namespace ? { sourceId, destinationId, namespace, payloadUtf8 } : null;
}

export interface CastV2Status {
  readonly playing?: boolean;
  readonly position?: number;
  readonly volume?: number;
  readonly idle?: boolean;
}

/**
 * Pure TypeScript native Google Cast v2 TLS/protobuf client (port 8009).
 * Eliminates the external `go-chromecast` dependency completely.
 */
export class CastV2Client {
  private socket: TLSSocket | undefined;
  private buffer: Buffer = Buffer.alloc(0);
  private reqId = 1;
  private readonly sourceId = `sender-${Math.floor(Math.random() * 1e6)}`;
  private transportId: string | undefined;
  private mediaSessionId: number | undefined;
  private heartbeat: ReturnType<typeof setInterval> | undefined;
  private readonly pending = new Map<
    number,
    { resolve: (msg: Record<string, unknown>) => void; reject: (err: Error) => void }
  >();
  private closed = false;

  constructor(
    private readonly host: string,
    private readonly port: number,
    private readonly onStatus: (status: CastV2Status) => void,
    private readonly onClose: () => void,
  ) {}

  async connect(signal: AbortSignal): Promise<void> {
    await new Promise<void>((resolve, reject) => {
      const sock = tlsConnect({ host: this.host, port: this.port, rejectUnauthorized: false });
      const onAbort = (): void => {
        sock.destroy();
        reject(new Error('aborted'));
      };
      signal.addEventListener('abort', onAbort, { once: true });
      sock.once('secureConnect', () => {
        signal.removeEventListener('abort', onAbort);
        this.socket = sock;
        resolve();
      });
      sock.once('error', (err) => {
        signal.removeEventListener('abort', onAbort);
        reject(err);
      });
      sock.on('data', (chunk: Buffer) => this.onData(chunk));
      sock.on('close', () => this.handleClose());
    });
    this.sendRaw(RECEIVER_ID, NS_CONN, { type: 'CONNECT' });
    this.heartbeat = setInterval(() => {
      if (!this.closed) this.sendRaw(RECEIVER_ID, NS_HEARTBEAT, { type: 'PING' });
    }, 5000);
  }

  private handleClose(): void {
    if (this.closed) return;
    this.closed = true;
    clearInterval(this.heartbeat);
    for (const p of this.pending.values()) p.reject(new Error('closed'));
    this.pending.clear();
    this.onClose();
  }

  private onData(chunk: Buffer): void {
    this.buffer = Buffer.concat([this.buffer, chunk]);
    while (this.buffer.length >= 4) {
      const len = this.buffer.readUInt32BE(0);
      if (len > 4 * 1024 * 1024) {
        this.close();
        return;
      }
      if (this.buffer.length < 4 + len) break;
      const body = this.buffer.subarray(4, 4 + len);
      this.buffer = this.buffer.subarray(4 + len);
      const pkt = decodeCastMessage(body);
      if (!pkt || !pkt.payloadUtf8) continue;
      let msg: Record<string, unknown>;
      try {
        msg = fields(JSON.parse(pkt.payloadUtf8));
      } catch {
        continue;
      }
      this.handlePacket(pkt.namespace, msg);
    }
  }

  private handlePacket(namespace: string, msg: Record<string, unknown>): void {
    const type = text(msg.type);
    if (namespace === NS_HEARTBEAT && type === 'PING') {
      this.sendRaw(RECEIVER_ID, NS_HEARTBEAT, { type: 'PONG' });
      return;
    }
    const rid = number(msg.requestId);
    if (rid > 0) {
      const waiter = this.pending.get(rid);
      if (waiter) {
        this.pending.delete(rid);
        waiter.resolve(msg);
      }
    }
    if (namespace === NS_RECEIVER && type === 'RECEIVER_STATUS') {
      const status = fields(msg.status);
      const vol = fields(status.volume);
      if (typeof vol.level === 'number') {
        this.onStatus({ volume: vol.muted === true ? 0 : vol.level });
      }
    }
    if (namespace === NS_MEDIA && type === 'MEDIA_STATUS') {
      const list = Array.isArray(msg.status) ? msg.status : [];
      const first = fields(list[0]);
      if (typeof first.mediaSessionId === 'number') this.mediaSessionId = first.mediaSessionId;
      const pState = text(first.playerState);
      if (pState) {
        this.onStatus({
          playing: pState === 'PLAYING' || pState === 'BUFFERING',
          position: typeof first.currentTime === 'number' ? first.currentTime : undefined,
          idle: pState === 'IDLE',
        });
      }
    }
  }

  private sendRaw(destinationId: string, namespace: string, payload: object): void {
    if (!this.socket || this.closed) return;
    this.socket.write(
      encodeCastMessage({
        sourceId: this.sourceId,
        destinationId,
        namespace,
        payloadUtf8: JSON.stringify(payload),
      }),
    );
  }

  private request(
    destinationId: string,
    namespace: string,
    payload: Record<string, unknown>,
    timeoutMs = 8000,
  ): Promise<Record<string, unknown>> {
    const requestId = this.reqId++;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(requestId);
        reject(new Error('Cast request timed out'));
      }, timeoutMs);
      this.pending.set(requestId, {
        resolve: (msg) => {
          clearTimeout(timer);
          resolve(msg);
        },
        reject: (err) => {
          clearTimeout(timer);
          reject(err);
        },
      });
      this.sendRaw(destinationId, namespace, { ...payload, requestId });
    });
  }

  async load(url: string, contentType: string, title?: string): Promise<void> {
    const launched = await this.request(RECEIVER_ID, NS_RECEIVER, {
      type: 'LAUNCH',
      appId: DEFAULT_MEDIA_APP,
    });
    const status = fields(launched.status);
    const apps = Array.isArray(status.applications) ? status.applications : [];
    const app = fields(apps.find((a) => text(fields(a).appId) === DEFAULT_MEDIA_APP) ?? apps[0]);
    const transportId = text(app.transportId);
    if (!transportId) throw new Error('Cast receiver did not launch media app');
    this.transportId = transportId;
    this.sendRaw(transportId, NS_CONN, { type: 'CONNECT' });
    const loaded = await this.request(transportId, NS_MEDIA, {
      type: 'LOAD',
      autoplay: true,
      currentTime: 0,
      media: {
        contentId: url,
        contentType,
        streamType: url.endsWith('.m3u8') ? 'LIVE' : 'BUFFERED',
        ...(title ? { metadata: { metadataType: 0, title } } : {}),
      },
    });
    const list = Array.isArray(loaded.status) ? loaded.status : [];
    const first = fields(list[0]);
    if (typeof first.mediaSessionId === 'number') this.mediaSessionId = first.mediaSessionId;
  }

  async play(): Promise<void> {
    if (!this.transportId || this.mediaSessionId === undefined) return;
    await this.request(this.transportId, NS_MEDIA, {
      type: 'PLAY',
      mediaSessionId: this.mediaSessionId,
    });
  }

  async pause(): Promise<void> {
    if (!this.transportId || this.mediaSessionId === undefined) return;
    await this.request(this.transportId, NS_MEDIA, {
      type: 'PAUSE',
      mediaSessionId: this.mediaSessionId,
    });
  }

  async seek(seconds: number): Promise<void> {
    if (!this.transportId || this.mediaSessionId === undefined) return;
    await this.request(this.transportId, NS_MEDIA, {
      type: 'SEEK',
      mediaSessionId: this.mediaSessionId,
      currentTime: Math.max(0, seconds),
    });
  }

  async setVolume(level: number): Promise<void> {
    const clamped = Math.max(0, Math.min(1, level));
    await this.request(RECEIVER_ID, NS_RECEIVER, {
      type: 'SET_VOLUME',
      volume: { level: clamped, muted: clamped === 0 },
    });
  }

  stopPlayback(): void {
    if (this.transportId && this.mediaSessionId !== undefined) {
      this.sendRaw(this.transportId, NS_MEDIA, {
        type: 'STOP',
        mediaSessionId: this.mediaSessionId,
        requestId: this.reqId++,
      });
    }
    this.close();
  }

  close(): void {
    if (this.closed) return;
    this.closed = true;
    clearInterval(this.heartbeat);
    this.socket?.destroy();
    this.socket = undefined;
  }
}
