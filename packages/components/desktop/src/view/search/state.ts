/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { searchPrograms } from '../../core/found.js';
import type { SearchAction, SearchHit, SearchPort, SearchPreview } from '../../core/search.js';
import type { DesktopShell } from '../../core/shell.js';
import { useShell } from '../context.js';

const NONE: readonly SearchHit[] = [];

/** What outlives the panel: the search itself, and what went wrong after the panel had closed. */
interface Kept {
  readonly port: SearchPort;
  failure?: { readonly query: string; readonly text: string } | undefined;
}
const KEPT = new WeakMap<DesktopShell, Kept>();
function keptOf(shell: DesktopShell): Kept {
  const known = KEPT.get(shell);
  if (known) return known;
  const made: Kept = { port: (shell.ports.search ?? searchPrograms)(shell) };
  KEPT.set(shell, made);
  return made;
}

export interface SearchState {
  readonly query: string;
  readonly hits: readonly SearchHit[];
  readonly chosen: SearchHit | undefined;
  /** The place in the menu of actions; null while it is closed. */
  readonly action: number | null;
  /** Why the last action did not work. */
  readonly problem: string | null;
}

/** What a person does in the search: the words, what is chosen, and what is done with it. */
export function useSearch() {
  const shell = useShell();
  const kept = keptOf(shell);
  const { port } = kept;
  const [query, setQuery] = React.useState(kept.failure?.query ?? '');
  const [found, setFound] = React.useState(NONE);
  /** Null follows the best one, whatever comes later. */
  const [wanted, setWanted] = React.useState<string | null>(null);
  const [action, setAction] = React.useState<number | null>(null);
  const [problem, setProblem] = React.useState(kept.failure?.text ?? null);
  React.useEffect(() => {
    kept.failure = undefined;
  }, [kept]);

  const [again, setAgain] = React.useState(0);
  React.useEffect(() => {
    const stop = new AbortController();
    void port.find(query, stop.signal, setFound);
    return () => stop.abort();
  }, [port, query, again]);

  const hits = query.trim() === '' ? NONE : found;
  const at = Math.max(
    0,
    hits.findIndex(({ id }) => id === wanted),
  );
  const chosen = hits[at];
  const close = (): void => shell.set({ search: false });

  const write = (next: string): void => {
    setQuery(next);
    setWanted(null);
    setAction(null);
    setProblem(null);
  };
  const choose = (id: string): void => {
    setWanted(id);
    setAction(null);
  };
  const run = (hit: SearchHit, what: SearchAction = hit.actions[0]): void => {
    port.chose(query, hit);
    setAction(null);
    const failed = (error: unknown): void => {
      const text = error instanceof Error ? error.message : String(error);
      kept.failure = { query, text };
      setProblem(text);
      shell.set({ search: true });
    };
    if (!what.stays) close();
    const anew = (): void => {
      if (what.stays) setAgain((count) => count + 1);
    };
    try {
      const done = what.run();
      if (done) done.then(anew, failed);
      else anew();
    } catch (error) {
      failed(error);
    }
  };
  return {
    state: { query, hits, chosen, action, problem } satisfies SearchState,
    write,
    choose,
    run,
    close,
    setAction,
    step: (by: number): void => {
      if (action !== null && chosen) {
        const count = chosen.actions.length;
        setAction((action + by + count) % count);
        return;
      }
      const next = hits[(at + by + hits.length) % hits.length];
      if (next) choose(next.id);
    },
  };
}

/** The preview of what is chosen. One that has to be fetched comes a moment later. */
export function usePreview(hit: SearchHit | undefined): SearchPreview | null {
  const [made, setMade] = React.useState<{
    readonly hit: SearchHit;
    readonly preview: SearchPreview | null;
  } | null>(null);
  React.useEffect(() => {
    const fetch = hit?.preview;
    if (!hit || typeof fetch !== 'function') return undefined;
    const stop = new AbortController();
    // Not for each one that the arrows pass by.
    const timer = setTimeout(() => {
      const show = (preview: SearchPreview | null): void => {
        if (!stop.signal.aborted) setMade({ hit, preview });
      };
      fetch(stop.signal, show).then(show, (error: unknown) =>
        show({ title: hit.title, detail: error instanceof Error ? error.message : String(error) }),
      );
    }, 60);
    return () => {
      clearTimeout(timer);
      stop.abort();
    };
  }, [hit]);
  if (!hit) return null;
  if (hit.preview === undefined)
    return { title: hit.title, ...(hit.detail ? { detail: hit.detail } : {}) };
  if (typeof hit.preview !== 'function') return hit.preview;
  // What was there for the same thing stays while it is fetched anew.
  return made && made.hit.id === hit.id ? made.preview : { title: hit.title };
}
