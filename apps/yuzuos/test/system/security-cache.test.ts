/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createValue, type SystemDialogsPort } from '@kgx/desktop';
import type { IpcMessage } from '@kgx/yuzu-host';
import type { Compositor } from '@kgx/spaces';
import { afterEach, describe, expect, it } from 'vitest';
import { openYuzuKeyring, requestPrivilegedAuth } from '../../src/services/access/keyring.js';
import { openLinuxPhotoCache } from '../../src/services/photos/cache.js';
import {
  createDrmContentGuard,
  DRM_PROTECT_TOPIC,
  drmDrawboxFilters,
  redactRgbaForDrm,
} from '../../src/services/privacy/drm-guard.js';

describe('YuzuOS Native Keychain, Encrypted Photo Cache, and DRM Guard', () => {
  const dirs: string[] = [];
  const tempDir = (prefix: string): string => {
    const dir = mkdtempSync(join(tmpdir(), prefix));
    dirs.push(dir);
    return dir;
  };

  afterEach(() => {
    for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
  });

  it('stores secrets encrypted at rest with 0700/0600 permissions and zero plaintext leakage', async () => {
    const dir = tempDir('yuzu-keychain-');
    const keyring = openYuzuKeyring({ dir, migrateUnlockedLegacy: false });
    const entry = await keyring('com.kazumigx.yuzuos', 'apple');
    expect(await entry.getPassword()).toBeNull();

    const secret = 'super-secret-apple-session-token-9999';
    await entry.setPassword(secret);
    expect(await entry.getPassword()).toBe(secret);

    const vaultFile = join(dir, 'vault.enc');
    expect(existsSync(vaultFile)).toBe(true);
    expect(readFileSync(vaultFile).toString('utf8')).not.toContain(secret);
    expect(statSync(dir).mode & 0o777).toBe(0o700);
    expect(statSync(vaultFile).mode & 0o777).toBe(0o600);

    expect(await entry.deleteCredential()).toBe(true);
    expect(await entry.getPassword()).toBeNull();
  });

  it('prompts via YuzuOS native dialog for privileged auth and retries on wrong password', async () => {
    let attempts = 0;
    const dialogs: SystemDialogsPort = {
      state: () => [],
      subscribe: () => () => undefined,
      respond: () => undefined,
      dismiss: () => undefined,
      present: async () => {
        attempts += 1;
        return { action: 'ok', values: { password: attempts === 1 ? 'wrong' : 'correct' } };
      },
    };
    const ok = await requestPrivilegedAuth({
      dialogs,
      helper: '/nonexistent',
      title: 'Unlock',
      description: 'Test',
      verify: async (pwd) => pwd === 'correct',
    });
    expect(ok).toBe(true);
    expect(attempts).toBe(2);
  });

  it('caches photos on disk with LRU eviction and AES-256-GCM encryption for Hidden assets', async () => {
    const keyDir = tempDir('yuzu-photokey-');
    const cacheDir = tempDir('yuzu-photocache-');
    const keyring = openYuzuKeyring({ dir: keyDir, migrateUnlockedLegacy: false });
    const cache = openLinuxPhotoCache({ root: cacheDir, keyring });

    // Index splits plain and hidden records (hidden index is encrypted).
    await cache.writeIndex('icloud', [
      {
        id: 'icloud:visible-1',
        source: 'icloud',
        sourceId: 'visible-1',
        filename: 'SUNSET.JPG',
        mediaType: 'image',
        takenAt: 1000,
        favorite: false,
      },
      {
        id: 'icloud:secret-1',
        source: 'icloud',
        sourceId: 'secret-1',
        filename: 'PRIVATE_DOC_SCAN.JPG',
        mediaType: 'image',
        takenAt: 2000,
        favorite: false,
        hidden: true,
      },
    ]);
    expect(readFileSync(join(cacheDir, 'index-icloud.json'), 'utf8')).not.toContain(
      'PRIVATE_DOC_SCAN',
    );
    expect(readFileSync(join(cacheDir, 'index-icloud-hidden.enc')).toString('utf8')).not.toContain(
      'PRIVATE_DOC_SCAN',
    );
    const loadedIndex = await cache.readIndex('icloud');
    expect(loadedIndex).toHaveLength(2);
    expect(loadedIndex.find((r) => r.sourceId === 'secret-1')?.hidden).toBe(true);

    // Hidden binary payloads are encrypted on disk and decrypted transparently on read.
    const secretBytes = new TextEncoder().encode('TOP_SECRET_JPEG_PIXELS_1234567890');
    await cache.put('thumb', 'icloud:secret-1', secretBytes, 'image/jpeg', true);
    const sealedFiles = readdirSync(join(cacheDir, 'sealed'));
    expect(sealedFiles).toHaveLength(1);
    const rawSealed = readFileSync(join(cacheDir, 'sealed', sealedFiles[0]!));
    expect(rawSealed.toString('utf8')).not.toContain('TOP_SECRET_JPEG_PIXELS');
    const readBack = await cache.get('thumb', 'icloud:secret-1', true);
    expect(readBack?.bytes).toEqual(secretBytes);

    // Transitioning a plain cached photo into Hidden removes the plain file and seals it.
    const plainBytes = new TextEncoder().encode('VISIBLE_TURNED_HIDDEN_PIXELS');
    await cache.put('thumb', 'icloud:visible-1', plainBytes, 'image/jpeg', false);
    expect(readdirSync(join(cacheDir, 'thumbs'))).toHaveLength(1);
    await cache.setHidden('icloud:visible-1', true);
    expect(readdirSync(join(cacheDir, 'thumbs'))).toHaveLength(0);
    expect(readdirSync(join(cacheDir, 'sealed'))).toHaveLength(2);
    expect((await cache.get('thumb', 'icloud:visible-1', true))?.bytes).toEqual(plainBytes);

    // LRU eviction respects configurable maxBytes.
    const big1 = new Uint8Array(600).fill(1);
    const big2 = new Uint8Array(600).fill(2);
    await cache.configure({ mode: 'originals', maxBytes: 1000 });
    await cache.put('original', 'a', big1, 'image/jpeg', false);
    await cache.put('original', 'b', big2, 'image/jpeg', false);
    const stats = await cache.stats();
    expect(stats.totalBytes).toBeLessThanOrEqual(1000);
  });

  it('tracks DRM-protected windows over IPC and redacts their pixels from screenshots and video', () => {
    const listener: { handler?: (payload: IpcMessage) => void } = {};
    const ipc = {
      on: (topic: string, fn: (payload: IpcMessage) => void) => {
        if (topic === DRM_PROTECT_TOPIC) listener.handler = fn;
        return () => {
          delete listener.handler;
        };
      },
    };
    const compState = createValue({
      backend: 'drm' as const,
      windows: [
        {
          id: 1,
          kind: 'wayland' as const,
          appId: 'com.kazumigx.yuzuos.photos',
          x: 10,
          y: 20,
          width: 30,
          height: 20,
          focused: true,
          minimized: false,
          maximized: false,
          fullscreen: false,
          wantsFrame: false,
        },
      ],
    });
    const compositor: Pick<Compositor, 'state' | 'subscribe'> = {
      state: compState.state,
      subscribe: compState.subscribe,
    };

    const guard = createDrmContentGuard(ipc, compositor);
    expect(guard.protectedRects()).toHaveLength(0);

    const appId = 'com.kazumigx.yuzuos.photos';
    listener.handler?.({ from: appId, topic: DRM_PROTECT_TOPIC, data: { appId, protected: true } });
    expect(guard.protectedRects()).toEqual([{ x: 10, y: 20, width: 30, height: 20 }]);
    expect(guard.blocksRect({ x: 10, y: 20, width: 30, height: 20 })).toBe(true);
    expect(guard.blocksRect({ x: 200, y: 200, width: 30, height: 20 })).toBe(false);

    // Screenshot RGBA redaction blacks out inside the protected window and preserves outside.
    const rgba = new Uint8Array(60 * 60 * 4).fill(200);
    redactRgbaForDrm(rgba, 60, 60, 0, 0, 1, guard.protectedRects());
    const inside = (25 * 60 + 15) * 4;
    const outside = (5 * 60 + 5) * 4;
    expect([rgba[inside], rgba[inside + 1], rgba[inside + 2], rgba[inside + 3]]).toEqual([
      0, 0, 0, 255,
    ]);
    expect([rgba[outside], rgba[outside + 1], rgba[outside + 2]]).toEqual([200, 200, 200]);

    const filters = drmDrawboxFilters(guard.protectedRects(), 0, 0, 1, 60, 60);
    expect(filters).toEqual(['drawbox=x=10:y=20:w=30:h=20:color=black:t=fill']);

    guard.stop();
  });
});
