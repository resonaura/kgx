/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type * as React from 'react';
import {
  FileChooser,
  type FileFilter,
  type FileSidebarSection,
  type FileSystemAdapter,
} from '@kgx/ui';
import { corners, rgba, type UiStyleSpec } from '@kgx/ir';
import { APPLICATIONS } from '@kgx/yuzu-files';
import { matcherOf } from '../apps/mime.js';
import type { ChooserRequest, ChosenPaths, PortalFilter } from '../services/portal.js';

export interface ChooserProps {
  readonly request: ChooserRequest;
  readonly disk: FileSystemAdapter;
  readonly places: readonly FileSidebarSection[];
  readonly home: string;
  /** The patterns of names that a kind of files has. */
  readonly patterns: ReadonlyMap<string, readonly string[]>;
  readonly height: number;
  readonly onDone: (chosen: ChosenPaths | null) => void;
}

/** The shell draws the edge of the window. */
const BARE: UiStyleSpec = {
  corners: corners(0),
  border: { width: 0, style: 'none', color: rgba(0, 0, 0, 0) },
};

/** A filter of a program as one of the dialog. */
export function filterOf(
  { name, rules }: PortalFilter,
  patterns: ReadonlyMap<string, readonly string[]>,
): FileFilter {
  const tests = rules.flatMap(({ by, value }) =>
    (by === 'name' ? [value] : (patterns.get(value) ?? [])).map((pattern) => matcherOf(pattern)),
  );
  // A kind that nothing here knows would hide every file.
  return { name, accepts: (entry) => tests.length === 0 || tests.some((test) => test(entry.name)) };
}

/** The dialog for files that a program has asked for, over the files that Files shows. */
export function Chooser(props: ChooserProps): React.ReactElement {
  const { request, disk, places, home, patterns, height, onDone } = props;
  const { purpose, multiple, folder = home, name, action, filters, filter } = request;
  return (
    <FileChooser
      fileSystem={disk}
      // Programs are not files to give away.
      locations={places.map((section) => ({
        ...section,
        items: section.items.filter(({ id }) => id !== APPLICATIONS && id !== disk.trashId),
      }))}
      purpose={purpose}
      multiple={multiple}
      defaultLocation={folder}
      {...(name === undefined ? {} : { defaultName: name })}
      {...(action === undefined ? {} : { action })}
      filters={filters.map((one) => filterOf(one, patterns))}
      defaultFilter={filter}
      sidebarWidth={190}
      height={height}
      style={BARE}
      onDone={(choice) => {
        if (!choice) return onDone(null);
        const { directoryId, entries, name: written, filter: used } = choice;
        const paths =
          written === undefined
            ? entries.map(({ id }) => id)
            : [directoryId === '/' ? `/${written}` : `${directoryId}/${written}`];
        onDone({ paths, ...(used === undefined ? {} : { filter: used }) });
      }}
    />
  );
}
