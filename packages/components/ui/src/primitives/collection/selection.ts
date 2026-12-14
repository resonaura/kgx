/* SPDX-License-Identifier: Apache-2.0. */
import * as React from 'react';

export type CollectionKey = string | number;
export type SelectionMode = 'none' | 'single' | 'multiple';
export type Selection = 'all' | ReadonlySet<CollectionKey>;

export function toKeySet(keys?: 'all' | Iterable<CollectionKey>): 'all' | Set<CollectionKey> {
  if (keys === 'all') return 'all';
  return keys ? new Set(keys) : new Set();
}

export function isKeySelected(selection: Selection, key: CollectionKey): boolean {
  return selection === 'all' || selection.has(key);
}

export interface UseCollectionSelectionOptions {
  readonly selectionMode?: SelectionMode;
  readonly selectedKeys?: 'all' | Iterable<CollectionKey>;
  readonly defaultSelectedKeys?: 'all' | Iterable<CollectionKey>;
  readonly disabledKeys?: Iterable<CollectionKey>;
  readonly disallowEmptySelection?: boolean;
  readonly onSelectionChange?: (keys: 'all' | Set<CollectionKey>) => void;
}

export interface CollectionSelectionState {
  readonly selectionMode: SelectionMode;
  readonly selectedKeys: 'all' | Set<CollectionKey>;
  readonly disabledKeys: ReadonlySet<CollectionKey>;
  readonly isSelected: (key: CollectionKey) => boolean;
  readonly isDisabled: (key: CollectionKey) => boolean;
  readonly toggleKey: (key: CollectionKey) => void;
  readonly selectAll: (allKeys: readonly CollectionKey[]) => void;
  readonly clearSelection: () => void;
}

export function useCollectionSelection({
  selectionMode = 'none',
  selectedKeys: controlledKeys,
  defaultSelectedKeys,
  disabledKeys: disabledIterable,
  disallowEmptySelection = false,
  onSelectionChange,
}: UseCollectionSelectionOptions): CollectionSelectionState {
  const [uncontrolled, setUncontrolled] = React.useState<'all' | Set<CollectionKey>>(() =>
    toKeySet(defaultSelectedKeys),
  );
  const selectedKeys = React.useMemo(
    () => (controlledKeys !== undefined ? toKeySet(controlledKeys) : uncontrolled),
    [controlledKeys, uncontrolled],
  );
  const disabledKeys = React.useMemo(
    () => (disabledIterable ? new Set(disabledIterable) : new Set<CollectionKey>()),
    [disabledIterable],
  );

  const commit = React.useCallback(
    (next: 'all' | Set<CollectionKey>) => {
      if (controlledKeys === undefined) setUncontrolled(next);
      onSelectionChange?.(next);
    },
    [controlledKeys, onSelectionChange],
  );

  const toggleKey = React.useCallback(
    (key: CollectionKey) => {
      if (selectionMode === 'none' || disabledKeys.has(key)) return;
      const base = selectedKeys === 'all' ? new Set<CollectionKey>() : new Set(selectedKeys);
      if (selectionMode === 'single') {
        if (base.has(key)) {
          if (disallowEmptySelection) return;
          base.clear();
        } else {
          base.clear();
          base.add(key);
        }
      } else {
        if (base.has(key)) {
          if (disallowEmptySelection && base.size <= 1) return;
          base.delete(key);
        } else {
          base.add(key);
        }
      }
      commit(base);
    },
    [commit, disabledKeys, disallowEmptySelection, selectedKeys, selectionMode],
  );

  const selectAll = React.useCallback(
    (allKeys: readonly CollectionKey[]) => {
      if (selectionMode !== 'multiple') return;
      const enabled = allKeys.filter((k) => !disabledKeys.has(k));
      const allSelected =
        enabled.length > 0 && enabled.every((k) => isKeySelected(selectedKeys, k));
      commit(allSelected ? new Set() : new Set(enabled));
    },
    [commit, disabledKeys, selectedKeys, selectionMode],
  );

  const clearSelection = React.useCallback(() => {
    if (disallowEmptySelection) return;
    commit(new Set());
  }, [commit, disallowEmptySelection]);

  return {
    selectionMode,
    selectedKeys,
    disabledKeys,
    isSelected: (key) => isKeySelected(selectedKeys, key),
    isDisabled: (key) => disabledKeys.has(key),
    toggleKey,
    selectAll,
    clearSelection,
  };
}

export interface UseFilterOptions {
  readonly sensitivity?: 'base' | 'accent' | 'case' | 'variant';
  readonly locale?: string;
}

export interface FilterResult {
  readonly contains: (text: string, query: string) => boolean;
  readonly startsWith: (text: string, query: string) => boolean;
  readonly endsWith: (text: string, query: string) => boolean;
}

/** Locale-aware text filtering hook matching Intl.Collator sensitivity rules. */
export function useFilter({ sensitivity = 'base', locale }: UseFilterOptions = {}): FilterResult {
  return React.useMemo(() => {
    const collator = new Intl.Collator(locale, { usage: 'search', sensitivity });
    const norm = (s: string) =>
      sensitivity === 'base'
        ? s
            .normalize('NFD')
            .replace(/[\u0300-\u036f]/g, '')
            .toLowerCase()
        : s.toLowerCase();
    return {
      contains(text: string, query: string): boolean {
        if (query.length === 0) return true;
        const nText = norm(text);
        const nQuery = norm(query);
        if (nText.includes(nQuery)) return true;
        if (query.length > text.length) return false;
        for (let i = 0; i <= text.length - query.length; i += 1) {
          if (collator.compare(text.slice(i, i + query.length), query) === 0) return true;
        }
        return false;
      },
      startsWith(text: string, query: string): boolean {
        if (query.length === 0) return true;
        return (
          query.length <= text.length && collator.compare(text.slice(0, query.length), query) === 0
        );
      },
      endsWith(text: string, query: string): boolean {
        if (query.length === 0) return true;
        return (
          query.length <= text.length &&
          collator.compare(text.slice(text.length - query.length), query) === 0
        );
      },
    };
  }, [locale, sensitivity]);
}
