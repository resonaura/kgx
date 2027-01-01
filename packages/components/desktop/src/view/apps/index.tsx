/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { colorToken, corners, insets, px, SolidMaterial } from '@kgx/ir';
import { focusNode } from '@kgx/shell';
import { Box, KgxIcon, Pressable, ScrollView, Spotlight, Text, useKgxUi } from '@kgx/ui';
import { useTranslation } from '../../locale/i18n.js';
import { useShell, useShellSelector } from '../context.js';
import { useWindowMaterial } from '../material.js';
import { SEARCH_CARET } from '../search/caret.js';
import type { GroupId } from './groups.js';
import { Haze } from './haze.js';
import { AppItem, TALL } from './item.js';
import { useAppMenu } from './menu.js';
import { AppsOptions } from './options.js';
import { useAppsSearch } from './state.js';

const PANEL = { width: 756, height: 460, side: 14 } as const;
/** The field is that of the search, which is as high in every place. */
const FIELD = { width: 460, height: 66, gap: 12 } as const;
const PILLS = 46;
const COLUMNS = 7;
const SEEN_MS = 50;
const LEAST_CELL = 92;

const SIGN = {
  body: '<rect x="4" y="4" width="6.6" height="6.6" rx="2"/><rect x="13.4" y="4" width="6.6" height="6.6" rx="2"/><rect x="4" y="13.4" width="6.6" height="6.6" rx="2"/><rect x="13.4" y="13.4" width="6.6" height="6.6" rx="2"/>',
  width: 24,
  height: 24,
} as const;

const isScroller = (node: unknown): node is { scrollTop: number } =>
  typeof node === 'object' &&
  node !== null &&
  'scrollTop' in node &&
  typeof node.scrollTop === 'number';

/** Where everything stands on a screen: the field over the panel, both a little above the middle. */
export function appsPlace(width: number, height: number, top: number, bottom: number) {
  const wide = Math.min(PANEL.width, width - 24);
  const room = height - top - bottom - 24;
  const high = Math.max(160, Math.min(PANEL.height, room - FIELD.height - FIELD.gap));
  const all = high + FIELD.height + FIELD.gap;
  const y = top + 12 + Math.max(0, (room - all) * 0.42);
  const inside = wide - PANEL.side * 2;
  return {
    field: { x: (width - Math.min(FIELD.width, wide)) / 2, y, width: Math.min(FIELD.width, wide) },
    panel: { x: (width - wide) / 2, y: y + FIELD.height + FIELD.gap, width: wide, height: high },
    inside,
    columns: Math.max(2, Math.min(COLUMNS, Math.floor(inside / LEAST_CELL))),
  };
}

