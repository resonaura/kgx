/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { FilesSession } from '../programs/explorer/index.js';
import { mediaKindOf } from '../programs/media/types.js';
import { createMockFiles, createMockMediaBridge } from './disk.js';
import type { ProgramFiles } from './programs.js';

/** Files for a desktop that was given none. */
export const createOwnFiles = (open: (app: string, path?: string) => void): ProgramFiles => ({
  disk: createMockFiles({
    app: (app) => open(app),
    file: (path) => open(/^(image|video|pdf)$/.test(mediaKindOf(path)) ? 'viewer' : 'editor', path),
  }),
  media: createMockMediaBridge(),
  session: new FilesSession(),
});
