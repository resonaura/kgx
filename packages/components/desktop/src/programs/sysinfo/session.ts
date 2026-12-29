/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { createValue } from '../../core/value.js';
import { phrase, type Said } from '../../locale/phrase.js';
import {
  GROUP_IDS,
  SECTIONS,
  type GroupId,
  type InfoItem,
  type InfoTable,
  type SectionId,
  type SystemInfoPort,
  type Value,
} from './model.js';
import { itemText, reportData, reportText, type Report, type Words } from './words.js';

export interface InfoLook {
  readonly section: SectionId;
  readonly open: readonly GroupId[];
  readonly item: string | null;
  readonly query: string;
  readonly sort: { readonly column: string; readonly down: boolean } | null;
  readonly sidebar: boolean;
  /** How high the table is; the rest is for what is known of the thing that is chosen. */
  readonly table: number;
  readonly known: Readonly<Partial<Record<SectionId, InfoTable>>>;
  readonly reading: readonly SectionId[];
  readonly exporting: boolean;
  readonly trouble: Said | null;
}

export interface InfoHost {
  readonly copy: (text: string) => void;
  readonly save?: (name: string, text: string) => Promise<void>;
}

const FAILED: InfoTable = { items: [], note: phrase('This information cannot be read.') };

const keyOf = (value: Value | undefined): string | number =>
  value === undefined
    ? ''
    : typeof value === 'string'
      ? value
      : 'bytes' in value
        ? value.bytes
        : 'date' in value
          ? value.date
          : value.text;

export class InfoSession {
  readonly view = createValue<InfoLook>({
    section: 'overview',
    open: GROUP_IDS,
    item: null,
    query: '',
    sort: null,
    sidebar: true,
    table: 230,
    known: {},
    reading: [],
    exporting: false,
    trouble: null,
  });
  private turn = 0;

  constructor(
    readonly port: SystemInfoPort,
    readonly host: InfoHost,
  ) {}

  set(patch: Partial<InfoLook>): void {
    this.view.set((state) => ({ ...state, ...patch }));
  }

  go(section: SectionId): void {
    this.set({ section, item: null, query: '', sort: null });
    this.want(section);
  }
  /** Reads a section that is not known yet. */
  want(section: SectionId): void {
    const { known, reading } = this.view.state();
    if (!known[section] && !reading.includes(section)) void this.read(section);
  }
  private async read(section: SectionId): Promise<InfoTable> {
    const { turn } = this;
    this.view.set((state) => ({ ...state, reading: [...state.reading, section] }));
    let table: InfoTable;
    try {
      table = await this.port.read(section);
    } catch {
      // One thing that cannot be read does not keep the others from being told.
      table = FAILED;
    }
    // Somebody asked for newer answers in the meantime.
    if (turn === this.turn)
      this.view.set((state) => ({
        ...state,
        known: { ...state.known, [section]: table },
        reading: state.reading.filter((one) => one !== section),
      }));
    return table;
  }
  refresh(): void {
    this.turn += 1;
    this.set({ known: {}, reading: [] });
    this.want(this.view.state().section);
  }

  get table(): InfoTable | undefined {
    const { known, section } = this.view.state();
    return known[section];
  }
  /** What is shown of the section, in the order that was asked for. */
  get items(): readonly InfoItem[] {
    const { query, sort } = this.view.state();
    const wanted = query.trim().toLowerCase();
    const found = (this.table?.items ?? []).filter(
      ({ name, cells = {} }) =>
        wanted === '' ||
        [name, ...Object.values(cells)].some((one) =>
          String(keyOf(one)).toLowerCase().includes(wanted),
        ),
    );
    if (!sort) return found;
    const { column, down } = sort;
    const of = ({ name, cells }: InfoItem): string | number =>
      keyOf(column === 'name' ? name : cells?.[column]);
    const ordered = found.toSorted((one, other) => {
      const a = of(one);
      const b = of(other);
      return typeof a === 'number' && typeof b === 'number'
        ? a - b
        : String(a).localeCompare(String(b), undefined, { numeric: true, sensitivity: 'base' });
    });
    return down ? ordered.toReversed() : ordered;
  }
  get item(): InfoItem | undefined {
    const { item } = this.view.state();
    const { items } = this;
    return items.find(({ id }) => id === item) ?? items[0];
  }
  step(by: number): void {
    const { items, item } = this;
    const at = item ? items.indexOf(item) : -1;
    const next = items[Math.max(0, Math.min(items.length - 1, at + by))];
    if (next) this.set({ item: next.id });
  }
  /** The first press sorts, the next turns it around, and the third leaves it as it was told. */
  sortBy(column: string): void {
    const { sort } = this.view.state();
    this.set({
      sort:
        sort?.column !== column
          ? { column, down: false }
          : sort.down
            ? null
            : { column, down: true },
    });
  }

  copy(words: Words): void {
    const { item } = this;
    if (item) this.host.copy(itemText(item, words));
  }

  /** Reads all that is not known yet, a few at a time. */
  async report(): Promise<Report> {
    const waiting = [...SECTIONS];
    const found = new Map<SectionId, InfoTable>();
    const work = async (): Promise<void> => {
      for (let id = waiting.shift(); id !== undefined; id = waiting.shift())
        found.set(id, this.view.state().known[id] ?? (await this.read(id)));
    };
    await Promise.all([work(), work(), work()]);
    return SECTIONS.flatMap((id) => {
      const table = found.get(id);
      return table ? [{ id, table }] : [];
    });
  }
  async export(as: 'data' | 'text', words: Words): Promise<void> {
    const { save } = this.host;
    if (!save || this.view.state().exporting) return;
    this.set({ exporting: true, trouble: null });
    try {
      const report = await this.report();
      await (as === 'text'
        ? save('System Report.txt', reportText(report, words))
        : save('System Report.spx', reportData(report, Date.now())));
    } catch (error) {
      this.set({
        trouble: error instanceof Error ? error.message : phrase('The report cannot be saved.'),
      });
    } finally {
      this.set({ exporting: false });
    }
  }
}
