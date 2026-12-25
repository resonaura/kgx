/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

/** A line that a person writes, with the keys that every shell has. */
export class LineEditor {
  text = '';
  at = 0;
  private readonly before: string[] = [];
  private place = 0;
  private draft = '';

  get history(): readonly string[] {
    return this.before;
  }

  insert(text: string): void {
    this.text = this.text.slice(0, this.at) + text + this.text.slice(this.at);
    this.at += text.length;
  }

  /** Gives the line away and begins another one. */
  take(): string {
    const line = this.text;
    if (line.trim() !== '' && line !== this.before.at(-1)) this.before.push(line);
    this.reset();
    return line;
  }

  reset(): void {
    this.text = '';
    this.at = 0;
    this.place = this.before.length;
    this.draft = '';
  }

  /** What a key does to the line. Tells whether it is one of its keys. */
  key(key: string): boolean {
    const { text, at } = this;
    switch (key) {
      case '\x7f':
        this.cut(at - 1, at);
        return true;
      case '\x1b[3~':
        this.cut(at, at + 1);
        return true;
      case '\x01':
      case '\x1b[H':
      case '\x1bOH':
        this.at = 0;
        return true;
      case '\x05':
      case '\x1b[F':
      case '\x1bOF':
        this.at = text.length;
        return true;
      case '\x02':
      case '\x1b[D':
        this.at = Math.max(0, at - 1);
        return true;
      case '\x06':
      case '\x1b[C':
        this.at = Math.min(text.length, at + 1);
        return true;
      case '\x1bb':
      case '\x1b[1;5D':
      case '\x1b[1;3D':
        this.at = this.word();
        return true;
      case '\x1bf':
      case '\x1b[1;5C':
      case '\x1b[1;3C':
        this.at += /^\s*\S*/.exec(text.slice(at))?.[0].length ?? 0;
        return true;
      case '\x15':
        this.cut(0, at);
        return true;
      case '\x0b':
        this.cut(at, text.length);
        return true;
      case '\x17':
      case '\x1b\x7f':
        this.cut(this.word(), at);
        return true;
      case '\x10':
      case '\x1b[A':
        this.recall(-1);
        return true;
      case '\x0e':
      case '\x1b[B':
        this.recall(1);
        return true;
      default:
        return false;
    }
  }

  private word(): number {
    const head = this.text.slice(0, this.at);
    return head.length - (/\S*\s*$/.exec(head)?.[0].length ?? 0);
  }

  private cut(from: number, to: number): void {
    if (from < 0) return;
    this.text = this.text.slice(0, from) + this.text.slice(to);
    this.at = from;
  }

  private recall(by: number): void {
    const next = this.place + by;
    if (next < 0 || next > this.before.length) return;
    if (this.place === this.before.length) this.draft = this.text;
    this.place = next;
    this.text = this.before[next] ?? this.draft;
    this.at = this.text.length;
  }
}
