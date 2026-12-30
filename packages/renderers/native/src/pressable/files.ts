/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { EventPayload } from '@kgx/react';
import type { HostFileDrops } from '@kgx/host';

export type FileReading = (path: string) => Promise<File>;

let read: FileReading = () =>
  Promise.reject(new Error('This program has not said how files are read here.'));

/** A renderer knows no file system: the program gives it one that reads what is let go here. */
export function provideFileReading(reading: FileReading): void {
  read = reading;
}

/** The engine tells of files that were let go by their paths. */
export function kgxFileDrop({
  onFilesDrop,
}: HostFileDrops): ((event: EventPayload) => void) | undefined {
  if (!onFilesDrop) return undefined;
  return ({ paths, x = 0, y = 0 }) => {
    if (!paths || paths.length === 0) return;
    onFilesDrop({ paths, x, y, files: () => Promise.all(paths.map((path) => read(path))) });
  };
}
