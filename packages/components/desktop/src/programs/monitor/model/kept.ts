/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { StorePort } from '../../../core/ports.js';
import { keepText, type Kept } from '../../keep/kept.js';
import { COLUMNS, FIRST_SORT, NAME, TABS, type Tab } from './columns.js';
import { SCOPES, type Scope, type Sort } from './rows.js';

/** How often it reads, in milliseconds. */
export const PERIODS = [1000, 2000, 5000] as const;
export type Period = (typeof PERIODS)[number];

/** What the icon in the dock shows while the monitor runs. */
export const ICONS = ['icon', 'cpu-usage', 'cpu-history', 'network', 'disk'] as const;
export type IconMode = (typeof ICONS)[number];

/** What stays from one day to the next. */
export interface MonitorKept {
  readonly tab: Tab;
  readonly scope: Scope;
  readonly period: Period;
  readonly sorts: Readonly<Record<Tab, Sort>>;
  /** Columns that are shown or hidden against what they are at first, as `cpu.nice`. */
  readonly columns: Readonly<Record<string, boolean>>;
  /** Of columns that the person made wider or narrower. */
  readonly widths: Readonly<Record<string, number>>;
  /** The graph of the disk: bytes, or how many times. */
  readonly diskBytes: boolean;
  readonly networkBytes: boolean;
  readonly icon: IconMode;
}

export const FIRST_KEPT: MonitorKept = {
  tab: 'cpu',
  scope: 'all',
  period: 2000,
  sorts: FIRST_SORT,
  columns: {},
  widths: {},
  diskBytes: true,
  networkBytes: true,
  icon: 'icon',
};

export const NARROWEST = 44;
export const WIDEST = 600;

const fields = (value: unknown): Readonly<Record<string, unknown>> =>
  typeof value === 'object' && value !== null ? Object.fromEntries(Object.entries(value)) : {};

function readSort(tab: Tab, value: unknown): Sort {
  const { column, down } = fields(value);
  const known =
    typeof column === 'string' && (column === NAME || COLUMNS[tab].some(({ id }) => id === column));
  return known && typeof down === 'boolean' ? { column, down } : FIRST_SORT[tab];
}

/** What cannot be used falls back by itself; null for a text of another program. */
function read(text: string): MonitorKept | null {
  let found: unknown;
  try {
    found = JSON.parse(text);
  } catch {
    return null;
  }
  const saved = fields(found);
  if (saved.version !== 1) return null;
  const sorts = fields(saved.sorts);
  const flag = (value: unknown, first: boolean): boolean =>
    typeof value === 'boolean' ? value : first;
  return {
    tab: TABS.find((tab) => tab === saved.tab) ?? FIRST_KEPT.tab,
    scope: SCOPES.find((scope) => scope === saved.scope) ?? FIRST_KEPT.scope,
    period: PERIODS.find((period) => period === saved.period) ?? FIRST_KEPT.period,
    sorts: {
      cpu: readSort('cpu', sorts.cpu),
      memory: readSort('memory', sorts.memory),
      energy: readSort('energy', sorts.energy),
      disk: readSort('disk', sorts.disk),
      network: readSort('network', sorts.network),
    },
    columns: Object.fromEntries(
      Object.entries(fields(saved.columns)).flatMap(([id, on]) =>
        typeof on === 'boolean' ? [[id, on]] : [],
      ),
    ),
    widths: Object.fromEntries(
      Object.entries(fields(saved.widths)).flatMap(([id, width]) =>
        typeof width === 'number' && width >= NARROWEST && width <= WIDEST ? [[id, width]] : [],
      ),
    ),
    diskBytes: flag(saved.diskBytes, true),
    networkBytes: flag(saved.networkBytes, true),
    icon: ICONS.find((icon) => icon === saved.icon) ?? FIRST_KEPT.icon,
  };
}

export const openKept = (port: StorePort): Kept<MonitorKept> =>
  keepText(port, {
    read,
    write: (state) => JSON.stringify({ version: 1, ...state }),
    first: () => FIRST_KEPT,
    empty: FIRST_KEPT,
    unread: 'The settings of the monitor cannot be read, and are left as they are.',
  });
