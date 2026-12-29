/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { execFile } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import { homedir, userInfo } from 'node:os';
import { join } from 'node:path';
import { CupsPrinting, type CupsHome } from './port.js';
import { PrintServer } from './server.js';

const PATIENCE = 60_000;

/** What a tool complains about is what the person is told. */
const run: CupsHome['run'] = (tool, args, signal) =>
  new Promise((resolve, reject) => {
    const child = execFile(
      tool,
      [...args],
      {
        timeout: PATIENCE,
        maxBuffer: 1024 * 1024,
        env: { ...process.env, LC_ALL: 'C.UTF-8' },
        ...(signal ? { signal } : {}),
      },
      (error, out, complaint) => {
        if (!error) return resolve(out);
        const said = complaint
          .trim()
          .split('\n')
          .at(-1)
          ?.replace(/^[\w-]+: /, '');
        const missing = 'code' in error && error.code === 'ENOENT';
        reject(
          new Error(missing ? 'This computer cannot look for printers.' : said || error.message, {
            cause: error,
          }),
        );
      },
    );
    // It is not to wait for a password that nobody can type.
    child.stdin?.end();
  });

/** The printer in the settings that all programs of the person for printing read. */
async function own(): Promise<string | null> {
  try {
    const text = await readFile(join(homedir(), '.cups/lpoptions'), 'utf8');
    return /^Default ([^\s/]+)/m.exec(text)?.[1] ?? null;
  } catch (error) {
    if (error instanceof Error && 'code' in error && error.code === 'ENOENT') return null;
    throw error;
  }
}

export const cupsPrinting = (report: (error: unknown) => void): CupsPrinting =>
  new CupsPrinting({ server: new PrintServer(userInfo().username), run, own, report });
