/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { AppQuestion } from '@kgx/desktop';

/** Asks one thing after another, and never the same one twice at a time. */
export class Questions {
  private readonly waiting: {
    readonly about: AppQuestion;
    readonly done: (yes: boolean) => void;
  }[] = [];

  constructor(private readonly onChange: () => void) {}

  now(): AppQuestion | undefined {
    return this.waiting[0]?.about;
  }

  ask(about: AppQuestion): Promise<boolean> {
    const same = JSON.stringify(about);
    if (this.waiting.some((one) => JSON.stringify(one.about) === same))
      return Promise.resolve(false);
    return new Promise((done) => {
      this.waiting.push({ about, done });
      this.onChange();
    });
  }

  answer(yes: boolean): void {
    this.waiting.shift()?.done(yes);
    this.onChange();
  }
}
