/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

export class EndError extends Error {
  override readonly name = 'EndError';
}

/** Bytes that come in pieces of any size, taken in pieces that the reader names. */
export class Feed {
  readonly #source: AsyncIterator<Uint8Array>;
  #rest: Buffer = Buffer.alloc(0);

  constructor(source: AsyncIterable<Uint8Array>) {
    this.#source = source[Symbol.asyncIterator]();
  }

  async #more(): Promise<boolean> {
    const { done, value } = await this.#source.next();
    if (done === true) return false;
    this.#rest = this.#rest.length === 0 ? Buffer.from(value) : Buffer.concat([this.#rest, value]);
    return true;
  }

  /** So many bytes, or an error when it ends before. */
  async take(count: number): Promise<Buffer> {
    if (this.#rest.length < count) {
      const parts = [this.#rest];
      let have = this.#rest.length;
      this.#rest = Buffer.alloc(0);
      while (have < count) {
        if (!(await this.#more())) throw new EndError('It ended in the middle');
        parts.push(this.#rest);
        have += this.#rest.length;
        this.#rest = Buffer.alloc(0);
      }
      this.#rest = Buffer.concat(parts);
    }
    const taken = this.#rest.subarray(0, count);
    this.#rest = this.#rest.subarray(count);
    return taken;
  }

  /** Whether nothing comes any more. */
  async ended(): Promise<boolean> {
    while (this.#rest.length === 0) if (!(await this.#more())) return true;
    return false;
  }

  /** So many bytes as they come, without holding all of them. */
  async *pass(count: number): AsyncGenerator<Buffer> {
    let left = count;
    while (left > 0) {
      if (await this.ended()) throw new EndError('It ended in the middle');
      const piece = this.#rest.subarray(0, left);
      this.#rest = this.#rest.subarray(piece.length);
      left -= piece.length;
      yield piece;
    }
  }

  /** Looks at the first bytes, and gives all of them again with the rest. */
  async split(
    count: number,
  ): Promise<{ readonly head: Buffer; readonly all: AsyncIterable<Buffer> }> {
    const head = Buffer.from(await this.take(count));
    this.#rest = Buffer.concat([head, this.#rest]);
    const next = async (): Promise<Buffer | null> => {
      if (await this.ended()) return null;
      const piece = this.#rest;
      this.#rest = Buffer.alloc(0);
      return piece;
    };
    return {
      head,
      all: {
        async *[Symbol.asyncIterator]() {
          for (let piece = await next(); piece !== null; piece = await next()) yield piece;
        },
      },
    };
  }
}
