/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type * as React from 'react';
import type { UiStyleSpec } from '@kgx/ir';

/**
 * A part of the screen that remembers what had the focus in it. Only a host whose system walks the
 * focus by itself has one, as a TV does. Elsewhere KGX walks it with the arrow keys.
 */
export interface HostFocusGroupProps {
  readonly id?: string;
  readonly style?: UiStyleSpec;
  /** The focus does not leave while this is there. */
  readonly trap?: boolean;
  readonly ariaLabel?: string;
  readonly children?: React.ReactNode;
}
