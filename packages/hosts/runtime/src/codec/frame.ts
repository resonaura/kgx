/* SPDX-License-Identifier: Apache-2.0. */
// Protocol framing: unsigned 32-bit big-endian payload length, then one MessagePack value.
import { decodeMessagePack, encodeMessagePack } from './msgpack.js';
import type { Value } from '../protocol.js';

export const DEFAULT_MAX_FRAME_BYTES = 8 * 1024 * 1024;
export type FrameErrorCode = 'size' | 'payload' | 'truncated' | 'closed' | 'reentrant';

export class FrameError extends Error {
  constructor(
    readonly code: FrameErrorCode,
    message: string,
    options?: ErrorOptions,
  ) {
    super(message, options);
    this.name = 'FrameError';
  }
}

function limit(value: number): number {
  if (!Number.isSafeInteger(value) || value < 1 || value > 0xffffffff)
    throw new RangeError('maxFrameBytes must be an integer from 1 to 4294967295');
  return value;
}

export function encodeFrame(value: unknown, maxFrameBytes = DEFAULT_MAX_FRAME_BYTES): Uint8Array {
  limit(maxFrameBytes);
  const payload = encodeMessagePack(value);
  if (payload.length > maxFrameBytes)
    throw new FrameError('size', `Frame exceeds ${maxFrameBytes} bytes`);
  const frame = new Uint8Array(4 + payload.length);
  new DataView(frame.buffer).setUint32(0, payload.length);
  frame.set(payload, 4);
  return frame;
}

/** Serial input only. An input/decode/consumer failure is terminal; no later frame is delivered. */
export class FrameDecoder {
  readonly #max: number;
  readonly #receive: (value: Value) => void;
  readonly #header = new Uint8Array(4);
  #headerUsed = 0;
  #payload: Uint8Array | undefined;
  #payloadUsed = 0;
  #busy = false;
  #closed = false;
  #failed = false;
  #failure: unknown;

  constructor(receive: (value: Value) => void, maxFrameBytes = DEFAULT_MAX_FRAME_BYTES) {
    this.#max = limit(maxFrameBytes);
    this.#receive = receive;
  }

  push(chunk: Uint8Array): void {
    if (this.#failed) throw this.#failure;
    if (this.#closed) throw new FrameError('closed', 'Input has ended');
    if (this.#busy)
      throw new FrameError('reentrant', 'Serialize frame input outside receive callbacks');
    this.#busy = true;
    try {
      let offset = 0;
      while (offset < chunk.length) {
        if (!this.#payload) {
          const count = Math.min(4 - this.#headerUsed, chunk.length - offset);
          this.#header.set(chunk.subarray(offset, offset + count), this.#headerUsed);
          offset += count;
          this.#headerUsed += count;
          if (this.#headerUsed < 4) continue;
          const size = new DataView(this.#header.buffer).getUint32(0);
          if (size < 1 || size > this.#max)
            throw new FrameError('size', `Frame size ${size} is outside 1..${this.#max}`);
          this.#headerUsed = 0;
          this.#payload = new Uint8Array(size);
          this.#payloadUsed = 0;
        }
        const count = Math.min(this.#payload.length - this.#payloadUsed, chunk.length - offset);
        this.#payload.set(chunk.subarray(offset, offset + count), this.#payloadUsed);
        offset += count;
        this.#payloadUsed += count;
        if (this.#payloadUsed !== this.#payload.length) continue;
        const payload = this.#payload;
        this.#payload = undefined;
        this.#payloadUsed = 0;
        let value: Value;
        try {
          value = decodeMessagePack(payload);
        } catch (cause) {
          throw new FrameError('payload', 'Invalid MessagePack frame', { cause });
        }
        this.#receive(value);
      }
    } catch (error) {
      this.#failed = true;
      this.#failure = error;
      this.#payload = undefined;
      this.#headerUsed = 0;
      throw error;
    } finally {
      this.#busy = false;
    }
  }

  /** EOF is valid only between frames. Calling end again after a clean EOF is harmless. */
  end(): void {
    if (this.#failed) throw this.#failure;
    if (this.#busy) throw new FrameError('reentrant', 'Cannot end input inside receive callbacks');
    if (this.#headerUsed || this.#payload) {
      const error = new FrameError('truncated', 'EOF inside a frame');
      this.#failed = true;
      this.#failure = error;
      this.#payload = undefined;
      this.#headerUsed = 0;
      throw error;
    }
    this.#closed = true;
  }
}
