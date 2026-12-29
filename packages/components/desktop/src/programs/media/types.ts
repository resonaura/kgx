/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { PrintSource } from '../../core/printing.js';

export type MediaKind = 'image' | 'video' | 'pdf' | 'text' | 'other';

const IMAGE_EXT =
  /\.(png|jpe?g|jfif|webp|gif|svg|bmp|avif|heic|heif|icns|ico|cur|tiff?|psd|psb|tga|qoi|p[bgpna]m)$/i;
const VIDEO_EXT = /\.(mp4|webm|mov|m4v|ogv)$/i;
const PDF_EXT = /\.pdf$/i;
const TEXT_EXT =
  /\.(txt|text|log|md|markdown|mdx|jsonc?|[cm]?[tj]s|[tj]sx|css|s[ac]ss|less|html?|xml|ya?ml|toml|ini|conf|cfg|env|rs|go|py|rb|php|c|h|cc|cpp|hpp|cs|java|kts?|swift|lua|zig|sql|sh|bash|zsh|fish|wgsl|glsl|diff|patch|csv|tsv|desktop|service)$/i;

export function mediaKindOf(name: string): MediaKind {
  if (IMAGE_EXT.test(name)) return 'image';
  if (VIDEO_EXT.test(name)) return 'video';
  if (PDF_EXT.test(name)) return 'pdf';
  if (TEXT_EXT.test(name)) return 'text';
  return 'other';
}

export function mimeOf(name: string): string {
  const lower = name.toLowerCase();
  if (lower.endsWith('.png')) return 'image/png';
  if (/\.(jpe?g|jfif)$/.test(lower)) return 'image/jpeg';
  if (lower.endsWith('.bmp')) return 'image/bmp';
  if (lower.endsWith('.avif')) return 'image/avif';
  if (/\.hei[cf]$/.test(lower)) return 'image/heic';
  if (/\.tiff?$/.test(lower)) return 'image/tiff';
  if (/\.(ico|cur)$/.test(lower)) return 'image/x-icon';
  if (lower.endsWith('.icns')) return 'image/icns';
  if (/\.ps[db]$/.test(lower)) return 'image/vnd.adobe.photoshop';
  if (lower.endsWith('.tga')) return 'image/x-tga';
  if (lower.endsWith('.qoi')) return 'image/qoi';
  if (/\.p[bgpna]m$/.test(lower)) return 'image/x-portable-anymap';
  if (lower.endsWith('.webp')) return 'image/webp';
  if (lower.endsWith('.gif')) return 'image/gif';
  if (lower.endsWith('.svg')) return 'image/svg+xml';
  if (lower.endsWith('.mp4') || lower.endsWith('.m4v')) return 'video/mp4';
  if (lower.endsWith('.webm')) return 'video/webm';
  if (lower.endsWith('.mov')) return 'video/quicktime';
  if (lower.endsWith('.pdf')) return 'application/pdf';
  if (lower.endsWith('.md') || lower.endsWith('.markdown')) return 'text/markdown';
  if (lower.endsWith('.json')) return 'application/json';
  if (TEXT_EXT.test(lower)) return 'text/plain';
  return 'application/octet-stream';
}

export function fileKindLabel(name: string): string {
  const lower = name.toLowerCase();
  if (lower.endsWith('.png')) return 'PNG image';
  if (/\.(jpe?g|jfif)$/.test(lower)) return 'JPEG image';
  if (lower.endsWith('.bmp')) return 'BMP image';
  if (lower.endsWith('.avif')) return 'AVIF image';
  if (/\.tiff?$/.test(lower)) return 'TIFF image';
  if (/\.(ico|icns)$/.test(lower)) return 'Icon in several sizes';
  if (lower.endsWith('.cur')) return 'Pointer';
  if (/\.ps[db]$/.test(lower)) return 'Photoshop document';
  if (lower.endsWith('.tga')) return 'Targa image';
  if (lower.endsWith('.qoi')) return 'QOI image';
  if (/\.p[bgpna]m$/.test(lower)) return 'Portable pixmap';
  if (lower.endsWith('.webp')) return 'WebP image';
  if (lower.endsWith('.svg')) return 'SVG vector image';
  if (lower.endsWith('.gif')) return 'GIF image';
  if (lower.endsWith('.mp4') || lower.endsWith('.m4v')) return 'MP4 video';
  if (lower.endsWith('.webm')) return 'WebM video';
  if (lower.endsWith('.mov')) return 'MOV video';
  if (lower.endsWith('.pdf')) return 'PDF document';
  if (lower.endsWith('.md') || lower.endsWith('.markdown')) return 'Markdown document';
  if (lower.endsWith('.json')) return 'JSON file';
  if (lower.endsWith('.rtf')) return 'Rich text document';
  if (/\.docx?$/.test(lower)) return 'Word document';
  if (lower.endsWith('.odt')) return 'OpenDocument text';
  if (TEXT_EXT.test(lower)) return 'Text document';
  return 'Document';
}

