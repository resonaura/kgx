/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

export { findBundles, readBundle, type Bundle, type FoundBundles } from './local/bundle.js';
export { findEntries, type FoundEntries } from './local/entries.js';
export { dataFolders, orNothing, type Env } from './local/folders.js';
export { isImage } from './local/image.js';
export { TakenError } from './local/install.js';
export {
  openRegistry,
  type PackageBackend,
  type Registry,
  type RegistryOptions,
  type RegistryState,
} from './local/registry.js';
export {
  discoverWidgetBundles,
  watchWidgetFolders,
  type DiscoveredWidgetManifest,
  type DiscoveredWidgetsResult,
} from './local/widgets.js';
