/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { DesktopShell } from '@kgx/desktop';
import type { SearchHost } from './host.js';
import type { SearchProvider } from './provider.js';
import { answers } from './providers/answers.js';
import { ask } from './providers/ask.js';
import { commands } from './providers/commands.js';
import { create } from './providers/create.js';
import { events, files, notes } from './providers/library.js';
import { money } from './providers/money.js';
import { programs, windows } from './providers/programs.js';
import { reminders } from './providers/reminders.js';
import { settings } from './providers/settings.js';
import { shortcuts } from './providers/shortcuts.js';
import { web } from './providers/web.js';

/** All that the shell itself can find and do. */
export const ownProviders = (shell: DesktopShell, host: SearchHost): readonly SearchProvider[] => [
  answers(host),
  create(host),
  money(host),
  ask(host),
  programs(shell, host),
  notes(host),
  events(host),
  reminders(host),
  shortcuts(shell),
  settings(shell, host),
  commands(shell, host),
  windows(shell),
  files(host),
  web(host),
];