/** All programs under a field for the search. What is beside them closes it. */
export const AppsPanel = React.memo(function AppsPanel({
  open,
  width,
  height,
  top,
  bottom,
}: {
  readonly open: boolean;
  readonly width: number;
  readonly height: number;
  /** What the menu bar and the dock take of the screen. */
  readonly top: number;
  readonly bottom: number;
}): React.ReactElement {
  const t = useTranslation();
  const shell = useShell();
  const { host } = useKgxUi();
  const listId = React.useId();
  const solid = useShellSelector((state) => state.wishes.material === 'solid');
  const layout = useShellSelector((state) => state.wishes.desk.appsLayout);
  const material = useWindowMaterial(solid ? 'solid' : 'vibrancy');
  const menu = useAppMenu();
  const { field, panel, inside, columns } = appsPlace(width, height, top, bottom);
  const launch = React.useCallback((id: string) => shell.open(id), [shell]);
  const close = (): void => shell.set({ view: 'desk' });
  const search = useAppsSearch({ open, layout, columns, onLaunch: launch });
  const { shown, chosen, query, group } = search;
  const sought = query.trim() !== '';

  const input = React.useRef<unknown>(null);
  React.useEffect(() => {
    if (!open) return undefined;
    // A layer that cannot be seen yet takes no keyboard.
    const timer = setTimeout(() => focusNode(input.current), SEEN_MS);
    return () => clearTimeout(timer);
  }, [open]);

  React.useEffect(() => {
    if (!open) return undefined;
    return host.subscribeEscape?.(() => {
      if (sought) search.write('');
      else close();
    });
  }, [open, host, sought, search.write]);

  const scroll = React.useRef<unknown>(null);
  const at = shown.findIndex(({ id }) => id === chosen);
  const per = layout === 'list' ? 1 : columns;
  const seen = panel.height - (sought ? 0 : PILLS);
  React.useEffect(() => {
    const node = scroll.current;
    if (!isScroller(node)) return;
    const from = at < 0 ? 0 : Math.floor(at / per) * TALL[layout];
    const to = from + TALL[layout] + PANEL.side * 2;
    if (from < node.scrollTop) node.scrollTop = from;
    else if (to > node.scrollTop + seen) node.scrollTop = to - seen;
  }, [at, per, layout, seen, query, group]);

  return (
    <Box
      role="dialog"
      ariaLabel={t('Apps')}
      dataKind="apps"
      inert={!open}
      onPress={close}
      style={{ layout: { position: 'absolute', inset: insets(0) } }}
    >
      <Box
        // A press inside is not a press beside it.
        stopPropagation
        style={{
          layout: {
            position: 'absolute',
            inset: { left: px(panel.x), top: px(field.y) },
            width: px(panel.width),
          },
        }}
      >
        <Spotlight
          inputRef={input}
          autoFocus
          caret={SEARCH_CARET}
          aria-label={t('appsSearch')}
          placeholder={t('Apps')}
          leading={<KgxIcon icon={SIGN} size={20} color={colorToken('textSecondary')} />}
          trailing={<AppsOptions />}
          value={query}
          onChange={search.write}
          onSubmit={search.start}
          onDismiss={() => (sought ? search.write('') : close())}
          onKeyDown={search.keys}
          style={{ layout: { maxWidth: px(panel.width), gap: px(FIELD.gap) } }}
          fieldStyle={{
            layout: {
              width: px(field.width),
              alignSelf: 'center',
              padding: insets(0, 14, 0, 24),
              // Its menu opens over the panel.
              zIndex: 1,
            },
          }}
          panelStyle={{
            layout: { height: px(panel.height), padding: insets(0), overflow: 'hidden' },
            material,
          }}
        >
          <Haze open={open} height={panel.height}>
            {!sought && (
              <Pills
                groups={[
                  { id: null, name: t('All') },
                  ...search.groups.map((one) => ({ id: one.id, name: t(one.name) })),
                ]}
                chosen={group}
                onPick={search.pick}
              />
            )}
            <ScrollView
              scrollRef={scroll}
              style={{ layout: { width: px(panel.width), height: px(seen) } }}
            >
              <Box
                id={listId}
                role="listbox"
                ariaLabel={t('Apps')}
                style={{
                  layout: {
                    display: 'flex',
                    direction: 'row',
                    wrap: 'wrap',
                    width: px(panel.width),
                    padding: insets(sought ? PANEL.side : 2, PANEL.side, PANEL.side, PANEL.side),
                  },
                }}
              >
                {shown.map((app) => (
                  <AppItem
                    key={app.id}
                    id={`${listId}-${app.id}`}
                    app={app}
                    layout={layout}
                    width={Math.floor(inside / per)}
                    chosen={app.id === chosen}
                    menu={menu}
                    onStart={launch}
                  />
                ))}
              </Box>
            </ScrollView>
            {shown.length === 0 && (
              <Box
                role="status"
                style={{
                  layout: {
                    position: 'absolute',
                    inset: insets(0),
                    display: 'flex',
                    direction: 'row',
                    alignItems: 'center',
                    justifyContent: 'center',
                  },
                  pointerEvents: 'none',
                }}
              >
                <Text size={16} tone="secondary">
                  {t('No Results')}
                </Text>
              </Box>
            )}
          </Haze>
        </Spotlight>
      </Box>
    </Box>
  );
});

function Pills({
  groups,
  chosen,
  onPick,
}: {
  readonly groups: readonly { readonly id: GroupId | null; readonly name: string }[];
  readonly chosen: GroupId | null;
  readonly onPick: (id: GroupId | null) => void;
}): React.ReactElement {
  const t = useTranslation();
  return (
    <ScrollView
      orientation="horizontal"
      hideScrollBar
      style={{ layout: { height: px(PILLS), flexShrink: 0 } }}
    >
      <Box
        role="tablist"
        ariaLabel={t('Categories')}
        style={{
          layout: {
            display: 'flex',
            direction: 'row',
            alignItems: 'center',
            gap: px(6),
            height: px(PILLS),
            padding: insets(0, PANEL.side),
          },
        }}
      >
        {groups.map(({ id, name }) => (
          <Pressable
            key={id ?? 'all'}
            role="tab"
            ariaSelected={id === chosen}
            onActivate={() => onPick(id)}
            style={{
              layout: {
                display: 'flex',
                direction: 'row',
                alignItems: 'center',
                height: px(26),
                padding: insets(0, 12),
                flexShrink: 0,
              },
              corners: corners(13, 'round'),
              material: new SolidMaterial(colorToken('textPrimary', id === chosen ? 0.2 : 0.07)),
            }}
          >
            <Text size={12} weight={500} style={{ typography: { whiteSpace: 'nowrap' } }}>
              {name}
            </Text>
          </Pressable>
        ))}
      </Box>
    </ScrollView>
  );
}
