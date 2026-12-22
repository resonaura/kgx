/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { BackHandler } from 'react-native';

/**
 * What closes when the person goes back: the last thing opened first. On Android that is the system
 * button or gesture, on iOS the two-finger escape of VoiceOver.
 */
export class BackStack {
  private readonly entries: { readonly close: () => void }[] = [];
  private subscription: { remove(): void } | undefined;

  /** The latest listener gets the next Back. */
  add(close: () => void): () => void {
    const entry = { close };
    this.entries.push(entry);
    this.subscription ??= BackHandler.addEventListener('hardwareBackPress', this.fire);
    return () => {
      const index = this.entries.indexOf(entry);
      if (index >= 0) this.entries.splice(index, 1);
      if (this.entries.length > 0) return;
      this.subscription?.remove();
      this.subscription = undefined;
    };
  }

  /** Closes the top entry and says whether there was one. */
  readonly fire = (): boolean => {
    const top = this.entries.at(-1);
    top?.close();
    return top !== undefined;
  };
}

export const BACK_STACK = new BackStack();
