/* SPDX-License-Identifier: Apache-2.0. */
// Browser-safe entry: no Node imports. Build plugins live in `@kgx/app/bun` and `@kgx/app/vite`.
export {
  ENGINES,
  OPERATING_SYSTEMS,
  SUFFIXED_ENGINES,
  allPlatformSuffixes,
  isEngine,
  isOperatingSystem,
  operatingSystemOf,
  parseTarget,
  platformConditions,
  platformSuffixes,
  type Engine,
  type OperatingSystem,
  type Target,
} from './target.js';
export {
  configurePlatform,
  currentPlatform,
  detectPlatform,
  has,
  platform,
  registerCapabilities,
  resetPlatform,
  type PlatformInfo,
} from './platform.js';
