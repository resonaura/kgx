/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { createValue } from '../../core/value.js';
import type { SystemPromptOptions } from '../../core/system-dialogs.js';
import { say } from '../../locale/messages.js';
import type { Tell } from '../../locale/phrase.js';
import { dataText, textData } from '../notes/host.js';
import type { Attachment, Library } from '../notes/library/types.js';
import { EMPTY } from '../notes/library/types.js';
import { readMarkdown, readPlain, writeMarkdown, writePlain } from '../notes/text/markdown.js';
import { writeHtml } from '../notes/text/html.js';
import { insertObject } from '../notes/text/style.js';
import { newId, type Block, type Draft } from '../notes/text/types.js';
import { Writer } from '../notes/text/writer.js';
import {
  add,
  addFile,
  change,
  isEmpty,
  placesBy,
  remove,
  sized,
  titlesOf,
  type Order,
} from './library/change.js';
import type { StickiesStore } from './library/store.js';
import type { Manner, Paper, StickiesLibrary, Sticky } from './library/types.js';

/** The small window beside the notes. */
export type Panel = 'fonts' | 'colors';

export interface StickiesHost {
  /** Asks in a window of the system, for a note is too small for a question. */
  readonly ask: (question: SystemPromptOptions) => Promise<string | null>;
  /** Text files that the person chooses. */
  readonly open: () => Promise<readonly { readonly name: string; readonly data: string }[]>;
  /** Tells whether the person has saved it. */
  readonly save: (name: string, data: string) => Promise<boolean>;
  readonly copy: (text: string) => void;
  readonly paste?: () => string | null | Promise<string | null>;
  readonly openLink: (url: string) => void;
  /** Shows the sheet for printing. */
  readonly print?: (html: string, title: string) => void;
  /** Makes a picture small enough to be kept: a data URL. */
  readonly shrink: (bytes: Uint8Array, name: string) => Promise<string>;
  /** Brings the notes into the program Notes. */
  readonly toNotes?: (library: StickiesLibrary) => Promise<void>;
  /** Shows the window with letters or colors. */
  readonly panel: (which: Panel) => void;
}

export interface StickiesView {
  /** The note that had the keyboard last. */
  readonly active: string | null;
  /** The notes with a window. One can be put away until the program is opened again. */
  readonly shown: readonly string[];
  /** Rises when a note is to take the keyboard. */
  readonly writing: number;
  /** The notes ask to lie in a row, each at its place. */
  readonly row: { readonly turn: number; readonly at: ReadonlyMap<string, number> } | null;
}

/** What the desktop is told of the window of a note. */
export interface StickyWindow {
  readonly id: string;
  readonly title: string;
  readonly width: number;
  readonly height: number;
  readonly above: boolean;
  readonly rolled: boolean;
  readonly row?: { readonly turn: number; readonly at: number };
}

const reasonOf = (error: unknown): string =>
  error instanceof Error ? error.message : String(error);

export class StickiesSession {
  readonly view = createValue<StickiesView>({ active: null, shown: [], writing: 0, row: null });
  private readonly writers = new Map<string, Writer>();
  private readonly asking = new Set<string>();

  constructor(
    readonly store: StickiesStore,
    readonly host: StickiesHost,
    private readonly languages: () => readonly string[],
    private readonly now: () => number = Date.now,
  ) {}

  readonly t: Tell = (text, values) => say(this.languages(), text, values);

  get library(): StickiesLibrary {
    return this.store.state();
  }
  sticky(id: string | null = this.view.state().active): Sticky | undefined {
    return this.library.stickies.find((one) => one.id === id);
  }

  /** The text of a note. There is one for as long as the note is there. */
  writer(id: string): Writer | undefined {
    const known = this.writers.get(id);
    if (known) return known;
    const sticky = this.sticky(id);
    if (!sticky) return undefined;
    const made = new Writer(sticky.blocks, (blocks) =>
      this.store.set((library) =>
        change(library, id, (one) => ({ ...one, blocks, edited: this.now() })),
      ),
    );
    this.writers.set(id, made);
    return made;
  }

