/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { Duplex } from 'node:stream';

const WAIT = 60_000;
/** More than this without an end is no answer of a server for mail. */
const LONGEST_LINE = 4_000_000;
const LONGEST_PIECE = 80_000_000;

/** Reads lines and pieces of a known length from a connection, and writes to it. */
export class Wire {
  private parts: Buffer[] = [];
  private size = 0;
  private wanted: (() => void) | null = null;
  private over: Error | null = null;
  private line!: Duplex;

  constructor(
    line: Duplex,
    private readonly host: string,
  ) {
    this.take(line);
  }

  private readonly hear = (part: Buffer): void => {
    this.parts.push(part);
    this.size += part.length;
    this.wanted?.();
  };
  private readonly fail = (error: Error): void => {
    this.over ??= error;
    this.wanted?.();
  };
  private readonly end = (): void => this.fail(new Error(`${this.host} has ended the connection.`));

  private take(line: Duplex): void {
    this.line = line;
    line.on('data', this.hear);
    line.on('error', this.fail);
    line.on('end', this.end);
    line.on('close', this.end);
  }
  /** Goes on over another line. What came before it over the old one is not trusted. */
  async change(next: (line: Duplex) => Promise<Duplex>): Promise<void> {
    const { line } = this;
    line.off('data', this.hear);
    line.off('error', this.fail);
    line.off('end', this.end);
    line.off('close', this.end);
    if (this.size > 0) throw new Error(`${this.host} speaks before it is asked.`);
    this.take(await next(line));
  }

  get closed(): boolean {
    return this.over !== null;
  }
  private whole(): Buffer {
    const all = this.parts.length === 1 ? this.parts[0] : Buffer.concat(this.parts);
    const bytes = all ?? Buffer.alloc(0);
    this.parts = [bytes];
    return bytes;
  }
  private cut(length: number, skip = 0): Buffer {
    const all = this.whole();
    const rest = all.subarray(length + skip);
    this.parts = rest.length > 0 ? [rest] : [];
    this.size = rest.length;
    return all.subarray(0, length);
  }
  private async more(wait: number): Promise<void> {
    const before = this.size;
    while (this.size === before) {
      if (this.over) throw this.over;
      await new Promise<void>((done, failed) => {
        const timer = setTimeout(() => {
          const error = new Error(`${this.host} does not answer.`);
          this.fail(error);
          failed(error);
        }, wait);
        this.wanted = () => {
          clearTimeout(timer);
          this.wanted = null;
          done();
        };
      });
    }
  }

  /** One line without its end. */
  async read(wait = WAIT): Promise<Buffer> {
    let from = 0;
    for (;;) {
      const all = this.whole();
      const at = all.indexOf(10, from);
      if (at >= 0) return this.cut(all[at - 1] === 13 ? at - 1 : at, all[at - 1] === 13 ? 2 : 1);
      from = all.length;
      if (from > LONGEST_LINE) throw new Error(`${this.host} sends what is no mail.`);
      await this.more(wait);
    }
  }
  async bytes(length: number): Promise<Buffer> {
    if (length > LONGEST_PIECE) throw new Error('This message is too large.');
    while (this.size < length) await this.more(WAIT);
    // What is left of the line around it goes, so this one keeps its own.
    return Buffer.from(this.cut(length));
  }
  write(data: string | Buffer): void {
    if (this.over) throw this.over;
    this.line.write(data);
  }
  close(): void {
    this.over ??= new Error('The connection is closed.');
    this.line.destroy();
    this.wanted?.();
  }
}
