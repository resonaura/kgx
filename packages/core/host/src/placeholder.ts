/*
 * KazumiGX
 * Licensed under the Apache License, Version 2.0; see LICENSE.
 * SPDX-License-Identifier: Apache-2.0.
 */

import type { ColorValue } from '@kgx/ir';

/** Placeholder text shared by single- and multi-line text inputs. */
export interface HostPlaceholderProps {
  readonly placeholder?: string;
  /** Placeholder text colour; DOM and React Native honour it, KGX ignores it. */
  readonly placeholderColor?: ColorValue;
}
