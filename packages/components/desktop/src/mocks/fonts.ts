/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { DEFAULT_FONT_ROLES, type FontRoles } from '../core/fonts.js';
import type { StorePort } from '../core/ports.js';
import { createValue } from '../core/value.js';
import {
  BUNDLED_FONT_FAMILIES,
  fontIdOf,
  parseFontMetadata,
  type FontFamilyRecord,
  type FontsHost,
  type FontsState,
  type GoogleFontCatalogItem,
  type InstalledFontFile,
} from '../programs/fonts/index.js';

interface StoredFontBlob {
  readonly id: string;
  readonly record: FontFamilyRecord;
  readonly bytes: ArrayBuffer;
}

const DB_NAME = 'kgx.desktop.fonts.v1';
const STORE_NAME = 'fonts';

function openFontsDb(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === 'undefined') return Promise.resolve(null);
  return new Promise((resolve) => {
    try {
      const req = indexedDB.open(DB_NAME, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          db.createObjectStore(STORE_NAME, { keyPath: 'id' });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

async function readAllBlobs(): Promise<readonly StoredFontBlob[]> {
  const db = await openFontsDb();
  if (!db) return [];
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const req = tx.objectStore(STORE_NAME).getAll();
      req.onsuccess = () => resolve((req.result as StoredFontBlob[]) ?? []);
      req.onerror = () => resolve([]);
    } catch {
      resolve([]);
    }
  });
}

async function putBlob(entry: StoredFontBlob): Promise<void> {
  const db = await openFontsDb();
  if (!db) return;
  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).put(entry);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}

async function deleteBlob(id: string): Promise<void> {
  const db = await openFontsDb();
  if (!db) return;
  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).delete(id);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}

async function registerBrowserFace(family: string, bytes: Uint8Array): Promise<void> {
  if (typeof FontFace === 'undefined' || typeof document === 'undefined' || !document.fonts) {
    return;
  }
  const buffer = bytes.slice().buffer;
  const face = new FontFace(family, buffer);
  await face.load();
  document.fonts.add(face);
}

function injectGoogleCss(googleSpec: string): void {
  if (typeof document === 'undefined') return;
  const id = `kgx-gfont-${googleSpec.replace(/[^a-z0-9]/gi, '_')}`;
  if (document.getElementById(id)) return;
  const link = document.createElement('link');
  link.id = id;
  link.rel = 'stylesheet';
  link.href = `https://fonts.googleapis.com/css2?family=${googleSpec}&display=swap`;
  document.head.append(link);
}

function chooseFontFiles(emoji = false): Promise<readonly InstalledFontFile[]> {
  if (typeof document === 'undefined') return Promise.resolve([]);
  return new Promise((resolve) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.multiple = true;
    input.accept = '.ttf,.otf,.ttc,.woff2,.woff,font/ttf,font/otf,font/woff2,font/collection';
    input.addEventListener('change', () => {
      const files = [...(input.files ?? [])];
      void Promise.all(
        files.map(async (file) => ({
          name: file.name,
          bytes: new Uint8Array(await file.arrayBuffer()),
          asEmoji: emoji,
        })),
      ).then(resolve, () => resolve([]));
    });
    input.addEventListener('cancel', () => resolve([]));
    input.click();
  });
}

interface SavedMeta {
  readonly roles?: Partial<FontRoles>;
  readonly google?: readonly FontFamilyRecord[];
  readonly disabled?: readonly string[];
}

export interface PageFontsOptions {
  readonly store?: StorePort;
  readonly initialRoles?: FontRoles;
  readonly onRolesChange?: (roles: FontRoles) => void;
  /** Optional hook to also register font bytes in the KGX WASM / Native engine. */
  readonly onRegisterBytes?: (bytes: Uint8Array) => void;
  /** Optional custom file picker (e.g. unified YuzuOS VFS file dialog). */
  readonly pickFiles?: FontsHost['pickFiles'];
  readonly copy?: (text: string) => void;
}

