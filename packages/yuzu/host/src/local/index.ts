/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

export { unpackInto } from './archive.js';
export { LocalFiles, type LocalFilesOptions } from './files.js';
export { parseDarwinMounts, parseMounts, readMounts, type Mount } from './mounts.js';
export { isWindowsVirtualRoot, listWindowsDrives, toHostPath, toPosixPath } from './native-path.js';
export {
  createFsSandbox,
  isWithinDirectory,
  resolveCanonicalRealPath,
  SandboxedFiles,
  type FsSandboxController,
  type FsSandboxOptions,
  type FsSandboxState,
} from './sandbox.js';
