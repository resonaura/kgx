/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import {
  findStorage,
  type StorageFind,
  type StorageNote,
  type StoragePort,
  type StorageWatch,
} from '../../core/storage.js';
import { createValue } from '../../core/value.js';
import type { Phrase, Said } from '../../locale/phrase.js';

/** Something that takes a while, with what it told on its way. */
export interface DiskTask {
  readonly title: Phrase;
  readonly lines: readonly Said[];
  /** From 0 to 1; left out where nobody can say. */
  readonly share?: number;
  readonly end: 'running' | 'done' | 'failed' | 'stopped';
  readonly mayStop: boolean;
}

export type DiskDialog =
  | { readonly kind: 'check' | 'erase' | 'partition' | 'restore' | 'unlock'; readonly id: string }
  | { readonly kind: 'info' | 'snapshot'; readonly id: string }
  | {
      readonly kind: 'remove-snapshots';
      readonly id: string;
      readonly snapshots: readonly string[];
    }
  | { readonly kind: 'image'; readonly from?: string }
  | { readonly kind: 'image-password'; readonly path: string };

export interface DiskLook {
  readonly chosen: string | null;
  readonly devices: boolean;
  readonly sidebar: boolean;
  readonly folded: readonly string[];
  readonly dialog: DiskDialog | null;
  readonly task: DiskTask | null;
  readonly trouble: Said | null;
}

export interface DiskHost {
  readonly dialogs?: {
    readonly openPaths: (options: {
      readonly directories?: boolean;
      readonly prompt: string;
    }) => Promise<readonly string[] | null>;
    readonly savePath: (options: {
      readonly title: string;
      readonly defaultName: string;
    }) => Promise<string | null>;
  };
  readonly copy: (text: string) => void;
  /** Shows a folder in Files. */
  readonly show?: (path: string) => void;
}

export const IMAGE_ENDING = 'img';
const reasonOf = (error: unknown): string =>
  error instanceof Error ? error.message : String(error);

export class DiskSession {
  readonly view = createValue<DiskLook>({
    chosen: null,
    devices: true,
    sidebar: true,
    folded: [],
    dialog: null,
    task: null,
    trouble: null,
  });
  private stopper: AbortController | undefined;

  constructor(
    readonly storage: StoragePort,
    readonly host: DiskHost,
  ) {}

  set(next: Partial<DiskLook>): void {
    this.view.set((view) => ({ ...view, ...next }));
  }

  /** What is chosen, or the first volume of the system where nothing is, or where it is gone. */
  get found(): StorageFind | undefined {
    const state = this.storage.state();
    const own = findStorage(state, this.view.state().chosen);
    if (own) return own;
    const [disk] = state.disks;
    const part = disk?.parts.find(({ volumes }) => volumes.some(({ system }) => system));
    const volume = part?.volumes.find(({ system }) => system);
    if (!disk) return undefined;
    return part && volume ? { disk, part, volume } : { disk };
  }

  idOf(find: StorageFind): string {
    return find.volume?.id ?? find.part?.id ?? find.disk.id;
  }

  fold(id: string): void {
    const { folded } = this.view.state();
    this.set({
      folded: folded.includes(id) ? folded.filter((one) => one !== id) : [...folded, id],
    });
  }

  attempt(work: () => Promise<unknown>): void {
    this.set({ trouble: null });
    work().catch((error: unknown) => this.set({ trouble: reasonOf(error) }));
  }
  refresh(): void {
    this.attempt(this.storage.refresh);
  }

  toggleMount({ volume }: StorageFind): void {
    if (!volume) return;
    if (volume.path !== undefined) this.attempt(() => this.storage.unmount(volume.id));
    else if (volume.locked) this.set({ dialog: { kind: 'unlock', id: volume.id } });
    else this.attempt(() => this.storage.mount(volume.id));
  }

  /** Does something that takes a while, and shows how it goes. Only one at a time. */
  async run(
    title: Phrase,
    work: (watch: StorageWatch) => Promise<boolean | void>,
    mayStop = false,
  ): Promise<boolean> {
    if (this.view.state().task?.end === 'running') return false;
    const stopper = new AbortController();
    this.stopper = stopper;
    this.set({ dialog: null, trouble: null, task: { title, lines: [], end: 'running', mayStop } });
    const change = (next: (task: DiskTask) => DiskTask): void =>
      this.view.set((view) => (view.task ? { ...view, task: next(view.task) } : view));
    const tell = ({ text, share }: StorageNote): void =>
      change((task) => ({
        ...task,
        lines: text === '' ? task.lines : [...task.lines, text],
        ...(share === undefined ? {} : { share }),
      }));
    const end = (state: DiskTask['end'], line?: Said): boolean => {
      change((task) => ({
        ...task,
        end: state,
        ...(state === 'done' ? { share: 1 } : {}),
        lines: line === undefined ? task.lines : [...task.lines, line],
      }));
      return state === 'done';
    };
    try {
      const good = await work({ tell, signal: stopper.signal });
      return end(good === false ? 'failed' : 'done');
    } catch (error) {
      return stopper.signal.aborted ? end('stopped') : end('failed', reasonOf(error));
    }
  }
  stop(): void {
    this.stopper?.abort();
  }
  closeTask(): void {
    if (this.view.state().task?.end !== 'running') this.set({ task: null });
  }

  async openImage(path?: string): Promise<void> {
    const open = this.storage.openImage;
    if (!open) return;
    const paths =
      path === undefined ? await this.host.dialogs?.openPaths({ prompt: 'Open' }) : [path];
    for (const one of paths ?? []) await this.tryImage(one);
  }
  async tryImage(path: string, password?: string): Promise<boolean> {
    try {
      await this.storage.openImage?.(path, password);
      const disk = this.storage.state().disks.find(({ file }) => file === path);
      this.set({ dialog: null, trouble: null, ...(disk ? { chosen: disk.id } : {}) });
      return true;
    } catch (error) {
      const reason = reasonOf(error);
      if (password === undefined && reason === 'This disk opens only with a password.')
        this.set({ dialog: { kind: 'image-password', path } });
      else this.set({ trouble: reason });
      return false;
    }
  }
  /** Makes an image of a folder that the person points at. */
  async imageOfFolder(): Promise<void> {
    const [from] =
      (await this.host.dialogs?.openPaths({ directories: true, prompt: 'Open' })) ?? [];
    if (from !== undefined) this.set({ dialog: { kind: 'image', from } });
  }
}
