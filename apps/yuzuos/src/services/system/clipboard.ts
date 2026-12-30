/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { execFile, spawn } from 'node:child_process';
import { join } from 'node:path';
import { promisify } from 'node:util';
import {
  createClipboardHistoryPort,
  type ClipboardHistoryEntry,
  type ClipboardPort,
} from '@kgx/desktop';
import type { Compositor, CompositorClipboard } from '@kgx/spaces';
import { dataFolders, type Env } from '@kgx/yuzu-registry/node';
import { openStore } from '../store.js';

const execFileAsync = promisify(execFile);

/** Encodes absolute filesystem paths into RFC 2483 `text/uri-list` (`file://...`). */
export function formatFileUriList(paths: readonly string[]): string {
  return paths
    .filter((p) => p.startsWith('/'))
    .map((p) => `file://${encodeURI(p).replace(/#/g, '%23').replace(/\?/g, '%3F')}`)
    .join('\r\n')
    .concat('\r\n');
}

/** Parses RFC 2483 `text/uri-list` into decoded local filesystem paths. */
export function parseFileUriList(raw: string): readonly string[] {
  const out: string[] = [];
  for (const line of raw.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    let rest: string | null = null;
    if (trimmed.startsWith('file://localhost/')) rest = trimmed.slice('file://localhost'.length);
    else if (trimmed.startsWith('file:///')) rest = trimmed.slice('file://'.length);
    if (!rest) continue;
    try {
      const decoded = decodeURIComponent(rest);
      if (decoded.startsWith('/') && !out.includes(decoded)) out.push(decoded);
    } catch {
      if (rest.startsWith('/') && !out.includes(rest)) out.push(rest);
    }
  }
  return out;
}

/** Publishes local file paths to the Wayland clipboard as `text/uri-list` via `wl-copy`. */
export function writeWaylandFileClipboard(
  paths: readonly string[],
  env: Env,
  report?: (message: string) => void,
): void {
  const local = paths.filter((p) => p.startsWith('/'));
  if (local.length === 0) return;
  try {
    const child = spawn('wl-copy', ['--type', 'text/uri-list'], {
      env: { ...env },
      stdio: ['pipe', 'ignore', 'ignore'],
      detached: true,
    });
    child.on('error', (error) => report?.(`wl-copy: ${String(error)}`));
    child.stdin.on('error', (error) => report?.(`wl-copy stdin: ${String(error)}`));
    child.stdin.end(formatFileUriList(local));
    child.unref();
  } catch (error) {
    report?.(`wl-copy: ${String(error)}`);
  }
}

/** Reads local file paths from the Wayland clipboard (`text/uri-list`) via `wl-paste`. */
export async function readWaylandFileClipboard(env: Env): Promise<readonly string[]> {
  try {
    const { stdout } = await execFileAsync(
      'wl-paste',
      ['--no-newline', '--type', 'text/uri-list'],
      {
        env: { ...env },
        timeout: 1500,
        maxBuffer: 1024 * 1024,
      },
    );
    return parseFileUriList(stdout);
  } catch {
    return [];
  }
}

function pngBase64FromDataUrl(dataUrl: string | undefined): string | undefined {
  if (!dataUrl) return undefined;
  const prefix = 'data:image/png;base64,';
  return dataUrl.startsWith(prefix) ? dataUrl.slice(prefix.length) : undefined;
}

function toRecordInput(snap: CompositorClipboard) {
  return {
    kind: snap.kind,
    ...(snap.text !== undefined ? { text: snap.text } : {}),
    ...(snap.files && snap.files.length > 0 ? { files: snap.files } : {}),
    ...(snap.imagePngBase64
      ? { imageDataUrl: `data:image/png;base64,${snap.imagePngBase64}` }
      : {}),
    ...(snap.sourceApp ? { sourceApp: snap.sourceApp } : {}),
  } as const;
}

/** Opens the persistent Linux Clipboard History service backed by the compositor clipboard. */
export function openClipboardHistory(options: {
  readonly compositor: Compositor;
  readonly env: Env;
  readonly copy: (text: string) => void;
  readonly report: (message: string) => void;
}): { readonly port: ClipboardPort; readonly stop: () => void } {
  const [data] = dataFolders(options.env);
  const store = data
    ? openStore(join(data, 'yuzu', 'clipboard', 'history.json'), options.report)
    : undefined;

  const writeBack = (entry: ClipboardHistoryEntry): void => {
    const imagePngBase64 = pngBase64FromDataUrl(entry.imageDataUrl);
    if (options.compositor.setClipboard) {
      options.compositor.setClipboard({
        ...(entry.text !== undefined ? { text: entry.text } : {}),
        ...(entry.files && entry.files.length > 0 ? { files: entry.files } : {}),
        ...(imagePngBase64 !== undefined ? { imagePngBase64 } : {}),
      });
      return;
    }
    if (entry.files && entry.files.length > 0) {
      writeWaylandFileClipboard(entry.files, options.env, options.report);
      return;
    }
    if (entry.text !== undefined) options.copy(entry.text);
  };

  const port = createClipboardHistoryPort({
    ...(store ? { store } : {}),
    onWrite: writeBack,
  });

  let lastSequence = 0;
  const sync = (): void => {
    const snap = options.compositor.state().clipboard;
    if (!snap || snap.sequence === lastSequence) return;
    lastSequence = snap.sequence;
    port.record(toRecordInput(snap));
  };
  const unsubscribe = options.compositor.subscribe(sync);
  sync();

  return { port, stop: unsubscribe };
}
