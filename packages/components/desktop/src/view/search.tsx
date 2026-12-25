/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { colorToken, corners, insets, pct, px, SolidMaterial } from '@kgx/ir';
import { AppIcon } from '@kgx/shell';
import { focusWindow } from '@kgx/spaces';
import { Box, Spotlight, Text } from '@kgx/ui';
import { useApps, useShell, useShellState, type AppView } from './context.js';

interface Hit {
  readonly id: string;
  readonly title: string;
  readonly detail: string;
  readonly app: AppView;
  readonly open: () => void;
}

const MOST = 8;

/** A word that begins so comes first, then a name that has it, then what else is known of it. */
export function rank(query: string, name: string, more: readonly string[] = []): number {
  const text = name.toLowerCase();
  if (text.startsWith(query)) return 3;
  if (text.split(/\s+/).some((word) => word.startsWith(query))) return 2;
  if (text.includes(query) || more.some((word) => word.toLowerCase().startsWith(query))) return 1;
  return 0;
}

/** Finds programs and windows by name. */
export function Search({ width }: { readonly width: number }): React.ReactElement {
  const shell = useShell();
  const { desktop } = useShellState();
  const apps = useApps();
  const [query, setQuery] = React.useState('');
  const [at, setAt] = React.useState(0);
  const words = query.trim().toLowerCase();
  const close = (): void => shell.set({ search: false });

  const hits: readonly Hit[] =
    words === ''
      ? []
      : [
          ...apps.all.map((app) => ({
            score: rank(words, app.name, app.keywords),
            hit: {
              id: `app-${app.id}`,
              title: app.name,
              detail: 'Application',
              app,
              open: () => shell.open(app.id),
            },
          })),
          ...Object.values(desktop.windows).map(({ id, title, app }) => ({
            score: rank(words, title) - 0.5,
            hit: {
              id: `window-${id}`,
              title,
              detail: `Window of ${apps.of(app).name}`,
              app: apps.of(app),
              open: () => {
                close();
                shell.act((state) => focusWindow(state, id));
              },
            },
          })),
        ]
          .filter(({ score }) => score > 0)
          .sort((a, b) => b.score - a.score)
          .slice(0, MOST)
          .map(({ hit }) => hit);
  const chosen = Math.min(at, Math.max(0, hits.length - 1));

  return (
    <Box
      onPointerDown={close}
      style={{ layout: { position: 'absolute', inset: insets(0), zIndex: 7000 } }}
    >
      <Box
        // A press inside is not a press beside it.
        stopPropagation
        style={{
          layout: {
            position: 'absolute',
            inset: { left: px((width - Math.min(640, width - 32)) / 2), top: px(120) },
            width: px(Math.min(640, width - 32)),
          },
        }}
      >
        <Spotlight
          autoFocus
          aria-label="Search"
          placeholder="Search"
          style={{ layout: { width: pct(100), maxWidth: px(640) } }}
          value={query}
          onChange={(next) => {
            setQuery(next);
            setAt(0);
          }}
          onDismiss={close}
          onSubmit={() => hits[chosen]?.open()}
          onKeyDown={(event) => {
            const by = event.key === 'ArrowDown' ? 1 : event.key === 'ArrowUp' ? -1 : 0;
            if (by === 0 || hits.length === 0) return;
            event.preventDefault();
            setAt((chosen + by + hits.length) % hits.length);
          }}
        >
          {hits.length > 0 && (
            <Box role="listbox" ariaLabel="Results" style={{ layout: { padding: insets(4) } }}>
              {hits.map((hit, index) => (
                <Box
                  key={hit.id}
                  role="option"
                  ariaLabel={`${hit.title}, ${hit.detail}`}
                  ariaSelected={index === chosen}
                  onPointerEnter={() => setAt(index)}
                  onPress={hit.open}
                  style={{
                    layout: {
                      display: 'flex',
                      direction: 'row',
                      alignItems: 'center',
                      gap: px(12),
                      height: px(48),
                      padding: insets(0, 12),
                    },
                    corners: corners(12, 'round'),
                    cursor: 'default',
                    ...(index === chosen
                      ? { material: new SolidMaterial(colorToken('textPrimary', 0.1)) }
                      : {}),
                  }}
                >
                  <AppIcon icon={hit.app.icon} name={hit.app.name} size={34} />
                  <Text tone="primary" size={15} weight={500}>
                    {hit.title}
                  </Text>
                  <Text tone="secondary" size={13}>
                    {hit.detail}
                  </Text>
                </Box>
              ))}
            </Box>
          )}
        </Spotlight>
      </Box>
    </Box>
  );
}
