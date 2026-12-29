/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { rgba, type ColorValue } from '@kgx/ir';
import type { Color } from '../html/css.js';

/** Letters with colours of their own lie on white, or on what they bring, also in a dark window. */
export const paperColor = (color: Color | null): ColorValue =>
  color ? rgba(color.r, color.g, color.b, color.a) : rgba(255, 255, 255);
