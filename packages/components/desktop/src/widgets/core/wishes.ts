/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { WIDGET_STYLES, type WidgetStyleMode } from '../sdk/types.js';

/** System-wide widget visibility and monochrome tinting preferences stored inside `Wishes`. */
export interface WidgetWishes {
  /** Show widgets on the Desktop layer above the wallpaper. */
  readonly showOnDesktop: boolean;
  /** Keep desktop widgets visible while application windows / Stage Manager are active. */
  readonly showInWindowedMode: boolean;
  /** `automatic` dims to monochrome when a window is focused; `monochrome` or `fullColor` override. */
  readonly style: WidgetStyleMode;
}

export const WIDGET_WISHES: WidgetWishes = {
  showOnDesktop: true,
  showInWindowedMode: true,
  style: 'automatic',
};

export function readWidgetWishes(
  value: unknown,
  fallback: WidgetWishes = WIDGET_WISHES,
): WidgetWishes {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return fallback;
  const rec = value as Readonly<Record<string, unknown>>;
  return {
    showOnDesktop:
      typeof rec.showOnDesktop === 'boolean' ? rec.showOnDesktop : fallback.showOnDesktop,
    showInWindowedMode:
      typeof rec.showInWindowedMode === 'boolean'
        ? rec.showInWindowedMode
        : fallback.showInWindowedMode,
    style: WIDGET_STYLES.find((s) => s === rec.style) ?? fallback.style,
  };
}
