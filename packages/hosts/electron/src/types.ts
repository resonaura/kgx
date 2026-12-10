/*
 * KazumiGX
 * Licensed under the GNU General Public License v3.0 or later; see LICENSE.
 * SPDX-License-Identifier: GPL-3.0-or-later.
 */

import type { SidebarMaterial } from '@kazumigx/platform-materials';

/** Where window controls sit; a subset of `@kazumigx/ui`'s `DesktopWindowControlsMode`. */
export type ElectronWindowControls = 'none' | 'native-left' | 'traffic-left' | 'custom-right';

/** Window state the renderer needs to draw its titlebar, controls and material. */
export interface ElectronWindowChrome {
  readonly platform: NodeJS.Platform;
  readonly controls: ElectronWindowControls;
  readonly trafficLights: boolean;
  readonly fullscreen: boolean;
  readonly maximized: boolean;
  readonly dark: boolean;
  readonly reducedTransparency: boolean;
  readonly material: SidebarMaterial;
}

export type ElectronWindowAction = 'close' | 'minimize' | 'maximize' | 'fullscreen';

export interface ElectronWindowBounds {
  readonly width: number;
  readonly height: number;
  readonly minWidth: number;
  readonly minHeight: number;
}

/** App identity and geometry for the main window. Omitted fields keep the defaults below. */
export interface ElectronWindowOptions {
  readonly title?: string;
  readonly bounds?: Partial<ElectronWindowBounds>;
  /** Opaque window colour per appearance, shown before content and when materials are off. */
  readonly background?: { readonly dark?: string; readonly light?: string };
  /** macOS traffic-light inset for the hidden-inset titlebar. */
  readonly trafficLightPosition?: { readonly x: number; readonly y: number };
}

export interface ResolvedWindowOptions {
  readonly title: string;
  readonly bounds: ElectronWindowBounds;
  readonly background: { readonly dark: string; readonly light: string };
  readonly trafficLightPosition: { readonly x: number; readonly y: number };
}

/** Defaults match the Haus desktop window the controller was extracted from. */
export const DEFAULT_WINDOW_OPTIONS: ResolvedWindowOptions = {
  title: 'KazumiGX',
  bounds: { width: 1440, height: 1000, minWidth: 900, minHeight: 640 },
  background: { dark: '#0e0e10', light: '#f6f5f1' },
  trafficLightPosition: { x: 16, y: 17 },
};

/** Overlays the defined fields of `patch` on `base`; an explicit `undefined` keeps the default. */
function overlay<T extends object>(base: T, patch: Partial<T> | undefined): T {
  const out = { ...base };
  for (const key of Object.keys(base) as (keyof T)[]) {
    const value = patch?.[key];
    if (value !== undefined) out[key] = value;
  }
  return out;
}

export function resolveWindowOptions(options: ElectronWindowOptions): ResolvedWindowOptions {
  const d = DEFAULT_WINDOW_OPTIONS;
  return {
    title: options.title ?? d.title,
    bounds: overlay(d.bounds, options.bounds),
    background: overlay(d.background, options.background),
    trafficLightPosition: options.trafficLightPosition ?? d.trafficLightPosition,
  };
}
