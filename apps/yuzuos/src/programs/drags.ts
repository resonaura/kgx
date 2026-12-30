/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { DragOut } from '@kgx/desktop/programs';
import type { Space } from '@kgx/yuzu-host/program';

/** Files on their way out of a window. Its other windows get them back as from any program. */
export class FileDrags {
  private held = '';

  /** Hands them over as soon as the pointer has left the window. */
  readonly out =
    ({ width, height, dragFiles }: Pick<Space, 'width' | 'height' | 'dragFiles'>): DragOut =>
    (paths, at, dropped) => {
      if (!dragFiles || at === null || dropped || paths.length === 0) return false;
      if (at.x >= 0 && at.y >= 0 && at.x < width && at.y < height) return false;
      this.held = paths.join('\n');
      dragFiles(paths);
      return 'away';
    };

  /** Whether these were taken here last. They are moved then, and not copied. */
  readonly own = (paths: readonly string[]): boolean => paths.join('\n') === this.held;
}
