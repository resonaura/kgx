/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { createCipheriv, createDecipheriv, createHash, randomBytes, randomUUID } from 'node:crypto';
import {
  chmodSync,
  existsSync,
  mkdirSync,
  readFileSync,
  renameSync,
  unlinkSync,
  writeFileSync,
} from 'node:fs';
import { chmod, readFile, rename, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import {
  DEFAULT_PHOTO_CACHE_CONFIG,
  type PhotoCacheConfig,
  type PhotoCacheStats,
  type PhotoRecord,
} from '@kgx/desktop/programs';
import type { KeyringEntryFactory } from '@kgx/platform-desktop';
import { createYuzuKeyringEntry } from '../access/keyring.js';
import { currentHead, readSnapshot, type LinuxPhotoCache } from './index.js';

const MAGIC = Buffer.from('YZP1', 'ascii');
const IV_BYTES = 12;
const TAG_BYTES = 16;

interface CacheEntryMeta {
  readonly kind: 'thumb' | 'original';
  readonly key: string;
  readonly mime: string;
  readonly size: number;
  readonly hidden: boolean;
  readonly file: string;
  lastAccess: number;
}

interface CacheManifest {
  config: PhotoCacheConfig;
  entries: Record<string, CacheEntryMeta>;
}

const slotId = (kind: 'thumb' | 'original', key: string): string => `${kind}:${key}`;
const hashKey = (kind: 'thumb' | 'original', key: string): string =>
  createHash('sha256').update(`${kind}\0${key}`).digest('hex');

function ensureDir(dir: string): void {
  if (!existsSync(dir)) mkdirSync(dir, { recursive: true, mode: 0o700 });
  try {
    chmodSync(dir, 0o700);
  } catch {
    // Ignore on non-POSIX.
  }
}

function writePrivateAtomicSync(path: string, bytes: Uint8Array): void {
  ensureDir(dirname(path));
  const tmp = `${path}.tmp.${randomUUID()}`;
  writeFileSync(tmp, bytes, { mode: 0o600 });
  try {
    chmodSync(tmp, 0o600);
  } catch {
    // Ignore on non-POSIX.
  }
  renameSync(tmp, path);
}

async function writePrivateAtomic(path: string, bytes: Uint8Array): Promise<void> {
  ensureDir(dirname(path));
  const tmp = `${path}.tmp.${randomUUID()}`;
  await writeFile(tmp, bytes, { mode: 0o600 });
  await chmod(tmp, 0o600).catch(() => undefined);
  await rename(tmp, path);
}

/** Overwrites a file with zeros before unlinking so plain hidden copies leave no residue. */
function shredAndRemove(path: string): void {
  if (!existsSync(path)) return;
  try {
    const size = readFileSync(path).length;
    if (size > 0) writeFileSync(path, Buffer.alloc(Math.min(size, 4 * 1024 * 1024)));
  } catch {
    // Best-effort overwrite before unlink.
  }
  try {
    unlinkSync(path);
  } catch {
    // Ignore missing file.
  }
}

function encryptPayload(key: Buffer, plain: Uint8Array): Buffer {
  const iv = randomBytes(IV_BYTES);
  const cipher = createCipheriv('aes-256-gcm', key, iv);
  const encrypted = Buffer.concat([cipher.update(plain), cipher.final()]);
  const tag = cipher.getAuthTag();
  return Buffer.concat([MAGIC, iv, tag, encrypted]);
}

function decryptPayload(key: Buffer, blob: Buffer): Uint8Array | null {
  if (blob.length < MAGIC.length + IV_BYTES + TAG_BYTES) return null;
  if (!blob.subarray(0, MAGIC.length).equals(MAGIC)) return null;
  const iv = blob.subarray(MAGIC.length, MAGIC.length + IV_BYTES);
  const tag = blob.subarray(MAGIC.length + IV_BYTES, MAGIC.length + IV_BYTES + TAG_BYTES);
  const body = blob.subarray(MAGIC.length + IV_BYTES + TAG_BYTES);
  try {
    const decipher = createDecipheriv('aes-256-gcm', key, iv);
    decipher.setAuthTag(tag);
    const out = Buffer.concat([decipher.update(body), decipher.final()]);
    return new Uint8Array(out.buffer, out.byteOffset, out.byteLength);
  } catch {
    return null;
  }
}

export interface LinuxPhotoCacheOptions {
  readonly root: string;
  readonly keyring?: KeyringEntryFactory;
}

/**
 * Persistent Linux LRU disk cache for Photos (`$XDG_CACHE_HOME/yuzuos/photos`) with configurable
 * size budget and mandatory AES-256-GCM encryption for all Hidden thumbnails, originals, and
 * hidden index records. The encryption key lives exclusively in the user's YuzuOS Keychain.
 */
export function openLinuxPhotoCache(options: LinuxPhotoCacheOptions): LinuxPhotoCache {
  const root = options.root;
  const keyring = options.keyring ?? createYuzuKeyringEntry;
  const manifestPath = join(root, 'manifest.json');
  const thumbsDir = join(root, 'thumbs');
  const originalsDir = join(root, 'originals');
  const sealedDir = join(root, 'sealed');

  let cachedKey: Promise<Buffer> | undefined;
  const hiddenKey = (): Promise<Buffer> => {
    cachedKey ??= (async () => {
      const entry = await keyring('com.kazumigx.yuzuos', 'photos-hidden-cache-key');
      const existing = await entry.getPassword();
      if (existing && /^[0-9a-f]{64}$/i.test(existing)) {
        return Buffer.from(existing, 'hex');
      }
      const fresh = randomBytes(32);
      await entry.setPassword(fresh.toString('hex'));
      return fresh;
    })();
    return cachedKey;
  };

  let manifest: CacheManifest = (() => {
    ensureDir(root);
    if (!existsSync(manifestPath)) {
      return { config: { ...DEFAULT_PHOTO_CACHE_CONFIG }, entries: {} };
    }
    try {
      const raw = JSON.parse(readFileSync(manifestPath, 'utf8')) as Partial<CacheManifest>;
      const mode = raw.config?.mode === 'originals' ? 'originals' : 'optimize';
      const maxBytes =
        typeof raw.config?.maxBytes === 'number' && raw.config.maxBytes >= 0
          ? raw.config.maxBytes
          : DEFAULT_PHOTO_CACHE_CONFIG.maxBytes;
      return {
        config: { mode, maxBytes },
        entries: raw.entries && typeof raw.entries === 'object' ? { ...raw.entries } : {},
      };
    } catch {
      return { config: { ...DEFAULT_PHOTO_CACHE_CONFIG }, entries: {} };
    }
  })();

  let manifestDirty = false;
  let manifestTimer: ReturnType<typeof setTimeout> | undefined;

  const flushManifestNow = (): void => {
    if (manifestTimer !== undefined) {
      clearTimeout(manifestTimer);
      manifestTimer = undefined;
    }
    if (!manifestDirty) return;
    manifestDirty = false;
    try {
      writePrivateAtomicSync(manifestPath, Buffer.from(JSON.stringify(manifest), 'utf8'));
    } catch {
      // Ignore transient flush failure on exit.
    }
  };

  const saveManifest = (immediate = false): void => {
    manifestDirty = true;
    if (immediate) {
      flushManifestNow();
      return;
    }
    if (manifestTimer !== undefined) return;
    manifestTimer = setTimeout(() => {
      manifestTimer = undefined;
      if (!manifestDirty) return;
      manifestDirty = false;
      void writePrivateAtomic(manifestPath, Buffer.from(JSON.stringify(manifest), 'utf8')).catch(
        () => undefined,
      );
    }, 2500);
    if (typeof manifestTimer === 'object' && 'unref' in manifestTimer) manifestTimer.unref();
  };

  process.once('beforeExit', flushManifestNow);

  const computeStats = (): PhotoCacheStats => {
    let totalBytes = 0;
    let encryptedBytes = 0;
    let thumbCount = 0;
    let originalCount = 0;
    let encryptedCount = 0;
    for (const meta of Object.values(manifest.entries)) {
      totalBytes += meta.size;
      if (meta.kind === 'thumb') thumbCount += 1;
      else originalCount += 1;
      if (meta.hidden) {
        encryptedBytes += meta.size;
        encryptedCount += 1;
      }
    }
    return {
      totalBytes,
      encryptedBytes,
      thumbCount,
      originalCount,
      encryptedCount,
      config: { ...manifest.config },
    };
  };

  const enforceBudget = (keepSlot?: string): void => {
    const budget = manifest.config.maxBytes;
    if (budget <= 0) return;
    let total = 0;
    for (const meta of Object.values(manifest.entries)) total += meta.size;
    if (total <= budget) return;

    // Evict oldest originals first, then oldest thumbnails.
    const ordered = Object.entries(manifest.entries)
      .filter(([id]) => id !== keepSlot)
      .toSorted(([, a], [, b]) => {
        if (a.kind !== b.kind) return a.kind === 'original' ? -1 : 1;
        return a.lastAccess - b.lastAccess;
      });

    for (const [id, meta] of ordered) {
      if (total <= budget) break;
      const fullPath = join(root, meta.file);
      if (meta.hidden) shredAndRemove(fullPath);
      else if (existsSync(fullPath)) {
        try {
          unlinkSync(fullPath);
        } catch {
          // Ignore race.
        }
      }
      total -= meta.size;
      delete manifest.entries[id];
    }
  };

  const relFile = (kind: 'thumb' | 'original', key: string, hidden: boolean): string => {
    const h = hashKey(kind, key);
    if (hidden) return join('sealed', `${h}.enc`);
    return join(kind === 'thumb' ? 'thumbs' : 'originals', `${h}.bin`);
  };

  let coverage: number | 'complete' | undefined;
  const parsePlainIndex = (source: 'icloud' | 'immich', text: string): PhotoRecord[] => {
    const snapshot = readSnapshot(source, text);
    if (source === 'icloud') coverage = snapshot.coverage;
    return snapshot.rows;
  };
  const headPath = (source: 'icloud' | 'immich'): string => join(root, `index-${source}-head.json`);
  const writeHeadSnapshot = async (
    source: 'icloud' | 'immich',
    plain: readonly PhotoRecord[],
    next?: number | 'complete',
  ): Promise<void> => {
    const newest = plain.toSorted((a, b) => b.takenAt - a.takenAt).slice(0, 300);
    const payload = source === 'icloud' && next !== undefined ? { coverage: next, items: newest } : newest;
    await writePrivateAtomic(headPath(source), Buffer.from(JSON.stringify(payload))).catch(() => undefined);
  };
  return {
    iCloudCoverage: () => coverage,
    readIndexSync(source) {
      // Only synchronously hydrate the tiny ~300-photo head snapshot (~300 KB, ~2ms) so opening
      // Photos with 40,000+ photos renders immediately without blocking frame 0 on a 57 MB parse.
      const fastPath = headPath(source);
      if (!existsSync(fastPath)) return [];
      try {
        return parsePlainIndex(source, readFileSync(fastPath, 'utf8'));
      } catch {
        return [];
      }
    },
    peekPath(kind, key, hidden) {
      if (hidden) return null;
      const meta = manifest.entries[slotId(kind, key)];
      if (!meta || meta.hidden) return null;
      const fullPath = join(root, meta.file);
      if (!existsSync(fullPath)) return null;
      meta.lastAccess = Date.now();
      return fullPath;
    },
    async readIndex(source, scope = 'full') {
      if (source === 'icloud') coverage = undefined;
      const main = join(root, `index-${source}.json`);
      const recent = scope === 'recent';
      if (recent && !(await currentHead(main, headPath(source)))) return [];
      const plainPath = recent ? headPath(source) : main;
      const hiddenPath = join(root, `index-${source}-hidden.enc`);
      const out: PhotoRecord[] = [];
      if (existsSync(plainPath)) {
        try {
          const parsed = parsePlainIndex(source, await readFile(plainPath, 'utf8'));
          for (const row of parsed) out.push(row);
          if (!recent && parsed.length > 0 && !existsSync(headPath(source))) {
            void writeHeadSnapshot(source, parsed, source === 'icloud' ? coverage : undefined);
          }
        } catch {
          if (recent) return [];
          // Ignore corrupt index; sync will rebuild.
        }
      }
      if (existsSync(hiddenPath)) {
        try {
          const key = await hiddenKey();
          const dec = decryptPayload(key, await readFile(hiddenPath));
          if (dec) {
            const parsed = JSON.parse(Buffer.from(dec).toString('utf8')) as unknown;
            if (Array.isArray(parsed)) out.push(...(parsed as PhotoRecord[]));
          }
        } catch {
          // Ignore undecryptable hidden index.
        }
      }
      return out;
    },

    async writeIndex(source, records, next) {
      const plain = records.filter((r) => !r.hidden);
      const hidden = records.filter((r) => r.hidden);
      const index = source === 'icloud' && next !== undefined ? { coverage: next, items: plain } : plain;
      await writePrivateAtomic(join(root, `index-${source}.json`), Buffer.from(JSON.stringify(index)));
      if (source === 'icloud') coverage = next;
      await writeHeadSnapshot(source, plain, source === 'icloud' ? next : undefined);
      const hiddenPath = join(root, `index-${source}-hidden.enc`);
      if (hidden.length > 0) {
        const key = await hiddenKey();
        await writePrivateAtomic(hiddenPath, encryptPayload(key, Buffer.from(JSON.stringify(hidden))));
      } else if (existsSync(hiddenPath)) {
        shredAndRemove(hiddenPath);
      }
    },

    async get(kind, key, hidden) {
      const id = slotId(kind, key);
      const meta = manifest.entries[id];
      if (!meta) return null;
      const fullPath = join(root, meta.file);
      if (!existsSync(fullPath)) {
        delete manifest.entries[id];
        saveManifest();
        return null;
      }
      try {
        const raw = await readFile(fullPath);
        let bytes: Uint8Array | null;
        if (meta.hidden) {
          bytes = decryptPayload(await hiddenKey(), raw);
        } else {
          bytes = new Uint8Array(raw.buffer, raw.byteOffset, raw.byteLength);
        }
        if (!bytes) return null;
        // If asset became hidden while an unencrypted entry existed, immediately re-seal it.
        if (hidden && !meta.hidden) {
          await this.put(kind, key, bytes, meta.mime, true);
        } else {
          meta.lastAccess = Date.now();
        }
        return { bytes, mime: meta.mime };
      } catch {
        return null;
      }
    },

    async put(kind, key, bytes, mime, hidden) {
      // In 'optimize' mode, respect tight budgets by skipping huge single originals over 35% of budget.
      if (
        kind === 'original' &&
        manifest.config.mode === 'optimize' &&
        manifest.config.maxBytes > 0 &&
        bytes.byteLength > manifest.config.maxBytes * 0.35
      ) {
        return;
      }
      const id = slotId(kind, key);
      const prev = manifest.entries[id];
      const nextRel = relFile(kind, key, hidden);
      const nextPath = join(root, nextRel);
      ensureDir(hidden ? sealedDir : kind === 'thumb' ? thumbsDir : originalsDir);

      const stored = hidden ? encryptPayload(await hiddenKey(), bytes) : bytes;
      await writePrivateAtomic(nextPath, stored);

      if (prev && prev.file !== nextRel) {
        shredAndRemove(join(root, prev.file));
      }
      manifest.entries[id] = {
        kind,
        key,
        mime,
        size: stored.byteLength,
        hidden,
        file: nextRel,
        lastAccess: Date.now(),
      };
      enforceBudget(id);
      saveManifest();
    },

    async setHidden(key, hidden) {
      for (const kind of ['thumb', 'original'] as const) {
        const id = slotId(kind, key);
        const meta = manifest.entries[id];
        if (!meta || meta.hidden === hidden) continue;
        const oldPath = join(root, meta.file);
        if (!existsSync(oldPath)) {
          delete manifest.entries[id];
          continue;
        }
        const raw = await readFile(oldPath);
        const plain = meta.hidden
          ? decryptPayload(await hiddenKey(), raw)
          : new Uint8Array(raw.buffer, raw.byteOffset, raw.byteLength);
        shredAndRemove(oldPath);
        delete manifest.entries[id];
        if (plain) {
          await this.put(kind, key, plain, meta.mime, hidden);
        }
      }
      saveManifest(true);
    },

    async stats() {
      return computeStats();
    },

    async configure(patch) {
      manifest.config = {
        mode: patch.mode ?? manifest.config.mode,
        maxBytes:
          patch.maxBytes !== undefined && patch.maxBytes >= 0
            ? patch.maxBytes
            : manifest.config.maxBytes,
      };
      enforceBudget();
      saveManifest(true);
      return computeStats();
    },

    async clear(scope = 'all') {
      for (const [id, meta] of Object.entries(manifest.entries)) {
        const hit =
          scope === 'all' ||
          (scope === 'originals' && meta.kind === 'original') ||
          (scope === 'hidden' && meta.hidden);
        if (!hit) continue;
        const fullPath = join(root, meta.file);
        if (meta.hidden) shredAndRemove(fullPath);
        else if (existsSync(fullPath)) {
          try {
            unlinkSync(fullPath);
          } catch {
            // Ignore race.
          }
        }
        delete manifest.entries[id];
      }
      saveManifest(true);
      return computeStats();
    },
  };
}
