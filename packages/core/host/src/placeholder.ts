/*
 * KazumiGX
 * Licensed under the GNU General Public License v3.0 or later; see LICENSE.
 * SPDX-License-Identifier: GPL-3.0-or-later.
 */

import type { ColorValue } from '@kazumigx/ir';

/** Placeholder text shared by single- and multi-line text inputs. */
export interface HostPlaceholderProps {
  readonly placeholder?: string;
  /** Placeholder text colour; DOM and React Native honour it, GPUI ignores it. */
  readonly placeholderColor?: ColorValue;
}
