/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { DesktopShell } from '@kgx/desktop';
import type { SearchHost } from './host.js';
import type { SearchProvider } from './provider.js';
import { answers } from './providers/answers.js';
import { commands } from './providers/commands.js';
import { create } from './providers/create.js';
import { events, files, notes } from './providers/library.js';
import { programs, windows } from './providers/programs.js';
import { settings } from './providers/settings.js';
import { web } from './providers/web.js';

/** All that the shell itself can find and do. */
export const ownProviders = (shell: DesktopShell, host: SearchHost): readonly SearchProvider[] => [
  answers(host),
  create(host),
  programs(shell, host),
  notes(host),
  events(host),
  settings(shell, host),
  commands(shell, host),
  windows(shell),
  files(host),
  web(host),
];
