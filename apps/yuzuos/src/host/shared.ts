/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

/**
 * What a program shares with its host, by its name in an import. All the rest is built into the
 * bundle. These have to be one copy in a process: React keeps its state in one, and the engine too.
 */
export const SHARED = [
  '@napi-rs/canvas',
  'react',
  'react/jsx-runtime',
  '@kgx/host',
  '@kgx/icons',
  '@kgx/icons/node',
  '@kgx/ir',
  '@kgx/platform-desktop',
  '@kgx/renderer-canvas/webgl',
  '@kgx/shell',
  '@kgx/spaces',
  '@kgx/ui',
  '@kgx/yuzu-data/client',
  '@kgx/yuzu-host',
  '@kgx/yuzu-host/program',
  '@kgx/yuzu-monitor/client',
] as const;
export type SharedName = (typeof SHARED)[number];
