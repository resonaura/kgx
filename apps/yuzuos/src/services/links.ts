/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { spawn } from 'node:child_process';
import type { YuzuHost } from '@kgx/yuzu-host';

const LINKS = new Set(['http:', 'https:', 'mailto:', 'geo:']);

/** What a program of the system asks for a program that takes a link. */
export interface Openers {
  readonly associations: Pick<YuzuHost['associations'], 'appsFor'>;
  readonly registry: Pick<YuzuHost['registry'], 'open'>;
}

export const openersOf = ({ associations, registry }: Partial<Openers>): Openers | undefined =>
  associations && registry ? { associations, registry } : undefined;

/** The bundles of the system are not among the programs that `xdg-open` knows. */
async function openHere(url: string, scheme: string, openers: Openers): Promise<boolean> {
  const [app] = await openers.associations.appsFor(`x-scheme-handler/${scheme}`);
  if (!app) return false;
  await openers.registry.open(app.id, [url]);
  return true;
}

/** What a program of the system opens, where there is one. */
const OWN = new Set(['mailto:', 'geo:']);

/** Opens a page, a place or a new letter in the program that the person has for it. */
export function openLink(url: string, report: (message: string) => void, openers?: Openers): void {
  // It may come from anyone, and other schemes start programs.
  if (!URL.canParse(url) || !LINKS.has(new URL(url).protocol)) {
    report(`This is not a link to a page: ${url}`);
    return;
  }
  const { protocol } = new URL(url);
  if (OWN.has(protocol) && openers) {
    openHere(url, protocol.slice(0, -1), openers).then(
      (opened) => {
        if (!opened) openOutside(url, report);
      },
      (error: unknown) => report(`The link does not open: ${String(error)}`),
    );
    return;
  }
  openOutside(url, report);
}

function openOutside(url: string, report: (message: string) => void): void {
  const child = spawn('xdg-open', [url], { stdio: 'ignore', detached: true });
  child.once('error', (error) => report(`The link does not open: ${String(error)}`));
  child.unref();
}
