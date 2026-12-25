/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { StorePort } from '../core/ports.js';
import type { CalculatorHost } from '../programs/calculator/index.js';
import type { CalendarHost } from '../programs/calendar/index.js';
import {
  EDITOR_ACCEPT,
  type EditorDisk,
  type EditorHost,
  type OpenedDocumentFile,
} from '../programs/editor/index.js';
import type { ImportedFile } from '../programs/media/types.js';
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

/** A text in the storage of the page. */
export const createPageStore = (key: string): StorePort => ({
  load: () => localStorage.getItem(key),
  save: (text) => localStorage.setItem(key, text),
});
