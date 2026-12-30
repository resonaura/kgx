/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

/** Files that the person let go on something, from a file manager or another program. */
export interface HostDroppedFiles {
  /** Where they are on this computer. Left out where that is not told, as in a page. */
  readonly paths?: readonly string[];
  /** The place, in the points of the window. */
  readonly x: number;
  readonly y: number;
  /** Reads them. It fails when one is gone, or is a folder. */
  readonly files: () => Promise<readonly File[]>;
}

export interface HostFileDrops {
  readonly onFilesDrop?: (dropped: HostDroppedFiles) => void;
  /** They are over it, or have left. Not every system tells of that before they are let go. */
  readonly onFilesOver?: (over: boolean) => void;
}
