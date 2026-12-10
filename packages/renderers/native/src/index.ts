/*
 * KazumiGX — originally developed as part of Haus.
 * Licensed under the GNU General Public License v3.0 or later; see LICENSE.
 * SPDX-License-Identifier: GPL-3.0-or-later.
 *
 * KazumiGX renderer: `KGX_CONTENT_HOST` renders the shared component tree through `@kazumigx/react`
 * (native KGX on modern desktops, and the same bundle inside the legacy Windows host).
 * Applications add their own leaves by spreading it: `{ ...KGX_CONTENT_HOST, renderX }`.
 */

export { CANVAS_MISSING_MESSAGE } from './canvas.js';
export * from './host.js';
export * from './scroll-view.js';
export * from './style.js';
