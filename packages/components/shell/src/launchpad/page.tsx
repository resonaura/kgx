/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { px } from '@kgx/ir';
import { Box, type MenuEntry, useSay } from '@kgx/ui';
import { AppIcon, Picture } from '../parts.js';
import { cellCorner, type LaunchpadGrid } from './grid.js';
import { cellId, isFolder, type LaunchpadCell } from './layout.js';
import { Cell, FolderIcon, isGlassPicture, LaunchpadPlates, type LaunchpadApp } from './tiles.js';

export interface LaunchpadPageProps {
  readonly items: readonly LaunchpadCell[];
  readonly number: number;
  readonly count: number;
  readonly active: boolean;
  readonly width: number;
  readonly height: number;
  readonly grid: LaunchpadGrid;
  readonly byId: ReadonlyMap<string, LaunchpadApp>;
  readonly selected: string | null;
  readonly dragId: string | null;
  readonly dragTarget: string | null;
  readonly opened: string | null;
  readonly still: boolean;
  readonly editing: boolean;
  readonly canBatchPlates: boolean;
  readonly plateExcluded: ReadonlySet<string>;
  readonly domId: (id: string) => string;
  readonly nameOf: (cell: LaunchpadCell) => string;
  readonly menuOf?: ((id: string) => readonly MenuEntry[]) | undefined;
  readonly remover: (id: string) => (() => void) | undefined;
  readonly onActivate: (cell: LaunchpadCell) => void;
}

/** One Launchpad page: batched `IconGlass` plates followed by cell artwork and labels. */
export const LaunchpadPage = React.memo(function LaunchpadPage({
  items,
  number,
  count,
  active,
  width,
  height,
  grid,
  byId,
  selected,
  dragId,
  dragTarget,
  opened,
  still,
  editing,
  canBatchPlates,
  plateExcluded,
  domId,
  nameOf,
  menuOf,
  remover,
  onActivate,
}: LaunchpadPageProps): React.ReactElement {
  const t = useSay();
  return (
    <Box
      role="group"
      ariaLabel={t('Page {number} of {count}', { number: number + 1, count })}
      inert={!active}
      style={{
        layout: {
          position: 'absolute',
          inset: { left: px(number * width), top: px(0) },
          width: px(width),
          height: px(height),
        },
      }}
    >
      {canBatchPlates && (
        <LaunchpadPlates items={items} byId={byId} grid={grid} excluded={plateExcluded} />
      )}
      {items.map((cell, index) => {
        const id = cellId(cell);
        const app = isFolder(cell) ? undefined : byId.get(cell);
        const { x, y } = cellCorner(grid, index);
        const separateIcon =
          canBatchPlates && !plateExcluded.has(id) && app !== undefined && isGlassPicture(app.icon)
            ? app.icon
            : undefined;
        return (
          <Cell
            key={id}
            id={domId(id)}
            name={nameOf(cell)}
            icon={grid.icon}
            width={grid.cellWidth}
            height={grid.cellHeight}
            x={x}
            y={y}
            selected={id === selected}
            target={id === dragTarget}
            absent={id === dragId || id === opened}
            folder={isFolder(cell)}
            still={still}
            editing={editing}
            menu={isFolder(cell) ? undefined : menuOf?.(id)}
            onRemove={remover(id)}
            onActivate={() => onActivate(cell)}
          >
            {isFolder(cell) ? (
              <FolderIcon
                apps={cell.apps.flatMap((entry) => byId.get(entry) ?? [])}
                size={grid.icon}
              />
            ) : separateIcon ? (
              <Picture icon={separateIcon} name={nameOf(cell)} size={grid.icon} separate />
            ) : (
              <AppIcon icon={app?.icon} name={nameOf(cell)} size={grid.icon} />
            )}
          </Cell>
        );
      })}
    </Box>
  );
});
