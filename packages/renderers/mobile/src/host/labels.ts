/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { Children, isValidElement, useEffect, useSyncExternalStore, type ReactNode } from 'react';

/**
 * Which text names which field. A browser joins them by the field's id. The platforms here want
 * the words on the field itself, so a label leaves them where its field finds them.
 */
const labels = new Map<string, string>();
const listeners = new Set<() => void>();
const changed = () => {
  for (const listener of listeners) listener();
};
const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => void listeners.delete(listener);
};

interface Spoken {
  readonly children?: ReactNode;
  readonly ariaHidden?: boolean;
  readonly 'aria-hidden'?: boolean;
}

const isHidden = (props: Spoken): boolean => Boolean(props.ariaHidden ?? props['aria-hidden']);

/** The words in a piece of an interface that a screen reader says. */
export function wordsOf(node: ReactNode): string {
  const parts: string[] = [];
  const visit = (each: ReactNode): void =>
    Children.forEach(each, (child) => {
      if (typeof child === 'string' || typeof child === 'number') parts.push(String(child));
      else if (isValidElement<Spoken>(child) && !isHidden(child.props)) visit(child.props.children);
    });
  visit(node);
  return parts.join('').replaceAll(/\s+/g, ' ').trim();
}

export function useNames(field: string | undefined, words: string): void {
  useEffect(() => {
    if (!field || !words) return;
    labels.set(field, words);
    changed();
    return () => {
      if (labels.get(field) !== words) return;
      labels.delete(field);
      changed();
    };
  }, [field, words]);
}

export function useNameOf(field: string | undefined): string | undefined {
  const read = () => (field ? labels.get(field) : undefined);
  return useSyncExternalStore(subscribe, read, read);
}
