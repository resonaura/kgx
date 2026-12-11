/* SPDX-License-Identifier: Apache-2.0. */
export {
  checkPlatformFiles,
  targetName,
  targetsFor,
  type CheckOptions,
  type CheckReport,
  type CheckStep,
} from './check.js';
export { findTypeScript, parseDiagnostics, type Diagnostic } from './tsc.js';
