/*
 * KazumiGX.
 * Licensed under the Apache License, Version 2.0; see LICENSE.
 * SPDX-License-Identifier: Apache-2.0.
 */

import * as React from 'react';
import { matchRoutePath, normalizePathname, type RouteMatch } from './location.js';
import { useLocation } from './context.js';

interface RouteMatchContextValue {
  readonly params: Readonly<Record<string, string>>;
  readonly pattern: string;
  readonly pathname: string;
  readonly outlet: React.ReactNode;
}

const RouteMatchContext = React.createContext<RouteMatchContextValue>({
  params: {},
  pattern: '/',
  pathname: '/',
  outlet: null,
});

export interface RouteProps {
  readonly path?: string;
  readonly index?: boolean;
  readonly element?: React.ReactNode;
  readonly children?: React.ReactNode;
}

/** Declarative route entry evaluated by `<Routes>`. */
export function Route(_props: RouteProps): React.ReactElement | null {
  return null;
}

interface CompiledBranch {
  readonly fullPattern: string;
  readonly nodes: readonly RouteProps[];
}

function joinPattern(parent: string, child: RouteProps): string {
  if (child.index) return normalizePathname(parent);
  const raw = (child.path ?? '').trim();
  if (!raw || raw === '/') return parent === '/' ? '/' : normalizePathname(parent);
  if (raw === '*') return parent === '/' ? '*' : `${normalizePathname(parent)}/*`;
  if (raw.startsWith('/')) return normalizePathname(raw);
  const base = normalizePathname(parent);
  return base === '/' ? normalizePathname(`/${raw}`) : normalizePathname(`${base}/${raw}`);
}

function collectBranches(
  children: React.ReactNode,
  parentPattern = '',
  ancestors: readonly RouteProps[] = [],
): CompiledBranch[] {
  const branches: CompiledBranch[] = [];
  React.Children.forEach(children, (child) => {
    if (!React.isValidElement<RouteProps>(child)) return;
    if (child.type === React.Fragment) {
      branches.push(...collectBranches(child.props.children, parentPattern, ancestors));
      return;
    }
    const pattern = joinPattern(parentPattern || '/', child.props);
    const nextAncestors = [...ancestors, child.props];
    const nested = child.props.children
      ? collectBranches(child.props.children, pattern, nextAncestors)
      : [];
    if (nested.length > 0) {
      branches.push(...nested);
    } else {
      branches.push({ fullPattern: pattern, nodes: nextAncestors });
    }
  });
  return branches;
}

function renderMatchedBranch(
  nodes: readonly RouteProps[],
  match: RouteMatch,
  idx = 0,
): React.ReactElement | null {
  const node = nodes[idx];
  if (!node) return null;
  const childOutlet = idx + 1 < nodes.length ? renderMatchedBranch(nodes, match, idx + 1) : null;
  const value: RouteMatchContextValue = {
    params: match.params,
    pattern: match.pattern,
    pathname: match.pathname,
    outlet: childOutlet,
  };
  return (
    <RouteMatchContext.Provider value={value}>
      {node.element ?? childOutlet}
    </RouteMatchContext.Provider>
  );
}

/** Renders the highest-specificity matching `<Route>` child for the current router location. */
export function Routes({
  fallback = null,
  children,
}: {
  readonly fallback?: React.ReactNode;
  readonly children: React.ReactNode;
}): React.ReactElement | null {
  const location = useLocation();
  const branches = collectBranches(children);

  let bestBranch: CompiledBranch | null = null;
  let bestMatch: RouteMatch | null = null;

  for (const branch of branches) {
    const match = matchRoutePath(branch.fullPattern, location.pathname);
    if (!match) continue;
    if (!bestMatch || match.score > bestMatch.score) {
      bestBranch = branch;
      bestMatch = match;
    }
  }

  if (!bestBranch || !bestMatch) {
    return fallback ? <>{fallback}</> : null;
  }

  return renderMatchedBranch(bestBranch.nodes, bestMatch);
}

/** Renders the nested child route matched inside a parent `<Route element={<Layout />}>`. */
export function RouterOutlet(): React.ReactElement | null {
  const { outlet } = React.useContext(RouteMatchContext);
  return outlet ? <>{outlet}</> : null;
}

/** Returns typed dynamic path parameters (`:param`) for the closest matched `<Route>`. */
export function useParams<
  TParams extends Record<string, string | undefined> = Record<string, string>,
>(): TParams {
  return React.useContext(RouteMatchContext).params as TParams;
}

/** Returns the nested child route element for programmatic layout composition. */
export function useRouteOutlet(): React.ReactNode {
  return React.useContext(RouteMatchContext).outlet;
}

/** Matches a path pattern reactively against the current router location. */
export function useMatch(pattern: string): RouteMatch | null {
  const location = useLocation();
  return React.useMemo(
    () => matchRoutePath(pattern, location.pathname),
    [pattern, location.pathname],
  );
}
