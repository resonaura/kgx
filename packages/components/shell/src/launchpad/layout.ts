/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

export interface LaunchpadFolder {
  readonly kind: 'folder';
  readonly id: string;
  readonly name: string;
  readonly apps: readonly string[];
}

/** An application by its id, or a folder of them. */
export type LaunchpadCell = string | LaunchpadFolder;
export type LaunchpadPages = readonly (readonly LaunchpadCell[])[];

export interface CellPlace {
  readonly page: number;
  readonly index: number;
}

export const isFolder = (cell: LaunchpadCell | undefined): cell is LaunchpadFolder =>
  typeof cell === 'object';
export const cellId = (cell: LaunchpadCell): string => (isFolder(cell) ? cell.id : cell);

/** What is too much for a page goes on to the next one; pages with nothing on them go. */
export function settle(pages: LaunchpadPages, perPage: number): LaunchpadPages {
  const size = Math.max(1, Math.floor(perPage));
  const settled: LaunchpadCell[][] = [];
  let over: readonly LaunchpadCell[] = [];
  for (const page of pages) {
    const cells = [...over, ...page];
    if (cells.length === 0) continue;
    settled.push(cells.slice(0, size));
    over = cells.slice(size);
  }
  while (over.length > 0) {
    settled.push(over.slice(0, size));
    over = over.slice(size);
  }
  return settled.length > 0 ? settled : [[]];
}

/** The saved pages with what is installed now: new programs at the end, removed ones gone. */
export function reconcile(
  pages: LaunchpadPages,
  installed: readonly string[],
  perPage: number,
): LaunchpadPages {
  const known = new Set(installed);
  const seen = new Set<string>();
  const take = (id: string): boolean => known.has(id) && !seen.has(id) && Boolean(seen.add(id));
  const kept = pages.map((page) =>
    page.flatMap((cell): LaunchpadCell[] => {
      if (!isFolder(cell)) return take(cell) ? [cell] : [];
      const apps = cell.apps.filter(take);
      return unfold({ ...cell, apps });
    }),
  );
  const added = installed.filter((id) => !seen.has(id));
  const last = kept.at(-1) ?? [];
  return settle([...kept.slice(0, -1), [...last, ...added]], perPage);
}

/** A folder with one program is that program, and one with none is nothing. */
function unfold(folder: LaunchpadFolder): LaunchpadCell[] {
  return folder.apps.length > 1 ? [folder] : [...folder.apps];
}

export function findCell(pages: LaunchpadPages, id: string): CellPlace | null {
  for (const [page, cells] of pages.entries()) {
    const index = cells.findIndex((cell) => cellId(cell) === id);
    if (index >= 0) return { page, index };
  }
  return null;
}

const without = (pages: LaunchpadPages, id: string): LaunchpadPages =>
  pages.map((page) => page.filter((cell) => cellId(cell) !== id));

const insert = (pages: LaunchpadPages, cell: LaunchpadCell, { page, index }: CellPlace) =>
  Array.from({ length: Math.max(pages.length, page + 1) }, (_, at) => {
    const cells = pages[at] ?? [];
    return at === page ? [...cells.slice(0, index), cell, ...cells.slice(index)] : cells;
  });

/** Moves a cell; `to.index` counts the cells of its new page without it. */
export function moveCell(
  pages: LaunchpadPages,
  id: string,
  to: CellPlace,
  perPage: number,
): LaunchpadPages {
  const from = findCell(pages, id);
  const cell = from && pages[from.page]?.[from.index];
  return cell ? settle(insert(without(pages, id), cell, to), perPage) : pages;
}

/** Drops one program on another, or on a folder. A folder does not go into another. */
export function joinCells(
  pages: LaunchpadPages,
  id: string,
  onto: string,
  { folderId, name, perPage }: { folderId: string; name: string; perPage: number },
): LaunchpadPages {
  if (id === onto) return pages;
  const from = findCell(pages, id);
  if (!from || isFolder(pages[from.page]?.[from.index]) || !findCell(pages, onto)) return pages;
  const joined = without(pages, id).map((page) =>
    page.map((cell): LaunchpadCell => {
      if (cellId(cell) !== onto) return cell;
      return isFolder(cell)
        ? { ...cell, apps: [...cell.apps, id] }
        : { kind: 'folder', id: folderId, name, apps: [cell, id] };
    }),
  );
  return settle(joined, perPage);
}

/** Takes a program out of its folder and puts it right after it. */
export function leaveFolder(
  pages: LaunchpadPages,
  folderId: string,
  app: string,
  perPage: number,
): LaunchpadPages {
  return settle(
    pages.map((page) =>
      page.flatMap((cell): LaunchpadCell[] => {
        if (!isFolder(cell) || cell.id !== folderId || !cell.apps.includes(app)) return [cell];
        return [...unfold({ ...cell, apps: cell.apps.filter((id) => id !== app) }), app];
      }),
    ),
    perPage,
  );
}

export const renameFolder = (pages: LaunchpadPages, id: string, name: string): LaunchpadPages =>
  pages.map((page) =>
    page.map((cell) => (isFolder(cell) && cell.id === id ? { ...cell, name } : cell)),
  );

const plain = (text: string): string =>
  text.normalize('NFD').replace(/\p{M}/gu, '').toLocaleLowerCase();

/** Names that begin with the words come first, then words that do, then the rest. */
export function searchApps<
  T extends { readonly name: string; readonly keywords?: readonly string[] },
>(apps: readonly T[], query: string): readonly T[] {
  const sought = plain(query.trim());
  if (!sought) return apps;
  const rank = ({ name, keywords = [] }: T): number => {
    const text = plain(name);
    if (text.startsWith(sought)) return 0;
    if (text.split(/[\s\-_.]+/).some((word) => word.startsWith(sought))) return 1;
    if (text.includes(sought)) return 2;
    return keywords.some((word) => plain(word).startsWith(sought)) ? 3 : 4;
  };
  return apps
    .map((app) => ({ app, order: rank(app) }))
    .filter(({ order }) => order < 4)
    .sort((a, b) => a.order - b.order || a.app.name.localeCompare(b.app.name))
    .map(({ app }) => app);
}

/** The cell an arrow key goes to; past the side of a page it is the same row of the next one. */
export function stepCell(
  pages: readonly (readonly unknown[])[],
  at: CellPlace,
  key: string,
  columns: number,
): CellPlace {
  const count = (page: number): number => pages[page]?.length ?? 0;
  const column = at.index % columns;
  const row = at.index - column;
  const on = (page: number, index: number): CellPlace =>
    page < 0 || page >= pages.length || count(page) === 0
      ? at
      : { page, index: Math.min(index, count(page) - 1) };
  switch (key) {
    case 'ArrowLeft':
      return column > 0 ? on(at.page, at.index - 1) : on(at.page - 1, row + columns - 1);
    case 'ArrowRight':
      return column < columns - 1 && at.index + 1 < count(at.page)
        ? on(at.page, at.index + 1)
        : on(at.page + 1, row);
    case 'ArrowUp':
      return at.index >= columns ? on(at.page, at.index - columns) : at;
    case 'ArrowDown':
      return row + columns < count(at.page) ? on(at.page, at.index + columns) : at;
    case 'Home':
      return on(at.page, 0);
    case 'End':
      return on(at.page, count(at.page) - 1);
    case 'PageUp':
      return on(at.page - 1, at.index);
    case 'PageDown':
      return on(at.page + 1, at.index);
    default:
      return at;
  }
}
