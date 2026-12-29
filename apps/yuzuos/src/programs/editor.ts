/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { mimeOf, type EditorHost } from '@kgx/desktop/programs';
import { editorDiskOf } from '@kgx/yuzu-files';
import type { YuzuHost } from '@kgx/yuzu-host';
import { openersOf, openLink, type Openers } from '../services/links.js';

export interface EditorHostOptions {
  readonly host: Pick<YuzuHost, 'fs'> &
    Partial<Openers> & {
      readonly dialogs: Pick<YuzuHost['dialogs'], 'openPaths' | 'savePath'>;
      readonly clipboard: Pick<YuzuHost['clipboard'], 'readText' | 'writeText'>;
    };
  readonly report: (message: string) => void;
}

/** Documents, the clipboard and links of the computer for the editor. */
export function createEditorHost({ host, report }: EditorHostOptions): EditorHost {
  const { fs, dialogs, clipboard } = host;
  return {
    open: async () => {
      const paths = await dialogs.openPaths({ files: true, multiple: true, prompt: 'Open' });
      return Promise.all(
        (paths ?? []).map(async (path) => ({
          name: path.slice(path.lastIndexOf('/') + 1),
          path,
          mime: mimeOf(path),
          bytes: await fs.read(path),
        })),
      );
    },
    save: async (name, bytes) => {
      const path = await dialogs.savePath({
        title: 'Save',
        defaultName: name,
        defaultDirectory: fs.places.documents,
      });
      if (path === null) return null;
      await fs.write(path, bytes);
      return { path };
    },
    copy: (text) => {
      clipboard
        .writeText(text)
        .catch((error: unknown) => report(`The clipboard: ${String(error)}`));
    },
    paste: () => clipboard.readText(),
    openLink: (url) => openLink(url, report, openersOf(host)),
    disk: editorDiskOf(fs),
    systemDialogs: true,
  };
}
