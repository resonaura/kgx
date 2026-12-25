/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { StorePort } from '../core/ports.js';
import { dataBytes, type NotesHost, type OpenedFile } from '../programs/notes/index.js';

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

function choose(what: 'text' | 'any'): Promise<readonly OpenedFile[]> {
  return new Promise((resolve, reject) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.multiple = true;
    if (what === 'text') input.accept = '.md,.markdown,.txt,text/markdown,text/plain';
    input.addEventListener('cancel', () => resolve([]));
    input.addEventListener('change', () => {
      Promise.all([...(input.files ?? [])].map(read)).then(resolve, reject);
    });
    input.click();
  });
}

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

/** Files, the clipboard and links through the browser that the page is in. */
export const createPageHost = (): NotesHost => ({
  open: choose,
  save,
  copy: (text) => {
    navigator.clipboard?.writeText(text).catch((error: unknown) => {
      console.warn('The browser did not take the copied text.', error);
    });
  },
  openLink: (url) => void window.open(url, '_blank', 'noopener,noreferrer'),
  print,
});

/** A text in the storage of the page. */
export const createPageStore = (key: string): StorePort => ({
  load: () => localStorage.getItem(key),
  save: (text) => localStorage.setItem(key, text),
});
