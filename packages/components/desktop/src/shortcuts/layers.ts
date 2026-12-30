/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { normalizeStroke } from './defaults.js';

interface Layer {
  readonly keys: ReadonlySet<string>;
  readonly press: (stroke: string) => boolean;
}

/** Who has some keys for themselves for a while, before every shortcut. The last one comes first. */
export class KeyLayers {
  private readonly all: Layer[] = [];

  constructor(private readonly changed: () => void) {}

  get keys(): readonly string[] {
    return this.all.flatMap(({ keys }) => [...keys]);
  }

  over(keys: readonly string[], press: Layer['press']): () => void {
    const layer = { keys: new Set(keys.flatMap((key) => normalizeStroke(key) ?? [])), press };
    this.all.push(layer);
    this.changed();
    return () => {
      const at = this.all.indexOf(layer);
      if (at < 0) return;
      this.all.splice(at, 1);
      this.changed();
    };
  }

  press(stroke: string): boolean {
    return this.all.findLast(({ keys }) => keys.has(stroke))?.press(stroke) ?? false;
  }
}