export function formatDuration(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return '0:00';
  const whole = Math.floor(seconds);
  const hours = Math.floor(whole / 3600);
  const minutes = Math.floor((whole % 3600) / 60);
  const secs = whole % 60;
  const pad = (value: number): string => String(value).padStart(2, '0');
  return hours > 0 ? `${hours}:${pad(minutes)}:${pad(secs)}` : `${minutes}:${pad(secs)}`;
}

export function bytesToBase64(bytes: Uint8Array): string {
  const CHUNK = 0x8000;
  let binary = '';
  for (let offset = 0; offset < bytes.length; offset += CHUNK) {
    const slice = bytes.subarray(offset, offset + CHUNK);
    let part = '';
    for (let index = 0; index < slice.length; index += 1) {
      part += String.fromCharCode(slice[index] ?? 0);
    }
    binary += part;
  }
  return btoa(binary);
}

export function base64ToBytes(encoded: string): Uint8Array {
  const binary = atob(encoded);
  const out = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1) {
    out[index] = binary.charCodeAt(index);
  }
  return out;
}

export function bytesToDataUrl(bytes: Uint8Array, mime: string): string {
  return `data:${mime};base64,${bytesToBase64(bytes)}`;
}

/** Pushes pixels on KazumiGX WASM / native canvases; a no-op on plain DOM canvases. */
export function presentCanvas(canvas: unknown): void {
  if (!canvas || typeof canvas !== 'object') return;
  if ('present' in canvas && typeof canvas.present === 'function') {
    (canvas.present as () => void)();
  } else if ('flush' in canvas && typeof canvas.flush === 'function') {
    (canvas.flush as () => void)();
  }
}

export interface CanvasLike {
  width: number;
  height: number;
  getContext(id: '2d', options?: Record<string, unknown>): CanvasRenderingContext2D | null;
  present?: () => void;
  flush?: () => void;
}

export function asCanvasLike(value: unknown): CanvasLike | null {
  if (!value || typeof value !== 'object') return null;
  if (!('getContext' in value) || typeof value.getContext !== 'function') return null;
  if (!('width' in value) || !('height' in value)) return null;
  return value as CanvasLike;
}

/** Makes a canvas as sharp as the screen. What is drawn is measured in `width` and `height`. */
export function sharpContext(
  canvas: CanvasLike,
  width: number,
  height: number,
): CanvasRenderingContext2D | null {
  const ratio = pixelRatio();
  const wide = Math.max(1, Math.round(width * ratio));
  const high = Math.max(1, Math.round(height * ratio));
  if (canvas.width !== wide) canvas.width = wide;
  if (canvas.height !== high) canvas.height = high;
  const context = canvas.getContext('2d');
  context?.setTransform(wide / width, 0, 0, high / height, 0, 0);
  return context;
}

export const pixelRatio = (): number =>
  Math.max(1, Math.min(2, Number(Reflect.get(globalThis, 'devicePixelRatio')) || 1));

export interface MediaEntry {
  readonly id: string;
  readonly name: string;
  readonly kind: MediaKind;
  readonly size?: number;
  readonly modified?: number;
  readonly folder?: string;
}

export interface MediaFolder {
  readonly id: string;
  readonly label: string;
  readonly icon: string;
}

export interface ImportedFile {
  readonly name: string;
  readonly bytes: Uint8Array;
}

/**
 * Renderer-neutral port between Files, Quick View, Viewer and whichever disk stands behind them.
 * Works identically over YuzuOS VirtualDisk, in-memory mocks, or a local computer filesystem.
 */
export interface MediaBridge {
  readonly read: (id: string) => Promise<Uint8Array>;
  readonly write?: (id: string, bytes: Uint8Array) => Promise<void>;
  readonly list?: (folder?: string) => Promise<readonly MediaEntry[]>;
  /** The files of a folder and of all the folders in it. */
  readonly all?: (folder: string) => Promise<readonly MediaEntry[]>;
  /** Puts a file into the Trash. */
  readonly remove?: (id: string) => Promise<void>;
  readonly folders?: () => readonly MediaFolder[];
  readonly importLocal?: () => Promise<readonly ImportedFile[]>;
  /** Shows the sheet for printing. */
  readonly print?: (source: PrintSource) => void;
  readonly exportLocal?: (name: string, bytes: Uint8Array, mime: string) => Promise<void>;
}
