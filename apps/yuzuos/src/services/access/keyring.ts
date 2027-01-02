/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { execFile } from 'node:child_process';
import { createCipheriv, createDecipheriv, createHash, randomBytes, randomUUID } from 'node:crypto';
import {
  chmodSync,
  existsSync,
  mkdirSync,
  openSync,
  closeSync,
  readFileSync,
  renameSync,
  unlinkSync,
  writeFileSync,
  fsyncSync,
} from 'node:fs';
import { homedir, userInfo } from 'node:os';
import { dirname, join } from 'node:path';
import { promisify } from 'node:util';
import type { SystemDialogsPort } from '@kgx/desktop';
import { createKeyringEntry, type KeyringEntryFactory } from '@kgx/platform-desktop';
import { isOwnPassword } from '../../lock/password.js';

const execFileAsync = promisify(execFile);

const VAULT_MAGIC = Buffer.from('YZK1', 'ascii');
const IV_BYTES = 12;
const TAG_BYTES = 16;
const MAX_AUTH_TRIES = 3;

interface VaultPayload {
  readonly version: 1;
  readonly entries: Record<string, string>;
}

export interface YuzuKeyringOptions {
  readonly dir?: string;
  readonly env?: NodeJS.ProcessEnv;
  /** Allows silent one-time migration from an already-unlocked freedesktop Secret Service. */
  readonly migrateUnlockedLegacy?: boolean;
}

function defaultKeychainDir(env: NodeJS.ProcessEnv = process.env): string {
  const custom = env.YUZU_KEYCHAIN_DIR?.trim();
  if (custom) return custom;
  const dataHome = env.XDG_DATA_HOME?.trim() || join(env.HOME ?? homedir(), '.local/share');
  return join(dataHome, 'yuzuos', 'keychain');
}

function ensurePrivateDir(dir: string): void {
  if (!existsSync(dir)) mkdirSync(dir, { recursive: true, mode: 0o700 });
  try {
    chmodSync(dir, 0o700);
  } catch {
    // Non-POSIX filesystems ignore chmod.
  }
}

function writeAtomicPrivate(path: string, data: Buffer): void {
  ensurePrivateDir(dirname(path));
  const tmp = `${path}.tmp.${randomUUID()}`;
  const fd = openSync(tmp, 'wx', 0o600);
  try {
    writeFileSync(fd, data);
    fsyncSync(fd);
  } finally {
    closeSync(fd);
  }
  try {
    chmodSync(tmp, 0o600);
  } catch {
    // Ignore on non-POSIX filesystems.
  }
  renameSync(tmp, path);
}

function deriveVaultKey(dir: string): Buffer {
  const keyPath = join(dir, 'master.key');
  let raw: Buffer;
  if (existsSync(keyPath)) {
    raw = readFileSync(keyPath);
  } else {
    raw = randomBytes(32);
    writeAtomicPrivate(keyPath, raw);
  }
  let machineId = '';
  for (const candidate of ['/etc/machine-id', '/var/lib/dbus/machine-id']) {
    if (existsSync(candidate)) {
      machineId = readFileSync(candidate, 'utf8').trim();
      break;
    }
  }
  const uid = typeof process.getuid === 'function' ? process.getuid() : userInfo().uid;
  return createHash('sha256')
    .update(`yuzuos:keychain:v1:${uid}:${machineId}:`)
    .update(raw)
    .digest();
}

function readVault(dir: string): VaultPayload {
  const path = join(dir, 'vault.enc');
  if (!existsSync(path)) return { version: 1, entries: {} };
  const blob = readFileSync(path);
  if (blob.length < VAULT_MAGIC.length + IV_BYTES + TAG_BYTES) {
    return { version: 1, entries: {} };
  }
  if (!blob.subarray(0, VAULT_MAGIC.length).equals(VAULT_MAGIC)) {
    return { version: 1, entries: {} };
  }
  const iv = blob.subarray(VAULT_MAGIC.length, VAULT_MAGIC.length + IV_BYTES);
  const tag = blob.subarray(
    VAULT_MAGIC.length + IV_BYTES,
    VAULT_MAGIC.length + IV_BYTES + TAG_BYTES,
  );
  const ciphertext = blob.subarray(VAULT_MAGIC.length + IV_BYTES + TAG_BYTES);
  const decipher = createDecipheriv('aes-256-gcm', deriveVaultKey(dir), iv);
  decipher.setAuthTag(tag);
  const plain = Buffer.concat([decipher.update(ciphertext), decipher.final()]);
  const parsed = JSON.parse(plain.toString('utf8')) as Partial<VaultPayload>;
  return {
    version: 1,
    entries:
      parsed.entries && typeof parsed.entries === 'object' ? { ...parsed.entries } : {},
  };
}

function writeVault(dir: string, payload: VaultPayload): void {
  const iv = randomBytes(IV_BYTES);
  const cipher = createCipheriv('aes-256-gcm', deriveVaultKey(dir), iv);
  const plain = Buffer.from(JSON.stringify(payload), 'utf8');
  const encrypted = Buffer.concat([cipher.update(plain), cipher.final()]);
  const tag = cipher.getAuthTag();
  writeAtomicPrivate(join(dir, 'vault.enc'), Buffer.concat([VAULT_MAGIC, iv, tag, encrypted]));
}

