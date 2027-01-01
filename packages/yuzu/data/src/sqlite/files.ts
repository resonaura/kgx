/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { createHash } from 'node:crypto';
import {
  closeSync,
  existsSync,
  fsyncSync,
  mkdirSync,
  openSync,
  readdirSync,
  readFileSync,
  renameSync,
  rmSync,
  statSync,
  writeSync,
} from 'node:fs';
import { join } from 'node:path';

const NAME = /^[0-9a-f]{64}$/;
/** What lies there for longer than this and is named nowhere came from a fault. */
const OLD_MS = 86_400_000;

/** Files beside a database, each under the hash of what is in it. */
export class Files {
  constructor(private readonly folder: string) {}

  /** Writes the bytes and says how they are called. They are safe before anybody names them. */
  put(bytes: Uint8Array): string {
    const name = createHash('sha256').update(bytes).digest('hex');
    const path = join(this.folder, name);
    if (existsSync(path)) return name;
    mkdirSync(this.folder, { recursive: true, mode: 0o700 });
    const beside = `${path}.${process.pid}.new`;
    const file = openSync(beside, 'wx', 0o600);
    try {
      for (let at = 0; at < bytes.length;) at += writeSync(file, bytes, at);
      fsyncSync(file);
    } finally {
      closeSync(file);
    }
    renameSync(beside, path);
    return name;
  }

  pathOf(name: string): string | undefined {
    const path = join(this.folder, name);
    return NAME.test(name) && existsSync(path) ? path : undefined;
  }

  get(name: string): Buffer | undefined {
    const path = this.pathOf(name);
    return path ? readFileSync(path) : undefined;
  }

  /** Removes what nobody names. A new file may be one that is about to be named. */
  keep(named: ReadonlySet<string>, now = Date.now()): void {
    if (!existsSync(this.folder)) return;
    for (const name of readdirSync(this.folder)) {
      const path = join(this.folder, name);
      if (!named.has(name) && now - statSync(path).mtimeMs > OLD_MS) rmSync(path);
    }
  }
}
