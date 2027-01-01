/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { readdir, readFile } from 'node:fs/promises';
import { extname, join } from 'node:path';
import type {
  CalendarHttpRequest,
  CalendarHttpResponse,
  CalendarSecretsPort,
  CalendarSyncHost,
} from '@kgx/desktop/programs';
import type { KeyringEntryFactory } from '@kgx/platform-desktop';
import { createYuzuKeyringEntry } from '../access/keyring.js';

const USER_AGENT = 'YuzuOS-Calendar/1.0';
const MAX_FOLDER_FILES = 250;

/** Stores external calendar passwords/app-passwords strictly in the native YuzuOS keychain. */
export function calendarSecretsHere(
  open: KeyringEntryFactory = createYuzuKeyringEntry,
): CalendarSecretsPort {
  const entry = (accountId: string) => open('com.kazumigx.yuzuos', `calendar/${accountId}`);
  return {
    get: async (accountId) => {
      try {
        return await (await entry(accountId)).getPassword();
      } catch {
        return null;
      }
    },
    set: async (accountId, secret) => {
      const one = await entry(accountId);
      if (secret !== null) {
        await one.setPassword(secret);
        return;
      }
      if ((await one.getPassword()) !== null) await one.deleteCredential();
    },
  };
}

/** Executes HTTP / CalDAV requests natively via Node fetch (no CORS limits, manual redirects). */
async function nativeCalendarRequest(req: CalendarHttpRequest): Promise<CalendarHttpResponse> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), req.timeoutMs ?? 25_000);
  try {
    const res = await fetch(req.url, {
      method: req.method,
      headers: {
        'User-Agent': USER_AGENT,
        ...req.headers,
      },
      ...(req.body !== undefined ? { body: req.body } : {}),
      redirect: 'manual',
      signal: controller.signal,
    });
    const headers: Record<string, string> = {};
    res.headers.forEach((value, key) => {
      headers[key] = value;
    });
    return {
      status: res.status,
      headers,
      text: await res.text(),
      finalUrl: res.url || req.url,
    };
  } finally {
    clearTimeout(timer);
  }
}

/** Reads `.ics` files from a local folder (supports flat folders and 1-level vdirsyncer trees). */
async function readLocalIcsFolder(
  folderPath: string,
): Promise<readonly { readonly name: string; readonly text: string }[]> {
  const entries = await readdir(folderPath, { withFileTypes: true });
  const files: { name: string; text: string }[] = [];

  for (const entry of entries) {
    if (files.length >= MAX_FOLDER_FILES) break;
    const full = join(folderPath, entry.name);
    if (entry.isFile() && extname(entry.name).toLowerCase() === '.ics') {
      files.push({ name: entry.name, text: await readFile(full, 'utf8') });
    } else if (entry.isDirectory() && !entry.name.startsWith('.')) {
      const sub = await readdir(full, { withFileTypes: true }).catch(() => []);
      for (const child of sub) {
        if (files.length >= MAX_FOLDER_FILES) break;
        if (child.isFile() && extname(child.name).toLowerCase() === '.ics') {
          files.push({
            name: `${entry.name}/${child.name}`,
            text: await readFile(join(full, child.name), 'utf8'),
          });
        }
      }
    }
  }
  return files;
}

/** Creates the Native Linux Calendar sync host (direct CalDAV/ICS HTTP + OS keyring + local folder). */
export function createLinuxCalendarSyncHost(options?: {
  readonly pickLocalFolder?: () => Promise<string | null>;
  readonly openKeyring?: KeyringEntryFactory;
}): CalendarSyncHost {
  return {
    isBrowserDemo: false,
    request: nativeCalendarRequest,
    secrets: calendarSecretsHere(options?.openKeyring),
    readLocalFolder: readLocalIcsFolder,
    ...(options?.pickLocalFolder ? { pickLocalFolder: options.pickLocalFolder } : {}),
  };
}
