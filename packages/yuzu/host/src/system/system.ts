/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { AppHost } from '@kgx/app';
import type { FsService } from '../port/fs.js';
import type { YuzuHost } from '../port/services.js';
import { Hub, type HubOptions } from './hub.js';

export type { ProgramLook } from './hub.js';

export interface LocalSystemOptions extends HubOptions {
  readonly fs: FsService;
  /** The services of a program that do not come from the system: windows, the clipboard, dialogs. */
  readonly base: (app: string) => AppHost;
}

/**
 * A system whose programs live in one process with its shell, as on a page and in tests. Each
 * program gets a host of its own and meets the others only through it.
 */
export class LocalSystem extends Hub {
  constructor(private readonly parts: LocalSystemOptions) {
    super(parts);
  }

  host(app: string): YuzuHost {
    return { ...this.parts.base(app), appId: app, fs: this.parts.fs, ...this.services(app) };
  }
}
