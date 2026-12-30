/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { pageApple } from './guests/apple.js';
import type { DesktopShell } from '../core/shell.js';
import { readSavedShell } from '../core/calm.js';
import { readWishes } from '../core/wishes.js';
import type { TimeLocale } from '../locale/state.js';
import type { StorePort } from '../core/ports.js';
import type { LockScreenController } from '../lock/controller.js';
import type { CustomWallpaperRecord } from '../core/wallpapers.js';
import type { CalculatorHost } from '../programs/calculator/index.js';
import type { CalendarHost } from '../programs/calendar/index.js';
import {
  EDITOR_ACCEPT,
  type EditorDisk,
  type EditorHost,
  type OpenedDocumentFile,
} from '../programs/editor/index.js';
import type { WallpaperHostPort } from '../programs/host.js';
import type { ImportedFile } from '../programs/media/types.js';
import type { PhotosSessionOptions } from '../programs/photos/index.js';
import { dataBytes, textData, type NotesHost, type OpenedFile } from '../programs/notes/index.js';

const read = (file: File): Promise<OpenedFile> =>
  new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.addEventListener('error', () => reject(reader.error ?? new Error(file.name)));
    reader.addEventListener('load', () => {
      const { name, size, type } = file;
      const mime = type || 'application/octet-stream';
      resolve({ name, size, mime, data: String(reader.result) });
    });
    reader.readAsDataURL(file);
  });

function pick(accept: string): Promise<readonly File[]> {
  return new Promise((resolve) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.multiple = true;
    input.accept = accept;
    input.addEventListener('cancel', () => resolve([]));
    input.addEventListener('change', () => resolve([...(input.files ?? [])]));
    input.click();
  });
}
const choose = async (what: 'text' | 'any'): Promise<readonly OpenedFile[]> =>
  Promise.all(
    (await pick(what === 'text' ? '.md,.markdown,.txt,text/markdown,text/plain' : '')).map(read),
  );

function save(name: string, data: string): Promise<void> {
  const mime = /^data:([^;,]+)/.exec(data)?.[1] ?? 'application/octet-stream';
  const url = URL.createObjectURL(new Blob([dataBytes(data)], { type: mime }));
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
  return Promise.resolve();
}

/** Prints a page of its own, which can run nothing. */
function print(html: string): void {
  const frame = document.createElement('iframe');
  frame.setAttribute('sandbox', 'allow-same-origin allow-modals');
  frame.style.cssText = 'position:fixed;width:0;height:0;border:0;visibility:hidden';
  frame.srcdoc = html;
  frame.addEventListener('load', () => {
    const target = frame.contentWindow;
    if (!target) return;
    target.addEventListener('afterprint', () => frame.remove());
    target.focus();
    target.print();
  });
  document.body.append(frame);
}

const openLink = (url: string): void => void window.open(url, '_blank', 'noopener,noreferrer');

/** Files, the clipboard and links through the browser that the page is in. */
export const createPageHost = (): NotesHost => ({
  open: choose,
  save,
  copy: (text) => {
    navigator.clipboard?.writeText(text).catch((error: unknown) => {
      console.warn('The browser did not take the copied text.', error);
    });
  },
  openLink,
  print,
});

/** The clipboard of the browser. It asks the person before it is read. */
export const createPageClipboard = (): Pick<CalculatorHost, 'copy' | 'paste'> => ({
  copy: (text) => createPageHost().copy(text),
  paste: async () => {
    try {
      return await navigator.clipboard.readText();
    } catch {
      // The person did not allow it, or there is no text.
      return null;
    }
  },
});

/** Calendar files and links in the same way. */
/** A place opens in the maps of the desktop, and anything else in the browser. */
export const openLinkFrom =
  (shell: () => DesktopShell | null) =>
  (url: string): void =>
    url.startsWith('geo:') ? shell()?.openWith('maps', [url]) : openLink(url);

export const createPageCalendar = (): CalendarHost => ({
  open: async () =>
    Promise.all(
      (await pick('.ics,text/calendar')).map(async (file) => ({
        name: file.name,
        text: await file.text(),
      })),
    ),
  save: (name, text) => save(name, textData(text, 'text/calendar')),
  openLink,
});

const readBytes = (file: File): Promise<OpenedDocumentFile> =>
  new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.addEventListener('error', () => reject(reader.error ?? new Error(file.name)));
    reader.addEventListener('load', () => {
      const buf =
        reader.result instanceof ArrayBuffer ? new Uint8Array(reader.result) : new Uint8Array(0);
      resolve({
        name: file.name,
        mime: file.type || 'application/octet-stream',
        bytes: buf,
      });
    });
    reader.readAsArrayBuffer(file);
  });

