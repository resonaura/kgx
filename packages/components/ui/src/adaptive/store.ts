/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import {
  createAdaptiveEnvironment,
  sameAdaptiveEnvironment,
  type AdaptiveEnvironment,
} from '@kgx/ir';

/** What a platform knows about the whole window. */
export type AdaptiveFacts = Partial<Omit<AdaptiveEnvironment, 'container' | 'breakpoint'>>;

/** Feeds an app's root environment. One source serves every component of a window. */
export interface AdaptiveSource {
  get(): AdaptiveFacts;
  subscribe(listener: () => void): () => void;
}

/**
 * The environment of one window or container. Components subscribe to the part they use, so a
 * resize re-renders only those whose answer changed.
 */
export class AdaptiveStore {
  private readonly listeners = new Set<() => void>();

  constructor(private current: AdaptiveEnvironment) {}

  get = (): AdaptiveEnvironment => this.current;

  set(next: AdaptiveEnvironment): void {
    if (sameAdaptiveEnvironment(this.current, next)) return;
    this.current = next;
    for (const listener of this.listeners) listener();
  }

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };
}

/** A root environment from a platform's facts, with the app's own overrides on top. */
export function rootEnvironment(
  facts: AdaptiveFacts,
  overrides: AdaptiveFacts | undefined,
): AdaptiveEnvironment {
  return createAdaptiveEnvironment({ ...facts, ...overrides });
}
