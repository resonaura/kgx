/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { Message } from '../../../locale/i18n.js';
import type { Row } from './derive.js';
import type { Formats } from './formats.js';
import type { Sort, SortValue } from './rows.js';

export const TABS = ['cpu', 'memory', 'energy', 'disk', 'network'] as const;
export type Tab = (typeof TABS)[number];

export const TAB_NAMES: Readonly<Record<Tab, Message>> = {
  cpu: 'CPU',
  memory: 'Memory',
  energy: 'Energy',
  disk: 'Disk',
  network: 'Network',
};

export interface Column {
  readonly id: string;
  readonly label: Message;
  readonly width: number;
  readonly value: SortValue;
  /** `yes` and `no` go through the words of the person; the rest is a number or a name already. */
  readonly text: (row: Row, formats: Formats, yes: (on: boolean) => string) => string;
  /** Numbers stand at the right side. */
  readonly left?: boolean;
  /** Not among those that show before the person asks for them. */
  readonly extra?: boolean;
}

export const NAME = 'name';
export const NAME_WIDTH = 200;

const count = (
  id: string,
  label: Message,
  width: number,
  value: (row: Row) => number | null,
  extra = false,
): Column => ({
  id,
  label,
  width,
  value,
  text: (row, formats) => formats.number(value(row)),
  extra,
});
const bytes = (
  id: string,
  label: Message,
  width: number,
  value: (row: Row) => number | null,
  extra = false,
): Column => ({
  id,
  label,
  width,
  value,
  text: (row, formats) => formats.bytes(value(row)),
  extra,
});
const tenth = (
  id: string,
  label: Message,
  width: number,
  value: (row: Row) => number | null,
  extra = false,
): Column => ({
  id,
  label,
  width,
  value,
  text: (row, formats) => formats.number(value(row), 1),
  extra,
});
const time = (
  id: string,
  label: Message,
  width: number,
  value: (row: Row) => number | null,
): Column => ({ id, label, width, value, text: (row, formats) => formats.time(value(row)) });
const flag = (id: string, label: Message, width: number, value: (row: Row) => boolean): Column => ({
  id,
  label,
  width,
  value: (row) => (value(row) ? 1 : 0),
  text: (row, _formats, yes) => yes(value(row)),
});

const PID: Column = {
  id: 'pid',
  label: 'PID',
  width: 70,
  value: ({ pid }) => pid,
  // The number of a process is a name: it has no signs between thousands.
  text: ({ pid }) => String(pid),
};
const USER: Column = {
  id: 'user',
  label: 'User',
  width: 90,
  value: ({ user }) => user,
  text: ({ user }) => user,
  left: true,
};
const KIND: Column = {
  id: 'kind',
  label: 'Kind',
  width: 90,
  value: ({ kind }) => kind,
  text: ({ kind }) => kind,
  left: true,
};
const more = (column: Column): Column => ({ ...column, extra: true });

const THREADS = count('threads', 'Threads', 74, ({ threads }) => threads);
const CPU = tenth('cpu', '% CPU', 70, ({ cpu }) => cpu);
const MEMORY = bytes('memory', 'Memory', 86, ({ memory }) => memory);

export const COLUMNS: Readonly<Record<Tab, readonly Column[]>> = {
  cpu: [
    CPU,
    time('cpuTime', 'CPU Time', 92, ({ cpuMs }) => cpuMs),
    THREADS,
    count('wakes', 'Idle Wake Ups', 104, ({ wakes }) => wakes),
    tenth('gpu', '% GPU', 70, ({ gpu }) => gpu),
    time('gpuTime', 'GPU Time', 92, ({ gpuMs }) => gpuMs),
    PID,
    USER,
    KIND,
    more(MEMORY),
    count('nice', 'Nice', 60, ({ nice }) => nice, true),
  ],
  memory: [
    MEMORY,
    THREADS,
    count('ports', 'Ports', 66, ({ descriptors }) => descriptors),
    PID,
    USER,
    bytes('shared', 'Shared Memory', 110, ({ shared }) => shared),
    bytes('swap', 'Swap Used', 86, ({ swap }) => swap),
    bytes('resident', 'Real Memory', 100, ({ resident }) => resident, true),
    bytes('virtual', 'Virtual Memory', 110, (row) => row.virtual, true),
    more(CPU),
    more(KIND),
  ],
  energy: [
    tenth('energy', 'Energy Impact', 104, ({ energy }) => energy),
    tenth('energyTotal', '12 hr Power', 92, ({ energyTotal }) => energyTotal),
    tenth('energyAverage', 'Avg Energy Impact', 126, ({ energyAverage }) => energyAverage),
    flag('awake', 'Preventing Sleep', 120, ({ keepsAwake }) => keepsAwake),
    flag('nap', 'App Nap', 76, ({ throttled }) => throttled),
    USER,
    more(PID),
    more(CPU),
  ],
  disk: [
    bytes('written', 'Bytes Written', 104, ({ writtenBytes }) => writtenBytes),
    bytes('read', 'Bytes Read', 104, ({ readBytes }) => readBytes),
    PID,
    USER,
    count('readOps', 'Read Operations', 124, ({ readOps }) => readOps),
    count('writeOps', 'Write Operations', 128, ({ writeOps }) => writeOps),
    more(KIND),
  ],
  network: [
    bytes('sent', 'Sent Bytes', 96, ({ sentBytes }) => sentBytes),
    bytes('received', 'Rcvd Bytes', 96, ({ receivedBytes }) => receivedBytes),
    count('sentPackets', 'Sent Packets', 100, ({ sentPackets }) => sentPackets),
    count('receivedPackets', 'Rcvd Packets', 104, ({ receivedPackets }) => receivedPackets),
    PID,
    USER,
    more(KIND),
  ],
};

export const FIRST_SORT: Readonly<Record<Tab, Sort>> = {
  cpu: { column: 'cpu', down: true },
  memory: { column: 'memory', down: true },
  energy: { column: 'energy', down: true },
  disk: { column: 'written', down: true },
  network: { column: 'sent', down: true },
};

/** The columns that the person sees: `changed` has those that differ from the first ones. */
export const shownColumns = (
  tab: Tab,
  changed: Readonly<Record<string, boolean>>,
): readonly Column[] =>
  COLUMNS[tab].filter((column) => changed[`${tab}.${column.id}`] ?? column.extra !== true);

export const sortValue = (tab: Tab, id: string): SortValue =>
  id === NAME
    ? ({ name }) => name
    : (COLUMNS[tab].find((column) => column.id === id)?.value ?? (({ pid }) => pid));

/** Numbers begin with the largest, names with the first. */
export const nextSort = (tab: Tab, sort: Sort, column: string): Sort =>
  sort.column === column
    ? { column, down: !sort.down }
    : {
        column,
        down: column !== NAME && COLUMNS[tab].find(({ id }) => id === column)?.left !== true,
      };
