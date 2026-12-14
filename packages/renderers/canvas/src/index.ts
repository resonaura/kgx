/* SPDX-License-Identifier: Apache-2.0. */
// Keep native loading at the host entry; VM consumers use the renderer-injected entry.
import './node.js';
export * from './portable.js';
export { NODE_CANVAS_BACKEND, resolveKgxCanvasModuleUrl } from './node.js';