  /** The library as the text of Notes reads it: with the pictures that lie in it. */
  shelf(): Library {
    const { files } = this.library;
    if (this.shelved.files !== files) this.shelved = { ...this.shelved, files };
    return this.shelved;
  }
  private shelved: Library = { ...EMPTY, preferences: { ...EMPTY.preferences, maths: false } };

  /** The windows that there are to be. */
  windows(): readonly StickyWindow[] {
    const { shown, row } = this.view.state();
    const titles = titlesOf(this.library, this.t('Untitled'));
    return this.library.stickies.flatMap(({ id, width, height, above, rolled }) => {
      if (!shown.includes(id)) return [];
      const at = row?.at.get(id);
      return [
        {
          id,
          title: titles.get(id) ?? '',
          width,
          height,
          above,
          rolled,
          ...(row && at !== undefined ? { row: { turn: row.turn, at } } : {}),
        },
      ];
    });
  }

  private set(next: Partial<StickiesView>): void {
    this.view.set((view) => ({ ...view, ...next }));
  }

  /** Brings all notes to the desktop. There is one to write in even where there are none. */
  show(): void {
    if (this.library.stickies.length === 0) this.create();
    this.set({ shown: this.library.stickies.map(({ id }) => id) });
  }

  /** The windows are gone, and the notes stay. */
  away(id?: string): void {
    const { shown } = this.view.state();
    this.set({ shown: id === undefined ? [] : shown.filter((one) => one !== id) });
  }

  activate(id: string): void {
    if (this.view.state().active !== id) this.set({ active: id });
  }

  create(blocks?: readonly Block[]): string {
    const [library, id] = add(this.library, this.now(), blocks ? { blocks } : {});
    this.store.set(() => library);
    const { shown, writing } = this.view.state();
    this.set({ shown: [...shown, id], active: id, writing: writing + 1 });
    return id;
  }

  change(how: Partial<Omit<Sticky, 'id' | 'blocks'>>, id?: string): void {
    const sticky = this.sticky(id);
    if (!sticky) return;
    this.store.set((library) => change(library, sticky.id, (one) => sized({ ...one, ...how })));
  }

  paint(paper: Paper): void {
    this.change({ paper });
  }

  roll(id?: string): void {
    const sticky = this.sticky(id);
    if (sticky) this.change({ rolled: !sticky.rolled }, sticky.id);
  }
  rollAll(rolled: boolean): void {
    this.store.set((library) => ({
      ...library,
      stickies: library.stickies.map((one) => ({ ...one, rolled })),
    }));
  }

  /** New notes are like this one. */
  likeThis(): void {
    const sticky = this.sticky();
    if (!sticky) return;
    const { paper, above, clear, width, height } = sticky;
    const manner: Manner = { paper, above, clear, width, height };
    this.store.set((library) => ({ ...library, manner }));
  }

  arrange(order: Order): void {
    const [language] = this.languages();
    const { compare } = new Intl.Collator(language, { numeric: true, sensitivity: 'base' });
    // A later turn has to be a greater one, also when the program was started again.
    const turn = Math.max(this.now(), (this.view.state().row?.turn ?? 0) + 1);
    this.set({ row: { turn, at: placesBy(this.library, order, compare) } });
  }

  act(how: (draft: Draft) => Draft): void {
    const { active, writing } = this.view.state();
    const writer = active === null ? undefined : this.writer(active);
    if (!writer) return;
    writer.act(how);
    this.set({ writing: writing + 1 });
  }

  private drop(id: string): void {
    this.writers.delete(id);
    this.away(id);
    this.store.set((library) => remove(library, id));
    if (this.view.state().active === id) this.set({ active: null });
  }

