/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

export {
  openFiles,
  type FilesOptions,
  type ProgramLook,
  type Programs,
  type Opening,
} from './files.js';
export { describe } from './kinds.js';
export { APPLICATIONS, NETWORK, placesOf, TAG, TRASH } from './places.js';
export { createFakeVolumes, type FakeVolume } from './fake.js';