/** Browser/Studio `FontsHost`: bundled system fonts + IndexedDB user fonts + Google Fonts. */
export function createPageFontsHost(options: PageFontsOptions = {}): FontsHost {
  const saved: SavedMeta = (() => {
    const raw = options.store?.load();
    if (!raw) return {};
    try {
      return JSON.parse(raw) as SavedMeta;
    } catch {
      return {};
    }
  })();

  const roles: FontRoles = {
    ui: saved.roles?.ui || options.initialRoles?.ui || DEFAULT_FONT_ROLES.ui,
    mono: saved.roles?.mono || options.initialRoles?.mono || DEFAULT_FONT_ROLES.mono,
    emoji: saved.roles?.emoji || options.initialRoles?.emoji || DEFAULT_FONT_ROLES.emoji,
  };
  const disabledSet = new Set(saved.disabled ?? []);
  const googleSaved = saved.google ?? [];
  for (const g of googleSaved) {
    if (g.path) injectGoogleCss(g.path);
  }

  const state = createValue<FontsState>({
    families: [
      ...BUNDLED_FONT_FAMILIES.map((f) => ({ ...f, enabled: !disabledSet.has(f.id) })),
      ...googleSaved.map((f) => ({ ...f, enabled: !disabledSet.has(f.id) })),
    ],
    roles,
    busy: false,
  });

  const persistMeta = (): void => {
    const cur = state.state();
    const payload: SavedMeta = {
      roles: cur.roles,
      google: cur.families.filter((f) => f.source === 'google'),
      disabled: cur.families.filter((f) => !f.enabled).map((f) => f.id),
    };
    options.store?.save(JSON.stringify(payload));
  };

  // Hydrate persisted user-installed binary font files from IndexedDB on startup.
  void readAllBlobs().then(async (blobs) => {
    if (blobs.length === 0) return;
    const restored: FontFamilyRecord[] = [];
    for (const blob of blobs) {
      const bytes = new Uint8Array(blob.bytes);
      try {
        await registerBrowserFace(blob.record.family, bytes);
      } catch {
        // Keep record listed even if a particular browser declines a platform-specific table.
      }
      try {
        options.onRegisterBytes?.(bytes);
      } catch {
        // Non-Latin / emoji fonts may be skipped by older WASM builds; DOM still uses them.
      }
      restored.push({ ...blob.record, enabled: !disabledSet.has(blob.record.id) });
    }
    state.set((prev) => {
      const ids = new Set(prev.families.map((f) => f.id));
      return {
        ...prev,
        families: [...prev.families, ...restored.filter((r) => !ids.has(r.id))],
      };
    });
  });

  return {
    state: state.state,
    subscribe: state.subscribe,
    copy: options.copy,
    pickFiles: options.pickFiles ?? ((opts) => chooseFontFiles(opts?.emoji === true)),
    installFile: async ({ name, bytes, asEmoji }) => {
      state.set((prev) => ({ ...prev, busy: true }));
      try {
        const meta = parseFontMetadata(bytes, name);
        const isEmoji = asEmoji === true || meta.isColorEmoji;
        const id = `user-${fontIdOf(meta.family)}-${Date.now().toString(36)}`;
        const record: FontFamilyRecord = {
          id,
          family: meta.family,
          category: isEmoji ? 'emoji' : /mono|code/i.test(meta.family) ? 'mono' : 'sans',
          source: 'user',
          designer: meta.designer,
          license: meta.license,
          version: meta.version,
          scripts: isEmoji ? ['Emoji'] : ['Latin', 'Cyrillic'],
          faces: [
            {
              weight: 400,
              style: 'normal',
              label: meta.subfamily || 'Regular',
              file: name,
              sizeBytes: bytes.byteLength,
            },
          ],
          enabled: true,
          isEmoji,
          isVariable: meta.isVariable,
          tables: meta.tables,
          path: `IndexedDB://${name}`,
        };

        try {
          await registerBrowserFace(record.family, bytes);
        } catch {
          // Some browsers cannot parse macOS-only sbix TTC directly; keep installed metadata cleanly.
        }
        try {
          options.onRegisterBytes?.(bytes);
        } catch {
          // Optional engine registration.
        }

        await putBlob({ id, record, bytes: bytes.slice().buffer });
        state.set((prev) => ({
          ...prev,
          busy: false,
          families: [record, ...prev.families.filter((f) => f.id !== id)],
        }));
        persistMeta();
        return record;
      } catch (err) {
        state.set((prev) => ({ ...prev, busy: false }));
        throw err;
      }
    },
    installGoogleFont: async (item: GoogleFontCatalogItem) => {
      state.set((prev) => ({ ...prev, busy: true }));
      try {
        injectGoogleCss(item.googleSpec);
        const id = `google-${fontIdOf(item.family)}`;
        const record: FontFamilyRecord = {
          id,
          family: item.family,
          category: item.category,
          source: 'google',
          designer: item.designer,
          license: item.license,
          scripts: item.scripts,
          faces: item.weights.map((weight) => ({
            weight,
            style: 'normal',
            label: `${weight}`,
          })),
          enabled: true,
          isEmoji: item.category === 'emoji',
          path: item.googleSpec,
        };
        state.set((prev) => ({
          ...prev,
          busy: false,
          families: [record, ...prev.families.filter((f) => f.id !== id)],
        }));
        persistMeta();
        return record;
      } catch (err) {
        state.set((prev) => ({ ...prev, busy: false }));
        throw err;
      }
    },
    uninstall: async (id) => {
      await deleteBlob(id);
      state.set((prev) => {
        const target = prev.families.find((f) => f.id === id);
        const nextFamilies = prev.families.filter((f) => f.id !== id);
        const nextRoles: FontRoles = {
          ui: target && prev.roles.ui === target.family ? DEFAULT_FONT_ROLES.ui : prev.roles.ui,
          mono:
            target && prev.roles.mono === target.family ? DEFAULT_FONT_ROLES.mono : prev.roles.mono,
          emoji:
            target && prev.roles.emoji === target.family
              ? DEFAULT_FONT_ROLES.emoji
              : prev.roles.emoji,
        };
        if (nextRoles !== prev.roles) options.onRolesChange?.(nextRoles);
        return { ...prev, families: nextFamilies, roles: nextRoles };
      });
      persistMeta();
    },
    setEnabled: async (id, enabled) => {
      if (enabled) disabledSet.delete(id);
      else disabledSet.add(id);
      state.set((prev) => ({
        ...prev,
        families: prev.families.map((f) => (f.id === id ? { ...f, enabled } : f)),
      }));
      persistMeta();
    },
    setRole: async (role, family) => {
      let nextRoles = state.state().roles;
      state.set((prev) => {
        nextRoles = { ...prev.roles, [role]: family };
        return { ...prev, roles: nextRoles };
      });
      persistMeta();
      options.onRolesChange?.(nextRoles);
    },
    resetDefaults: async () => {
      state.set((prev) => ({ ...prev, roles: DEFAULT_FONT_ROLES }));
      persistMeta();
      options.onRolesChange?.(DEFAULT_FONT_ROLES);
    },
  };
}