  /** Takes a note from the desktop for good. One with something in it is asked about first. */
  async close(id: string | null = this.view.state().active): Promise<void> {
    const sticky = this.sticky(id);
    if (!sticky || this.asking.has(sticky.id)) return;
    if (isEmpty(sticky)) return this.drop(sticky.id);
    this.asking.add(sticky.id);
    try {
      const answer = await this.host.ask({
        title: this.t('Are you sure you want to discard this Stickies note?'),
        description: this.t('If you don’t save this note, its contents will be lost.'),
        actions: [
          { id: 'delete', label: this.t('Delete Note'), variant: 'destructive' },
          { id: 'cancel', label: this.t('Cancel'), variant: 'secondary' },
          { id: 'save', label: this.t('Save…'), variant: 'primary' },
        ],
      });
      if (answer === 'delete' || (answer === 'save' && (await this.export('markdown', sticky.id))))
        this.drop(sticky.id);
    } catch (error) {
      await this.tell(error);
    } finally {
      this.asking.delete(sticky.id);
    }
  }

  private async tell(error: unknown): Promise<void> {
    await this.host.ask({
      title: this.t('That did not work.'),
      description: reasonOf(error),
      actions: [{ id: 'ok', label: this.t('OK'), variant: 'primary' }],
    });
  }
  private async try(work: () => Promise<void>): Promise<void> {
    try {
      await work();
    } catch (error) {
      await this.tell(error);
    }
  }

  /** Gives the person the text as a file; tells whether it was taken. */
  private async export(as: 'text' | 'markdown', id?: string): Promise<boolean> {
    const sticky = this.sticky(id);
    if (!sticky) return false;
    const title = titlesOf(this.library, this.t('Untitled')).get(sticky.id) ?? '';
    const name = title.replaceAll(/[\\/:*?"<>|]/g, ' ').trim();
    const nameOf = (file: string): string => this.library.files[file]?.name ?? '';
    return as === 'text'
      ? this.host.save(`${name}.txt`, textData('text/plain', writePlain(sticky.blocks, nameOf)))
      : this.host.save(
          `${name}.md`,
          textData('text/markdown', writeMarkdown(sticky.blocks, nameOf)),
        );
  }
  print(id?: string): void {
    const sticky = this.sticky(id);
    if (!sticky) return;
    const title = titlesOf(this.library, this.t('Untitled')).get(sticky.id) ?? '';
    const { files } = this.library;
    this.host.print?.(
      writeHtml(
        title,
        sticky.blocks,
        (file) => files[file]?.name ?? '',
        (file) => files[file]?.data,
      ),
      title,
    );
  }
  exportText(): Promise<void> {
    return this.try(async () => void (await this.export('text')));
  }
  importTexts(): Promise<void> {
    return this.try(async () => {
      for (const { name, data } of await this.host.open()) {
        const read = /\.(md|markdown)$/i.test(name) ? readMarkdown : readPlain;
        this.create(read(dataText(data)));
      }
    });
  }

  async exportToNotes(): Promise<void> {
    const { toNotes } = this.host;
    if (!toNotes) return;
    await this.try(async () => {
      const answer = await this.host.ask({
        title: this.t('Export all Stickies to Notes?'),
        description: this.t(
          'Copies of all notes go to Notes, into a folder for each color. The notes on the desktop stay.',
        ),
        actions: [
          { id: 'cancel', label: this.t('Cancel'), variant: 'secondary' },
          { id: 'export', label: this.t('Export All'), variant: 'primary' },
        ],
      });
      if (answer === 'export') await toNotes(this.library);
    });
  }

  /** Puts pictures into a note, where one writes. */
  attach(
    id: string,
    pictures: readonly { readonly name: string; readonly bytes: Uint8Array }[],
  ): Promise<void> {
    return this.try(async () => {
      for (const { name, bytes } of pictures) {
        const data = await this.host.shrink(bytes, name);
        const mime = data.slice('data:'.length, data.indexOf(';'));
        const file: Attachment = { id: newId(), name, mime, size: data.length, data };
        this.store.set((library) => addFile(library, file));
        this.writer(id)?.act((draft) =>
          insertObject(draft, { id: newId(), type: 'file', file: file.id, small: false }),
        );
      }
    });
  }
}
