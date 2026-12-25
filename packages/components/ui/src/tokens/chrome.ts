/*
 * KazumiGX.
 * Copyright © 2026 Andrii Vynohradov. All rights reserved.
 * Licensed under the Apache License, Version 2.0; see LICENSE.
 * SPDX-License-Identifier: Apache-2.0.
 */

export const DESKTOP_TRAFFIC_LIGHT_POSITION = {
  x: 22,
  y: 22,
} as const;

export const DESKTOP_TRAFFIC_LIGHT_GAP_PX = 8;

/** A header of a window that holds its buttons, with or without a sidebar. */
export const WINDOW_HEADER_HEIGHT = 52;

/** From the side of the window to its buttons, as far as they are from the top of that header. */
export const WINDOW_LIGHTS_INSET = 19;
/** Free on the other side of them, besides the gap of the bar: a title does not touch them. */
export const WINDOW_LIGHTS_CLEARANCE = 10;

export const DESKTOP_WINDOW_BOUNDS = {
  width: 1440,
  height: 1000,
  minWidth: 900,
  minHeight: 640,
} as const;

export const DESKTOP_SIDEBAR_CHROME = {
  handleHeightPx: 45,
  trafficLightScrollTopPx: 7,
  fullscreenHandleHeightPx: 12,
  controlsInsetPx: 56,
  compactControlsInsetPx: 12,
} as const;

/**
 * Where window-control buttons overlay the client top bar (if at all).
 * - `'left'`: macOS traffic lights (`native-left`) or Linux YuzuOS / Kiwi / left-button CSD (`traffic-left`).
 * - `'right'`: Windows caption overlay (`native-right`) or Linux right-side CSD (`custom-right`).
 * - `'none'`: fullscreen, external OS titlebar (Windows/Linux SSD, tiling WMs), browser, or mobile.
 */
export type WindowControlsPlacement = 'left' | 'right' | 'none';

export type DesktopWindowControlsMode =
  WindowControlsPlacement | 'native-left' | 'traffic-left' | 'native-right' | 'custom-right';

export interface SafeAreaInsets {
  readonly top?: number;
  readonly right?: number;
  readonly bottom?: number;
  readonly left?: number;
}

export interface WindowChromeSafeArea {
  readonly controls: WindowControlsPlacement;
  readonly topBarHeightPx: number;
  readonly topInsetPx: number;
  readonly leftInsetPx: number;
  readonly rightInsetPx: number;
  readonly bottomInsetPx: number;
}

export const DESKTOP_WINDOW_CONTROLS_CLEARANCE = {
  leftWidthPx: DESKTOP_TRAFFIC_LIGHT_POSITION.x + 86,
  leftBarHeightPx: DESKTOP_SIDEBAR_CHROME.controlsInsetPx,
  rightWidthPx: 148,
  rightBarHeightPx: 52,
  noneBarHeightPx: 52,
} as const;

export function resolveWindowControlsPlacement(
  controls: DesktopWindowControlsMode | undefined,
  fullscreen = false,
): WindowControlsPlacement {
  if (fullscreen || !controls || controls === 'none') return 'none';
  if (controls === 'left' || controls === 'native-left' || controls === 'traffic-left') {
    return 'left';
  }
  if (controls === 'right' || controls === 'native-right' || controls === 'custom-right') {
    return 'right';
  }
  return 'none';
}

export function resolveWindowChromeSafeArea(
  options: {
    readonly windowControls?: DesktopWindowControlsMode;
    readonly trafficLights?: boolean;
    readonly fullscreen?: boolean;
    readonly compact?: boolean;
    readonly narrow?: boolean;
    readonly safeArea?: SafeAreaInsets;
  } = {},
): WindowChromeSafeArea {
  const mode: DesktopWindowControlsMode =
    options.windowControls ?? (options.trafficLights ? 'left' : 'none');
  const controls = resolveWindowControlsPlacement(mode, options.fullscreen);
  const baseSidePad = options.narrow ? 16 : options.compact ? 20 : 28;
  const safeTop = Math.max(0, Math.round(options.safeArea?.top ?? 0));
  const safeLeft = Math.max(0, Math.round(options.safeArea?.left ?? 0));
  const safeRight = Math.max(0, Math.round(options.safeArea?.right ?? 0));
  const safeBottom = Math.max(0, Math.round(options.safeArea?.bottom ?? 0));

  const leftInsetPx =
    controls === 'left'
      ? Math.max(DESKTOP_WINDOW_CONTROLS_CLEARANCE.leftWidthPx, safeLeft + 16)
      : Math.max(baseSidePad, safeLeft + 16);
  const rightInsetPx =
    controls === 'right'
      ? Math.max(DESKTOP_WINDOW_CONTROLS_CLEARANCE.rightWidthPx, safeRight + 16)
      : Math.max(baseSidePad, safeRight + 16);
  const baseBarHeight =
    controls === 'left'
      ? DESKTOP_WINDOW_CONTROLS_CLEARANCE.leftBarHeightPx
      : controls === 'right'
        ? DESKTOP_WINDOW_CONTROLS_CLEARANCE.rightBarHeightPx
        : DESKTOP_WINDOW_CONTROLS_CLEARANCE.noneBarHeightPx;

  return {
    controls,
    topBarHeightPx: baseBarHeight + safeTop,
    topInsetPx: (controls === 'left' ? 10 : 8) + safeTop,
    leftInsetPx,
    rightInsetPx,
    bottomInsetPx: safeBottom,
  };
}

/**
 * Global window chrome customization. Every field defaults to `'theme'` / `'glass'` so omitting
 * `windowChrome` preserves each theme's built-in appearance (including Mizu).
 */
export type WindowButtonStyle = 'theme' | 'traffic-lights' | 'classic';
export type TrafficLightStyle = 'glass' | 'flat' | 'aqua';
export type WindowButtonPlacement = 'theme' | 'leading' | 'trailing';

export interface WindowChromeSettings {
  /** Which window caption controls to render. `'theme'` follows the active theme. */
  readonly buttons?: WindowButtonStyle;
  /** Visual style for traffic lights: `'glass'` (modern), `'flat'` (classic macOS), or `'aqua'`. */
  readonly trafficLights?: TrafficLightStyle;
  /** Side of the titlebar where window buttons appear. `'theme'` follows the resolved style. */
  readonly placement?: WindowButtonPlacement;
}

export interface ResolvedWindowChrome {
  readonly buttons: 'traffic-lights' | 'classic';
  readonly trafficLights: TrafficLightStyle;
  readonly leading: boolean;
  /** True when `classic` buttons should draw the active theme's skinned `window.controls` slot. */
  readonly useSkinControls: boolean;
}

export function resolveWindowChrome(
  settings: WindowChromeSettings | undefined,
  themeUsesSkinControls: boolean,
): ResolvedWindowChrome {
  const buttons: 'traffic-lights' | 'classic' =
    settings?.buttons === 'traffic-lights'
      ? 'traffic-lights'
      : settings?.buttons === 'classic'
        ? 'classic'
        : themeUsesSkinControls
          ? 'classic'
          : 'traffic-lights';
  const trafficLights: TrafficLightStyle = settings?.trafficLights ?? 'glass';
  const leading =
    settings?.placement === 'leading'
      ? true
      : settings?.placement === 'trailing'
        ? false
        : buttons === 'traffic-lights';
  return {
    buttons,
    trafficLights,
    leading,
    useSkinControls: buttons === 'classic' && themeUsesSkinControls,
  };
}
