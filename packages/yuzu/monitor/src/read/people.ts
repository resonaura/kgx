/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { textOf, type Roots } from './files.js';

/** The names of the people of a system. One that is not in its list is told by the number. */
export class People {
  private names = new Map<number, string>();
  private read = false;

  constructor(private readonly roots: Roots) {}

  nameOf(uid: number): string {
    const known = this.names.get(uid);
    if (known !== undefined) return known;
    if (!this.read) {
      this.read = true;
      for (const line of (textOf(`${this.roots.etc}/passwd`) ?? '').split('\n')) {
        const [name, , id] = line.split(':');
        if (name && id && !this.names.has(Number(id))) this.names.set(Number(id), name);
      }
      return this.nameOf(uid);
    }
    this.names.set(uid, String(uid));
    return String(uid);
  }
}