async function withVaultLock<T>(dir: string, fn: () => Promise<T> | T): Promise<T> {
  ensurePrivateDir(dir);
  const lockPath = join(dir, 'vault.lock');
  for (let attempt = 0; attempt < 40; attempt += 1) {
    try {
      const fd = openSync(lockPath, 'wx', 0o600);
      try {
        return await fn();
      } finally {
        closeSync(fd);
        try {
          unlinkSync(lockPath);
        } catch {
          // Ignore unlink race.
        }
      }
    } catch (error) {
      const code = (error as NodeJS.ErrnoException).code;
      if (code !== 'EEXIST') throw error;
      await new Promise((r) => setTimeout(r, 25));
    }
  }
  return fn();
}

let legacyUnlockedCache: { readonly checkedAt: number; readonly unlocked: boolean } | undefined;

/**
 * Checks whether the legacy freedesktop Secret Service default collection is ALREADY unlocked
 * without ever opening GNOME's `gcr-prompter` unlock dialog.
 */
async function isLegacyKeyringAlreadyUnlocked(): Promise<boolean> {
  if (process.platform !== 'linux') return false;
  if (legacyUnlockedCache && Date.now() - legacyUnlockedCache.checkedAt < 60_000) {
    return legacyUnlockedCache.unlocked;
  }
  try {
    const { stdout } = await execFileAsync(
      'busctl',
      [
        '--user',
        'get-property',
        'org.freedesktop.secrets',
        '/org/freedesktop/secrets/aliases/default',
        'org.freedesktop.Secret.Collection',
        'Locked',
      ],
      { timeout: 1200 },
    );
    const unlocked = stdout.trim() === 'b false';
    legacyUnlockedCache = { checkedAt: Date.now(), unlocked };
    return unlocked;
  } catch {
    legacyUnlockedCache = { checkedAt: Date.now(), unlocked: false };
    return false;
  }
}

const entryKey = (service: string, account: string): string => `${service}\0${account}`;

/**
 * Native YuzuOS encrypted keychain (`~/.local/share/yuzuos/keychain/vault.enc`, AES-256-GCM,
 * `0700`/`0600`). Runs silently for privileged YuzuOS shell services without ever triggering
 * GNOME's GTK keyring unlock dialog (`gcr-prompter`).
 */
export function openYuzuKeyring(options: YuzuKeyringOptions = {}): KeyringEntryFactory {
  const dir = options.dir ?? defaultKeychainDir(options.env);
  const allowMigrate = options.migrateUnlockedLegacy ?? false;

  return async (service: string, account: string) => {
    if (!service || !account) throw new Error('Keyring entries need a service and an account.');
    const key = entryKey(service, account);

    return {
      getPassword: async () =>
        withVaultLock(dir, async () => {
          const vault = readVault(dir);
          if (Object.hasOwn(vault.entries, key)) {
            return vault.entries[key] ?? null;
          }
          // One-time silent migration ONLY if the legacy Secret Service is already unlocked.
          if (allowMigrate && (await isLegacyKeyringAlreadyUnlocked())) {
            try {
              const legacy = await createKeyringEntry(service, account);
              const migrated = await legacy.getPassword();
              if (migrated !== null) {
                vault.entries[key] = migrated;
                writeVault(dir, vault);
                return migrated;
              }
            } catch {
              // Never fall back to interactive GNOME dialogs.
            }
          }
          return null;
        }),

      setPassword: async (password: string) =>
        withVaultLock(dir, () => {
          const vault = readVault(dir);
          vault.entries[key] = password;
          writeVault(dir, vault);
        }),

      deleteCredential: async () =>
        withVaultLock(dir, () => {
          const vault = readVault(dir);
          if (!Object.hasOwn(vault.entries, key)) return false;
          delete vault.entries[key];
          writeVault(dir, vault);
          return true;
        }),
    };
  };
}

/** Shared default YuzuOS native keyring entry factory (zero GNOME prompts). */
export const createYuzuKeyringEntry: KeyringEntryFactory = openYuzuKeyring();

/**
 * Prompts the user through YuzuOS's native Liquid Glass system dialog and verifies against PAM
 * (`isOwnPassword`) before sensitive / privileged actions.
 */
export async function requestPrivilegedAuth(options: {
  readonly dialogs: SystemDialogsPort;
  readonly helper: string;
  readonly title: string;
  readonly description: string;
  readonly verify?: (password: string) => Promise<boolean>;
}): Promise<boolean> {
  const check = options.verify ?? ((pwd: string) => isOwnPassword(options.helper, pwd));
  let note = '';
  for (let attempt = 0; attempt < MAX_AUTH_TRIES; attempt += 1) {
    const answer = await options.dialogs.present({
      title: options.title,
      description: [options.description, note].filter(Boolean).join('\n\n'),
      fields: [{ id: 'password', label: 'Password', placeholder: 'Password', kind: 'password' }],
      actions: [
        { id: 'cancel', label: 'Cancel', variant: 'secondary' },
        { id: 'ok', label: 'Authenticate', variant: 'primary' },
      ],
    });
    if (answer.action !== 'ok') return false;
    const pwd = answer.values.password ?? '';
    if (await check(pwd).catch(() => false)) return true;
    note = 'Incorrect password. Try again.';
  }
  return false;
}
