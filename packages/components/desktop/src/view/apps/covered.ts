/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { ShellState } from '../../core/shell.js';

/** Whether all programs are shown over the whole screen, so that nothing else is seen. */
export const isCovered = ({ view, wishes }: ShellState): boolean =>
  view === 'launchpad' && wishes.desk.appsView === 'launchpad';
