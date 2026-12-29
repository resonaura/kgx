/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { spawn } from 'node:child_process';

/** Longer than any password is, and the helper refuses it too. */
const LONGEST = 1024;

/**
 * Whether this is the password of the person, as the lock screen would say. The helper of the lock
 * screen asks PAM. It gets the password through a pipe, and nothing of it is in a command line.
 */
export function isOwnPassword(helper: string, password: string): Promise<boolean> {
  const secret = Buffer.from(password, 'utf8');
  if (secret.length === 0 || secret.length > LONGEST) return Promise.resolve(false);
  return new Promise((resolve, reject) => {
    const child = spawn(helper, [], { stdio: ['pipe', 'ignore', 'ignore'] });
    child.once('error', reject);
    child.once('exit', (code) => resolve(code === 0));
    // A helper that is gone before it has read has already given its answer.
    child.stdin.on('error', () => undefined);
    child.stdin.end(secret, () => secret.fill(0));
  });
}
