/* SPDX-License-Identifier: GPL-3.0-or-later. Copyright © 2026 Andrii Vynohradov. */

/**
 * `@kgx/ui/web`: components for the DOM host only. They measure, focus and animate real DOM
 * elements, so the universal `@kgx/ui` entry (DOM, React Native, KazumiGX) never imports them.
 */
export { PopupMenu, type PopupMenuItem, type PopupMenuProps } from './menu.js';
export { PresenceGrid, type PresenceGridProps } from './presence.js';
export { VirtualSections, type VirtualSectionsProps } from './virtual.js';
export { downscaleImage, SmoothImage, type SmoothImageProps } from './image.js';
