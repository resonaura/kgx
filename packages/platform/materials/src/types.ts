/*
 * KazumiGX
 * Licensed under the Apache License, Version 2.0; see LICENSE.
 * SPDX-License-Identifier: Apache-2.0.
 */

/** Native material behind a window or sidebar; structurally identical to Haus's host type. */
export type SidebarMaterial =
  | 'liquid-glass'
  | 'vibrancy'
  | 'acrylic'
  | 'blur-my-shell'
  | 'kwin-blur'
  | 'hyprland-blur'
  | 'none';

/** Traffic-light artwork a shell extension (YuzuOS) supplies for client-side window controls. */
export interface TrafficLightArtwork {
  identity: string;
  width: number;
  height: number;
  gap: number;
  images: Record<
    'light' | 'dark',
    Record<
      'close' | 'minimize' | 'zoom',
      Record<'active' | 'inactive' | 'hover' | 'pressed' | 'disabled', string>
    >
  >;
}

/**
 * The window surface the Windows material paths need. Electron's `BrowserWindow` satisfies it; a
 * KazumiGX host can pass its own handle wrapper.
 */
export interface NativeWindow {
  getNativeWindowHandle(): Buffer;
  setBackgroundMaterial(material: 'auto' | 'none' | 'mica' | 'acrylic' | 'tabbed'): void;
}
