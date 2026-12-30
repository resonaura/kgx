/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import type { HostKeyEvent } from '@kgx/host';
import { searchApps } from '@kgx/shell';
import type { AppsLayout } from '../../system/apps.js';
import { useApps, type AppView } from '../context.js';
import { groupOf, groupsOf, type AppGroup, type GroupId } from './groups.js';

/** Where an arrow leads among `count` programs that stand in `columns`. */
export function step(at: number, key: string, columns: number, count: number): number {
  if (count === 0) return -1;
  if (at < 0) return 0;
  const lastRow = Math.floor((count - 1) / columns);
  const row = Math.floor(at / columns);
  switch (key) {
    case 'ArrowRight':
      return Math.min(count - 1, at + 1);
    case 'ArrowLeft':
      return Math.max(0, at - 1);
    case 'ArrowDown':
      return row === lastRow ? at : Math.min(count - 1, at + columns);
    case 'ArrowUp':
      return row === 0 ? at : at - columns;
    case 'Home':
      return 0;
    case 'End':
      return count - 1;
    default:
      return at;
  }
}

export interface AppsSearch {
  readonly query: string;
  readonly groups: readonly AppGroup[];
  readonly group: GroupId | null;
  readonly shown: readonly AppView[];
  readonly chosen: string | null;
  readonly write: (query: string) => void;
  readonly pick: (group: GroupId | null) => void;
  readonly choose: (id: string) => void;
  readonly keys: (event: HostKeyEvent) => void;
  readonly start: () => void;
}

/** What is searched, what is shown of it, and which program the return key opens. */
export function useAppsSearch({
  open,
  layout,
  columns,
  onLaunch,
}: {
  readonly open: boolean;
  readonly layout: AppsLayout;
  readonly columns: number;
  readonly onLaunch: (id: string) => void;
}): AppsSearch {
  const { all } = useApps();
  const [query, setQuery] = React.useState('');
  const [group, setGroup] = React.useState<GroupId | null>(null);
  const [wanted, setWanted] = React.useState<string | null>(null);
  const [was, setWas] = React.useState(open);
  // It begins anew each time, and not while it still goes away.
  if (was !== open) {
    setWas(open);
    if (open) {
      setQuery('');
      setGroup(null);
      setWanted(null);
    }
  }
  const sought = query.trim() !== '';
  const groups = React.useMemo(() => groupsOf(all), [all]);
  const shown = React.useMemo(() => {
    if (sought) return searchApps(all, query);
    const list = group === null ? all : all.filter((app) => groupOf(app.categories).id === group);
    return [...list].sort((a, b) => a.name.localeCompare(b.name));
  }, [all, group, query, sought]);
  const at = shown.findIndex(({ id }) => id === wanted);
  // A search always has one that the return key opens.
  const chosen = (at < 0 ? (sought ? shown[0]?.id : null) : wanted) ?? null;

  const start = (): void => {
    if (chosen !== null) onLaunch(chosen);
  };
  const keys = (event: HostKeyEvent): void => {
    const { key } = event;
    if (event.altKey || event.metaKey || event.ctrlKey) return;
    if (key === 'Tab') {
      const ids = [null, ...groups.map(({ id }) => id)];
      const next = ids.indexOf(group) + (event.shiftKey ? -1 : 1);
      pick(ids[(next + ids.length) % ids.length] ?? null);
    } else if (key.startsWith('Arrow') || key === 'Home' || key === 'End') {
      // In a search the arrows aside belong to the text until something was chosen by them.
      const aside = key !== 'ArrowDown' && key !== 'ArrowUp';
      if (aside && (layout === 'list' || (sought && wanted === null))) return;
      const from = shown.findIndex(({ id }) => id === chosen);
      setWanted(shown[step(from, key, layout === 'list' ? 1 : columns, shown.length)]?.id ?? null);
    } else return;
    event.preventDefault();
    event.stopPropagation();
  };
  const write = (next: string): void => {
    setQuery(next);
    setWanted(null);
  };
  const pick = (next: GroupId | null): void => {
    setGroup(next);
    setQuery('');
    setWanted(null);
  };
  return { query, groups, group, shown, chosen, write, pick, choose: setWanted, keys, start };
}
