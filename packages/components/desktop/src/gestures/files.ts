/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { WindowWish } from '@kgx/spaces';
import type { DesktopShell } from '../core/shell.js';

type Files = Extract<WindowWish, { type: 'files' }>;

const TRASH = 'trash';

/**
 * Files that a program of its own drags over the shell. The icons of the dock take them, as they
 * do from a program that is drawn in the shell.
 */
export class FilesInHand {
  /** Who takes what is in the hand. It is asked once for each drag. */
  private asked: { readonly key: string; apps: readonly string[] | null } | null = null;

  constructor(private readonly shell: DesktopShell) {}

  readonly take = ({ phase, paths, to }: Files): void => {
    const { tiles, ports } = this.shell;
    if (phase === 'cancel') {
      this.end();
      return;
    }
    const able = this.able(paths);
    const app = tiles.over(to, (one) =>
      one === TRASH
        ? ports.trash?.drop !== undefined
        : able.apps === null || able.apps.includes(one),
    );
    if (phase === 'move') return;
    this.end();
    if (app === TRASH) void ports.trash?.drop?.(paths);
    else if (app !== null) this.shell.openWith(app, paths);
  };

  private end(): void {
    this.asked = null;
    this.shell.tiles.over(null, () => false);
  }

  private able(paths: readonly string[]): { readonly apps: readonly string[] | null } {
    const key = paths.join('\n');
    if (this.asked?.key === key) return this.asked;
    const { takers } = this.shell.ports.apps;
    const asked: NonNullable<FilesInHand['asked']> = { key, apps: takers ? [] : null };
    this.asked = asked;
    takers?.(paths).then(
      (apps) => (asked.apps = apps),
      () => undefined,
    );
    return asked;
  }
}
