/*
 * KazumiGX — originally developed as part of Haus.
 * Copyright © 2026 Andrii Vynohradov. All rights reserved.
 * Licensed under the GNU General Public License v3.0 or later; see LICENSE.
 * SPDX-License-Identifier: GPL-3.0-or-later.
 */

import { rgba, type ShadowSpec } from '@kazumigx/ir';

export const unit = (value: number): number => Math.min(1, Math.max(0, value));

export const SWITCH_LENS_SHADOWS: readonly ShadowSpec[] = [
  { offsetX: 0, offsetY: 2, blurRadius: 6, color: rgba(0, 0, 0, 0.14) },
];

/**
 * Symmetric magnetic edge-attraction curve for Switch drag (`[0, 1] -> [0, 1]`).
 * Tracks linearly near the center (`0.5`) and applies an increasingly strong pull
 * toward `0` or `1` the closer the pointer approaches either end of the switch.
 */
export function switchMagneticPosition(raw: number): number {
  const clamped = unit(raw);
  const s = clamped * 2 - 1;
  const u = Math.abs(s);
  if (u <= 1e-6) return 0.5;
  const weight = Math.pow(u, 1.1);
  const snapped = 1 - Math.pow(1 - u, 2.6);
  const magnetized = (1 - weight) * u + weight * snapped;
  return 0.5 + Math.sign(s) * magnetized * 0.5;
}
