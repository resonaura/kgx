/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { Compositor } from '@kgx/spaces';
import { openScreenNode, ownShares, type OwnShares, type ScreenNode } from '../cast/screen.js';
import type { ScreenCastNode, ScreenCastSessionRecord } from './portal.js';

/** Receivers of the shell's own casts take no more than this. */
const RECEIVER = { width: 1920, height: 1080 };

/** The screens that programs are shown at the moment, each until its program closes the session. */
export class ScreenShares {
  private readonly nodes = new Map<string, ScreenNode>();
  private readonly gone = new Set<string>();

  constructor(
    private readonly compositor: Compositor,
    private readonly report: (message: string) => void,
    private readonly own: OwnShares = ownShares,
    private readonly show: typeof openScreenNode = openScreenNode,
  ) {}

  readonly isOwn = (process: number): boolean => this.own.has(process);

  async open({ handle, process }: ScreenCastSessionRecord): Promise<ScreenCastNode | null> {
    const chosen = process === undefined ? undefined : this.own.get(process);
    const outputs = (this.compositor.state().outputs ?? []).filter((one) => one.dpms);
    const first = outputs.find((one) => one.x === 0 && one.y === 0) ?? outputs[0];
    const output = chosen ?? first?.name;
    if (output === undefined) return null;
    this.gone.delete(handle);
    try {
      const node = await this.show(this.compositor, output, {
        ...(chosen === undefined ? {} : { most: RECEIVER }),
        ended: () => this.nodes.delete(handle),
        report: this.report,
      });
      if (this.gone.delete(handle)) {
        node.stop();
        return null;
      }
      this.nodes.set(handle, node);
      return node;
    } catch (error) {
      this.report(`Screen sharing: ${String(error)}`);
      return null;
    }
  }

  close(handle: string): void {
    const node = this.nodes.get(handle);
    if (!this.nodes.delete(handle)) this.gone.add(handle);
    node?.stop();
  }

  readonly stop = (): void => {
    for (const node of this.nodes.values()) node.stop();
    this.nodes.clear();
  };
}
