/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as ReactNative from 'react-native';

/** Part of `react-native-tvos`. The Menu button of an Apple TV leaves the app until it is asked for. */
interface MenuKey {
  enableTVMenuKey(): void;
  disableTVMenuKey(): void;
}

const menuKey = (): MenuKey | undefined =>
  ReactNative.Platform.isTV && 'TVEventControl' in ReactNative
    ? (Reflect.get(ReactNative, 'TVEventControl') as MenuKey | undefined)
    : undefined;

/**
 * What closes when the person goes back: the last thing opened first. On Android that is the system
 * button or gesture, on iOS the two-finger escape of VoiceOver, on a TV a button of the remote.
 */
export class BackStack {
  private readonly entries: { readonly close: () => void }[] = [];
  private subscription: { remove(): void } | undefined;

  /** The latest listener gets the next Back. */
  add(close: () => void): () => void {
    const entry = { close };
    this.entries.push(entry);
    if (!this.subscription) {
      this.subscription = ReactNative.BackHandler.addEventListener('hardwareBackPress', this.fire);
      menuKey()?.enableTVMenuKey();
    }
    return () => {
      const index = this.entries.indexOf(entry);
      if (index >= 0) this.entries.splice(index, 1);
      if (this.entries.length > 0) return;
      this.subscription?.remove();
      this.subscription = undefined;
      // Nothing is left to close, so the button leaves the app, as Apple asks for.
      menuKey()?.disableTVMenuKey();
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
