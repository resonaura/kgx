/* SPDX-License-Identifier: Apache-2.0. */
import * as React from 'react';
import {
  validateListing,
  type FileEntry,
  type FileListing,
  type FileSystemAdapter,
} from './filesystem.js';
import type { FileItem } from './model.js';

export function fileError(error: unknown) {
  return error instanceof Error ? error.message : String(error);
}

/** One cancellable listing per navigated folder. Never walk a provider's entire tree. */
export function useDirectory(source: FileSystemAdapter, id: string, query: string) {
  const [revision, refresh] = React.useReducer((n: number) => n + 1, 0);
  const [result, setResult] = React.useState<{
    source: FileSystemAdapter;
    id: string;
    query: string;
    data: FileListing;
  }>();
  const [nested, setNested] = React.useState<ReadonlyMap<string, FileListing>>(new Map());
  const [error, report] = React.useState<string>();
  const [loading, setLoading] = React.useState(true);
  const [reading, setReading] = React.useState(0);
  const requests = React.useRef(new Map<string, AbortController>());
  const expanded = React.useRef(new Set<string>());
  React.useEffect(() => source.subscribe?.(refresh), [source]);
  React.useEffect(() => {
    expanded.current.clear();
    setNested(new Map());
  }, [source, id, query]);
  React.useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    const pending = requests.current;
    setLoading(true);
    setReading(0);
    report(undefined);
    async function load() {
      try {
        const data = validateListing(
          id,
          await source.list(id, { signal, query: query || undefined }),
        );
        if (signal.aborted) return;
        // Refresh only previously requested, still reachable branches. Publish one
        // consistent snapshot so a rename doesn't collapse the current column path.
        const reloaded = new Map<string, FileListing>();
        const queue = [...data.entries];
        for (const entry of queue) {
          if (
            entry.type !== 'directory' ||
            !expanded.current.has(entry.id) ||
            reloaded.has(entry.id)
          )
            continue;
          const branch = validateListing(entry.id, await source.list(entry.id, { signal }));
          if (signal.aborted) return;
          reloaded.set(entry.id, branch);
          queue.push(...branch.entries);
        }
        setNested(reloaded);
        setResult({ source, id, query, data });
      } catch (err) {
        if (!signal.aborted) report(fileError(err));
      } finally {
        if (!signal.aborted) setLoading(false);
      }
    }
    const timer = query ? setTimeout(() => void load(), 150) : undefined;
    if (!timer) void load();
    return () => {
      clearTimeout(timer);
      controller.abort();
      pending.forEach((active) => active.abort());
      pending.clear();
    };
  }, [source, id, query, revision]);
  const data =
    result?.id === id && result.source === source && result.query === query
      ? result.data
      : undefined;
  const index = new Map<string, FileEntry>();
  const colors = (entry: FileEntry) =>
    entry.tagColors ??
    (source.tags &&
      entry.tags?.map((name) => source.tags?.find((tag) => tag.name === name)?.color ?? null));
  const build = (entry: FileEntry, parents: readonly string[]): FileItem => {
    index.set(entry.id, entry);
    const tagColors = colors(entry);
    const ancestors = entry.ancestors?.map((parent) => ({
      ...parent,
      children: [],
      tagColors: colors(parent),
    }));
    if (entry.type === 'file') return { ...entry, tagColors, ancestors };
    const list = nested.get(entry.id);
    const children =
      list?.entries
        .filter((child) => !parents.includes(child.id))
        .map((child) => build(child, [...parents, entry.id])) ?? [];
    return {
      ...entry,
      tagColors,
      ancestors,
      children,
      childCount: list?.entries.length ?? entry.childCount,
    };
  };
  const path: FileItem[] =
    data?.path.map((entry) => ({ ...entry, tagColors: colors(entry), children: [] })) ?? [];
  const items =
    data?.entries.map((entry) =>
      build(
        entry,
        path.map((p) => p.id),
      ),
    ) ?? [];
  const current = data?.path.at(-1);
  const directory: FileItem = {
    ...(current ?? { id, name: id }),
    tagColors: current && colors(current),
    children: items,
    childCount: current?.childCount ?? items.length,
  };
  if (path.length) path[path.length - 1] = directory;
  else path.push(directory);

  async function expand(item: FileItem) {
    if (!item.children) return;
    expanded.current.add(item.id);
    if (nested.has(item.id) || requests.current.has(item.id)) return;
    const controller = new AbortController();
    requests.current.set(item.id, controller);
    setReading((n) => n + 1);
    const { signal } = controller;
    try {
      const listing = validateListing(item.id, await source.list(item.id, { signal }));
      if (!signal.aborted) setNested((old) => new Map(old).set(item.id, listing));
    } catch (err) {
      if (!signal.aborted) report(fileError(err));
    } finally {
      if (!signal.aborted) {
        requests.current.delete(item.id);
        setReading((n) => n - 1);
      }
    }
  }
  return { index, path, current, directory, loading, reading, error, refresh, expand };
}