function chooseDocuments(): Promise<readonly OpenedDocumentFile[]> {
  return new Promise((resolve, reject) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.multiple = true;
    input.accept = EDITOR_ACCEPT;
    input.addEventListener('cancel', () => resolve([]));
    input.addEventListener('change', () => {
      Promise.all([...(input.files ?? [])].map(readBytes)).then(resolve, reject);
    });
    input.click();
  });
}

async function saveBytes(name: string, bytes: Uint8Array, mime: string): Promise<void> {
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  const url = URL.createObjectURL(new Blob([copy], { type: mime }));
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

/** Browser host adapter for YuzuOS Editor (open/save binary documents, clipboard, print, optional disk). */
export const createPageEditorHost = (disk?: EditorDisk): EditorHost => ({
  open: chooseDocuments,
  save: async (name, bytes, mime) => {
    await saveBytes(name, bytes, mime);
    return {};
  },
  copy: (text) => {
    navigator.clipboard?.writeText(text).catch((error: unknown) => {
      console.warn('The browser did not take the copied text.', error);
    });
  },
  openLink: (url) => void window.open(url, '_blank', 'noopener,noreferrer'),
  print,
  ...(disk ? { disk } : {}),
});

/** Browser file picker for images, videos, PDFs, and text documents in Viewer. */
export function chooseMediaFiles(): Promise<readonly ImportedFile[]> {
  if (typeof document === 'undefined') return Promise.resolve([]);
  return new Promise((resolve, reject) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.multiple = true;
    input.accept = 'image/*,video/*,.pdf,.txt,.md,.json';
    input.addEventListener('cancel', () => resolve([]));
    input.addEventListener('change', () => {
      Promise.all([...(input.files ?? [])].map(readBytes)).then(
        (files) => resolve(files.map(({ name, bytes }) => ({ name, bytes }))),
        reject,
      );
    });
    input.click();
  });
}

/** Downloads binary bytes from the browser (used by Viewer Export). */
export const saveMediaBytes = saveBytes;

function bytesToDataUrl(bytes: Uint8Array, mime: string): string {
  let binary = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return `data:${mime};base64,${btoa(binary)}`;
}

function imageMimeOf(name: string): string {
  const lower = name.toLowerCase();
  if (lower.endsWith('.png')) return 'image/png';
  if (lower.endsWith('.webp')) return 'image/webp';
  if (lower.endsWith('.avif')) return 'image/avif';
  if (lower.endsWith('.gif')) return 'image/gif';
  if (lower.endsWith('.svg')) return 'image/svg+xml';
  return 'image/jpeg';
}

