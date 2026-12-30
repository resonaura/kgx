/*
 * KazumiGX.
 * Licensed under the Apache License, Version 2.0; see LICENSE.
 * SPDX-License-Identifier: Apache-2.0.
 *
 * KazumiGX renderer: `KGX_CONTENT_HOST` renders the shared component tree through `@kgx/react`
 * (native KGX on modern desktops, and the same bundle inside the legacy Windows host).
 * Applications add their own leaves by spreading it: `{ ...KGX_CONTENT_HOST, renderX }`.
 */

export { CANVAS_MISSING_MESSAGE } from './canvas.js';
export { provideFileReading, type FileReading } from './pressable/files.js';
export * from './host.js';
export * from './scroll-view.js';
export * from './style.js';

export { installImageSampler, type ImageSampler } from './image/backend.js';
