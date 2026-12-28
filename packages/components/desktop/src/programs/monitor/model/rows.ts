/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { Row } from './derive.js';

export const SCOPES = ['mine', 'all', 'tree', 'active', 'inactive', 'windowed', 'gpu'] as const;
export type Scope = (typeof SCOPES)[number];

export interface Sort {
  readonly column: string;
  readonly down: boolean;
}

export interface ShownRow {
  readonly row: Row;
  readonly depth: number;
  /** Whether what it started is shown under it; `null` where it started nothing. */
  readonly open: boolean | null;
}

/** Below this a process counts as one that does nothing. */
const ACTIVE = 0.05;

const inScope = (row: Row, scope: Scope): boolean => {
  switch (scope) {
    case 'mine':
      return row.own;
    case 'active':
      return (row.cpu ?? 0) >= ACTIVE || row.state === 'running';
    case 'inactive':
      return (row.cpu ?? 0) < ACTIVE && row.state !== 'running';
    case 'windowed':
      return row.windowed;
    case 'gpu':
      return row.gpu !== null && (row.gpuMs ?? 0) > 0;
    case 'all':
    case 'tree':
      return true;
  }
};

/** Whether each word of the query is in the name, the number, the user or the command. */
export function matchesQuery(row: Row, query: string): boolean {
  const words = query.trim().toLocaleLowerCase().split(/\s+/).filter(Boolean);
  if (words.length === 0) return true;
  const text = `${row.name} ${row.pid} ${row.user} ${row.command}`.toLocaleLowerCase();
  return words.every((word) => text.includes(word));
}

export type SortValue = (row: Row) => string | number | null;

/** What is not known is last in both directions, and equal ones keep to their numbers. */
export function compareRows(value: SortValue, down: boolean): (a: Row, b: Row) => number {
  const sign = down ? -1 : 1;
  return (a, b) => {
    const left = value(a);
    const right = value(b);
    if (left === null || right === null) {
      if (left !== right) return left === null ? 1 : -1;
      return a.pid - b.pid;
    }
    const order =
      typeof left === 'number' && typeof right === 'number'
        ? left - right
        : String(left).localeCompare(String(right), undefined, { sensitivity: 'base' });
    return order === 0 ? a.pid - b.pid : order * sign;
  };
}

export interface RowsWish {
  readonly scope: Scope;
  readonly query: string;
  readonly value: SortValue;
  readonly down: boolean;
  /** The processes whose children are out of sight. */
  readonly closed: ReadonlySet<number>;
}

/** The lines of the table: those the person asks for, in their order, as a tree where they want. */
export function shownRows(
  rows: readonly Row[],
  { scope, query, value, down, closed }: RowsWish,
): readonly ShownRow[] {
  const order = compareRows(value, down);
  if (scope !== 'tree') {
    return rows
      .filter((row) => inScope(row, scope) && matchesQuery(row, query))
      .sort(order)
      .map((row) => ({ row, depth: 0, open: null }));
  }
  const byPid = new Map(rows.map((row) => [row.pid, row]));
  const wanted = new Set<number>();
  for (const row of rows) {
    if (!matchesQuery(row, query)) continue;
    // A line stays with those that it hangs on.
    for (let at: Row | undefined = row; at && !wanted.has(at.pid); at = byPid.get(at.parent)) {
      wanted.add(at.pid);
    }
  }
  const children = new Map<number, Row[]>();
  const roots: Row[] = [];
  for (const row of rows) {
    if (!wanted.has(row.pid)) continue;
    if (row.parent === row.pid || !byPid.has(row.parent)) roots.push(row);
    else {
      const list = children.get(row.parent);
      if (list) list.push(row);
      else children.set(row.parent, [row]);
    }
  }
  const shown: ShownRow[] = [];
  // A list of what waits, and no calls in calls: a chain of processes can be long.
  const waiting = roots
    .sort(order)
    .reverse()
    .map((row) => ({ row, depth: 0 }));
  for (let next = waiting.pop(); next; next = waiting.pop()) {
    const under = children.get(next.row.pid);
    const open = under ? query.trim() !== '' || !closed.has(next.row.pid) : null;
    shown.push({ ...next, open });
    if (!under || !open) continue;
    const { depth } = next;
    for (const row of under.sort(order).reverse()) waiting.push({ row, depth: depth + 1 });
  }
  return shown;
}

export interface Chosen {
  readonly pids: ReadonlySet<number>;
  /** Where a range begins. */
  readonly anchor: number | null;
}

export const NOBODY: Chosen = { pids: new Set(), anchor: null };

/** A press on a line: alone, with Shift for all up to it, or with Command for one more or less. */
export function choose(
  chosen: Chosen,
  shown: readonly ShownRow[],
  pid: number,
  how: 'one' | 'range' | 'toggle',
): Chosen {
  if (how === 'toggle') {
    const pids = new Set(chosen.pids);
    if (!pids.delete(pid)) pids.add(pid);
    return { pids, anchor: pid };
  }
  const from = shown.findIndex(({ row }) => row.pid === chosen.anchor);
  const to = shown.findIndex(({ row }) => row.pid === pid);
  if (how === 'one' || from < 0 || to < 0) return { pids: new Set([pid]), anchor: pid };
  const range = shown.slice(Math.min(from, to), Math.max(from, to) + 1);
  return { pids: new Set(range.map(({ row }) => row.pid)), anchor: chosen.anchor };
}
