/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

export type {
  ClientWindowState,
  Compositor,
  CompositorBackend,
  CompositorCapture,
  CompositorClipboard,
  CompositorClipboardWrite,
  CompositorInputConfig,
  CompositorOutput,
  CompositorOutputConfig,
  CompositorOutputMode,
  CompositorState,
  ShortcutEvent,
  WindowWish,
} from '@kgx/spaces';
export { type CompositorOptions, type CompositorRenderer, createCompositor } from './compositor.js';
export { ClientWindow, type ClientWindowProps, useCompositor } from './window.js';
