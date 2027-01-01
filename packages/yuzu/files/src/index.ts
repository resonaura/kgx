/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

export {
  openFiles,
  type FilesOptions,
  type ProgramLook,
  type Programs,
  type Opening,
} from './files.js';
export { editorDiskOf, mediaBridgeOf } from './bridges.js';
export { describe } from './kinds.js';
export { APPLICATIONS, ICLOUD_DRIVE, NETWORK, placesOf, RECENTS, TAG, TRASH } from './places.js';
export { createFakeRecents, remembered, type RecentFile, type Recents } from './recents.js';
export { createFakeVolumes, type FakeVolume } from './fake.js';
export { createPageDisks, type PageDisks, type PageDisksOptions } from './disks/page.js';
export type { DiskSeed } from './disks/model.js';
export { useOf, type OwnPlaces } from './disks/report.js';
