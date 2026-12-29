/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { MediaBridge, MediaEntry } from '../media/types.js';
import {
  DEFAULT_PHOTO_EDIT,
  ViewerSession,
  type PhotoEditState,
  type ViewerState,
} from '../viewer/index.js';

/**
 * Where one photo lies to be seen and worked on. It is a viewer whose changes do not go into the
 * file: the photo comes with what was done to it before, and the library writes down what is new.
 */
export class PhotoDesk extends ViewerSession {
  private edit: PhotoEditState | null = null;

  constructor(read: MediaBridge['read']) {
    super({ read });
    this.set({ sidebar: false, inspector: false });
  }

  /** Lays another photo on it. Nothing is asked: what was not kept was given up. */
  async lay(entry: MediaEntry, edit: PhotoEditState | null): Promise<void> {
    this.edit = edit;
    this.set({ dirty: false, cropping: false, markupOpen: false, comparing: false });
    if (this.state().activeId === entry.id) this.put(edit);
    else await this.openEntry(entry, [entry]);
  }

  protected override first(): Partial<ViewerState> {
    return { photoEdit: this.edit ?? DEFAULT_PHOTO_EDIT };
  }

  /** As it was, or as another photo is. */
  put(edit: PhotoEditState | null): void {
    this.edit = edit;
    this.resetHistory();
    this.set({ photoEdit: edit ?? DEFAULT_PHOTO_EDIT, dirty: false });
  }
}
