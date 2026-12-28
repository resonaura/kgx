/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { FileDialogsPort } from '../core/dialogs.js';
import type { DesktopShell } from '../core/shell.js';
import { createBrowserCaptureBackend } from '../capture/browser-backend.js';
import type { CaptureBackend } from '../capture/types.js';
import type { FilesSession } from '../programs/explorer/index.js';
import type { VfsBytes } from './dialogs.js';

export function createMockCaptureBackend(opts: {
  readonly vfsIo: VfsBytes;
  readonly fileDialogs: FileDialogsPort;
  readonly homePath: string;
  readonly filesSession?: FilesSession;
  readonly getShell: () => DesktopShell | null;
}): CaptureBackend {
  return createBrowserCaptureBackend({
    writeFile: (path, bytes) => opts.vfsIo.write(path, bytes),
    revealInFiles: (path) => {
      const folder = path.slice(0, Math.max(1, path.lastIndexOf('/')));
      opts.filesSession?.visit(folder);
      opts.getShell()?.open('files');
    },
    pickFolder: async () => {
      const picked = await opts.fileDialogs.openPaths({
        directories: true,
        multiple: false,
        prompt: 'Save Captures To',
      });
      return picked?.[0] ?? null;
    },
    places: {
      desktop: `${opts.homePath}/Desktop`,
      documents: `${opts.homePath}/Documents`,
    },
  });
}
