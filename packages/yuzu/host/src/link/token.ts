/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import { chmod, lstat, mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

const LENGTH = 32;

/** The folder of the link, which nobody but this person can look into. */
export async function linkFolder(runtime: string): Promise<string> {
  const folder = join(runtime, 'yuzu');
  await mkdir(folder, { recursive: true, mode: 0o700 });
  const about = await lstat(folder);
  const me = process.getuid?.();
  // In a shared folder somebody else could have made it first, and would then read along.
  if (!about.isDirectory() || (me !== undefined && about.uid !== me))
    throw new Error(`${folder} belongs to somebody else.`);
  await chmod(folder, 0o700);
  return folder;
}

/**
 * Names the program that a process belongs to. A token holds the name and a seal over it, so a
 * shell that was started anew still knows the programs that outlived the last one.
 */
export class Tokens {
  private constructor(private readonly key: Uint8Array) {}

  static async open(folder: string): Promise<Tokens> {
    const file = join(folder, 'key');
    try {
      await writeFile(file, randomBytes(LENGTH), { flag: 'wx', mode: 0o600 });
    } catch (error) {
      const code = error instanceof Error && 'code' in error ? error.code : undefined;
      if (code !== 'EEXIST') throw error;
    }
    const key = await readFile(file);
    if (key.length !== LENGTH) throw new Error(`${file} is not whole.`);
    return new Tokens(key);
  }

  make(app: string): string {
    const body = `${app}/${randomBytes(12).toString('hex')}`;
    return `${body}/${this.seal(body)}`;
  }

  /** The program, or nothing for a token that was not made with this key. */
  read(token: string): string | undefined {
    const [app = '', once = '', seal = '', ...rest] = token.split('/');
    const [given, own] = [Buffer.from(seal), Buffer.from(this.seal(`${app}/${once}`))];
    if (rest.length > 0 || app === '' || given.length !== own.length) return undefined;
    return timingSafeEqual(given, own) ? app : undefined;
  }

  private seal(body: string): string {
    return createHmac('sha256', this.key).update(body).digest('hex');
  }
}
