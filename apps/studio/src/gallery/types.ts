/*
 * KazumiGX
 * Licensed under the GNU General Public License v3.0 or later; see LICENSE.
 * SPDX-License-Identifier: GPL-3.0-or-later.
 */

import type { ReactNode } from 'react';

/** One component shown in the gallery. `contract` names the theme contract that skins it. */
export interface Specimen {
  readonly name: string;
  readonly contract?: string;
  /** Spans the full gallery width (layouts, overlays with their trigger, charts). */
  readonly wide?: boolean;
  readonly render: () => ReactNode;
}

export interface Category {
  readonly id: string;
  readonly title: string;
  readonly specimens: readonly Specimen[];
}