/** Decodes raw image bytes (from VFS or host) into a `CustomWallpaperRecord` with thumbnail & tints. */
export async function decodeWallpaperBytes(
  name: string,
  bytes: Uint8Array,
  diskPath?: string,
): Promise<CustomWallpaperRecord> {
  const dataUrl = bytesToDataUrl(bytes, imageMimeOf(name));
  const label = name.replace(/\.[^.]+$/, '') || 'Custom Photo';
  const id = `user-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
  let src = dataUrl;
  let thumb: string | undefined;
  let tint: readonly [number, number, number] = [122, 148, 188];
  let darkTint: readonly [number, number, number] = [48, 62, 92];
  let topLuminance = 128;

  if (typeof Image !== 'undefined' && typeof document !== 'undefined') {
    try {
      const img = await new Promise<HTMLImageElement>((resolve, reject) => {
        const el = new Image();
        el.onload = () => resolve(el);
        el.onerror = () => reject(new Error('Failed to decode image'));
        el.src = dataUrl;
      });
      const scale = Math.min(1, 1920 / Math.max(1, img.naturalWidth));
      const fullCanvas = document.createElement('canvas');
      fullCanvas.width = Math.max(1, Math.round(img.naturalWidth * scale));
      fullCanvas.height = Math.max(1, Math.round(img.naturalHeight * scale));
      const fctx = fullCanvas.getContext('2d');
      if (fctx) {
        fctx.drawImage(img, 0, 0, fullCanvas.width, fullCanvas.height);
        src = fullCanvas.toDataURL('image/webp', 0.88);
      }

      const thumbCanvas = document.createElement('canvas');
      thumbCanvas.width = 320;
      thumbCanvas.height = Math.max(
        1,
        Math.round((320 * img.naturalHeight) / Math.max(1, img.naturalWidth)),
      );
      const tctx = thumbCanvas.getContext('2d');
      if (tctx) {
        tctx.drawImage(img, 0, 0, thumbCanvas.width, thumbCanvas.height);
        thumb = thumbCanvas.toDataURL('image/webp', 0.78);
        const sample = tctx.getImageData(0, 0, thumbCanvas.width, thumbCanvas.height).data;
        let tr = 0;
        let tg = 0;
        let tb = 0;
        let tn = 0;
        let vr = 0;
        let vg = 0;
        let vb = 0;
        let vw = 0;
        const topRows = Math.max(1, Math.floor(thumbCanvas.height * 0.14));
        for (let y = 0; y < thumbCanvas.height; y += 2) {
          for (let x = 0; x < thumbCanvas.width; x += 2) {
            const i = (y * thumbCanvas.width + x) * 4;
            const r = sample[i] ?? 0;
            const g = sample[i + 1] ?? 0;
            const b = sample[i + 2] ?? 0;
            if (y < topRows) {
              tr += r;
              tg += g;
              tb += b;
              tn += 1;
            }
            const sat = (Math.max(r, g, b) - Math.min(r, g, b)) / 255;
            const w = 0.2 + sat * sat * 3;
            vr += r * w;
            vg += g * w;
            vb += b * w;
            vw += w;
          }
        }
        if (tn > 0) {
          topLuminance = Math.round(0.2126 * (tr / tn) + 0.7152 * (tg / tn) + 0.0722 * (tb / tn));
        }
        if (vw > 0) {
          tint = [Math.round(vr / vw), Math.round(vg / vw), Math.round(vb / vw)];
          darkTint = [
            Math.round(tint[0] * 0.45),
            Math.round(tint[1] * 0.45),
            Math.round(tint[2] * 0.52),
          ];
        }
      }
    } catch {
      // Keep original data URL when Canvas decoding is unavailable (e.g. test DOM).
    }
  }

  return {
    id,
    name: label,
    src,
    ...(thumb ? { thumb } : {}),
    tint,
    darkTint,
    topLuminance,
    ...(diskPath ? { diskPath } : {}),
  };
}

async function decodeBrowserWallpaper(
  file: File,
  onSaveFile?: (name: string, bytes: Uint8Array) => Promise<string | undefined>,
): Promise<CustomWallpaperRecord> {
  const bytes = new Uint8Array(await file.arrayBuffer());
  let diskPath: string | undefined;
  if (onSaveFile) {
    try {
      diskPath = await onSaveFile(file.name, bytes);
    } catch {
      // Optional VFS mirror failed; keep data URL.
    }
  }
  return decodeWallpaperBytes(file.name, bytes, diskPath);
}

/** Browser photo picker + Linux-style XDG path summary for the Wallpaper Manager in Studio/mocks. */
export function createPageWallpaperHost(options?: {
  readonly searchPaths?: readonly string[];
  readonly onSavePhoto?: (name: string, bytes: Uint8Array) => Promise<string | undefined>;
}): WallpaperHostPort {
  return {
    searchPaths: options?.searchPaths ?? [
      '~/.local/share/yuzuos/wallpapers',
      '~/Pictures/Wallpapers',
      '/usr/share/yuzuos/wallpapers',
    ],
    pickPhotos: async () => {
      if (typeof document === 'undefined') return [];
      const files = await pick('image/png,image/jpeg,image/webp,image/avif,image/*');
      return Promise.all(files.map((file) => decodeBrowserWallpaper(file, options?.onSavePhoto)));
    },
  };
}

/** A text in the storage of the page. */
export const createPageStore = (key: string): StorePort => ({
  load: () => localStorage.getItem(key),
  save: (text) => localStorage.setItem(key, text),
});

/** As above, and nothing where the page may keep nothing. */
export const createPageStoreIfAny = (key: string): StorePort | undefined =>
  typeof localStorage === 'undefined' ? undefined : createPageStore(key);

/** The language and the formats that were chosen, for what begins before the desktop does. */
export const savedLocale = (store: StorePort | undefined): TimeLocale =>
  readWishes(readSavedShell(store?.load() ?? null)?.wishes).timeLocale;

/** Where Photos keeps its book in a page, and who says whether a password is the right one. */
export function libraryHost(
  lock: LockScreenController | undefined,
): Pick<PhotosSessionOptions, 'apple' | 'store' | 'verify'> {
  const platform = lock?.platform;
  const apple = pageApple();
  return {
    ...(apple ? { apple } : {}),
    ...(typeof localStorage === 'undefined'
      ? {}
      : { store: createPageStore('yuzu.photos.library.v1') }),
    ...(platform
      ? {
          verify: async (password: string) => {
            const { id } = platform.profile.state();
            const { ok } = await platform.auth.verify(id, password, AbortSignal.timeout(20_000));
            return ok;
          },
        }
      : {}),
  };
}
