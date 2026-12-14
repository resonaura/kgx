/* SPDX-License-Identifier: Apache-2.0. */
import { FrameDecoder, FrameError, encodeFrame, DEFAULT_MAX_FRAME_BYTES } from './codec/frame.js';
import type { Runtime } from './runtime.js';
import type { RuntimeMessage } from './protocol.js';

function raise(errors: readonly unknown[]): never {
  if (errors.length === 1) throw errors[0];
  throw new AggregateError(errors, 'Framed runtime teardown failed');
}

/** Byte boundary shared by stdio and embedded VM hosts; contains no Node facilities. */
export class FrameSession {
  readonly #runtime: Runtime;
  readonly #decoder: FrameDecoder;
  #inputClosed = false;
  #outputOpen = true;
  #released = false;
  #ending: Promise<void> | undefined;

  constructor(
    create: (send: (message: RuntimeMessage) => void) => Runtime,
    send: (frame: Uint8Array) => void,
    maxFrameBytes = DEFAULT_MAX_FRAME_BYTES,
  ) {
    // Validate limits before asking the host to acquire any resources.
    this.#decoder = new FrameDecoder((value) => this.#runtime.receive(value), maxFrameBytes);
    this.#runtime = create((message) => {
      if (this.#outputOpen) send(encodeFrame(message, maxFrameBytes));
    });
  }

  push(bytes: Uint8Array): void {
    if (this.#inputClosed) throw new FrameError('closed', 'Session input has ended');
    try {
      this.#decoder.push(bytes);
    } catch (error) {
      try {
        this.dispose();
      } catch (cleanup) {
        raise([error, cleanup]);
      }
      throw error;
    }
  }

  #release(): void {
    if (this.#released) return;
    this.#released = true;
    this.#runtime.dispose();
  }

  end(): Promise<void> {
    if (!this.#ending) {
      if (this.#inputClosed) return Promise.reject(new FrameError('closed', 'Session is disposed'));
      this.#inputClosed = true;
      this.#ending = this.#finish();
    }
    return this.#ending;
  }

  async #finish(): Promise<void> {
    const errors: unknown[] = [];
    try {
      this.#decoder.end();
    } catch (error) {
      errors.push(error);
    }
    // An awaited listener cannot receive a reply after EOF. Release it before draining calls.
    try {
      this.#release();
    } catch (error) {
      errors.push(error);
    }
    if (errors.length) {
      this.#outputOpen = false;
      raise(errors);
    }
    try {
      await this.#runtime.whenIdle();
    } finally {
      this.#outputOpen = false;
    }
  }

  dispose(): void {
    this.#inputClosed = true;
    this.#outputOpen = false;
    this.#release();
  }
}
