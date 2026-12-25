/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { spawn } from 'node:child_process';

const LINKS = new Set(['http:', 'https:', 'mailto:']);

/** Opens a page in the program that the person has for it. */
export function openLink(url: string, report: (message: string) => void): void {
  // It may come from anyone, and other schemes start programs.
  if (!URL.canParse(url) || !LINKS.has(new URL(url).protocol)) {
    report(`This is not a link to a page: ${url}`);
    return;
  }
  const child = spawn('xdg-open', [url], { stdio: 'ignore', detached: true });
  child.once('error', (error) => report(`The link does not open: ${String(error)}`));
  child.unref();
}
