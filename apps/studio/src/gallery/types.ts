/*
 * KazumiGX
 * Licensed under the Apache License, Version 2.0; see LICENSE.
 * SPDX-License-Identifier: Apache-2.0.
 */

import type { ReactNode } from 'react';

/** One component shown in the gallery. `contract` names the theme contract that skins it. */
export interface Specimen {
  readonly name: string;
  readonly description?: string;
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
