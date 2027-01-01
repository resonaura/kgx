/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { colorToken, insets, pct, px, SolidMaterial } from '@kgx/ir';
import type { HostKeyEvent } from '@kgx/host';
import type { ShellIcon } from '@kgx/shell';
import {
  Box,
  Input,
  KgxIcon,
  Row,
  SegmentedControl,
  Text,
  useKgxUi,
  WindowControls,
  WINDOW_LIGHTS_INSET,
} from '@kgx/ui';
import { localizeMenu, useLocalize, useTranslation } from '../../locale/i18n.js';
import { BARE } from '../files.js';
import type { ProgramWindow } from '../host.js';
import { useWindowKeys } from '../keys.js';
import { column, HEADER, MenuTool, Tool, Tools } from '../tools.js';
import { columnEntries, moreEntries, processEntries } from './menus.js';
import { shownColumns, sortValue, TAB_NAMES, TABS, type Tab } from './model/columns.js';
import { shownRows, type ShownRow } from './model/rows.js';
import type { MonitorSession } from './session.js';
import { Ending } from './view/ending.js';
import { Summary, SUMMARY } from './view/summary.js';
import { ProcessTable } from './view/table.js';
import { useNamed } from './view/words.js';

const SEARCH = 170;
/** Below this the field of the search has no room beside the tabs. */
const NARROW = 700;

/** Whether the key did something. */
export function monitorKey(
  session: MonitorSession,
  shown: readonly ShownRow[],
  event: Pick<HostKeyEvent, 'key' | 'altKey' | 'shiftKey' | 'ctrlKey' | 'metaKey'>,
): boolean {
  if (session.view.state().ending) return false;
  const key = event.key.toLowerCase();
  if (event.metaKey === true || event.ctrlKey === true) {
    if (event.altKey === true) {
      // Option writes another letter on some keyboards.
      if (!['q', 'œ', 'backspace', 'delete'].includes(key)) return false;
      session.askEnd();
      return true;
    }
    const tab = TABS[Number(key) - 1];
    if (tab) session.setTab(tab);
    else if (key === 'i') session.inspect();
    else if (key === 'f') session.search();
    else if (key === 'c') session.copyInfo();
    else return false;
    return true;
  }
  if (key === 'enter') session.inspect();
  else if (key === 'escape' && session.view.state().query !== '') session.show({ query: '' });
  else if (key === 'arrowdown' || key === 'arrowup') {
    const { chosen } = session.view.state();
    const at = shown.findIndex(({ row }) => chosen.pids.has(row.pid));
    const next = at < 0 ? 0 : at + (key === 'arrowdown' ? 1 : -1);
    const row = shown[Math.max(0, Math.min(shown.length - 1, next))]?.row;
    if (row) session.press(shown, row.pid, 'one');
  } else if (key === 'arrowleft' || key === 'arrowright') {
    const [pid] = session.view.state().chosen.pids;
    const line = shown.find(({ row }) => row.pid === pid);
    if (!line || line.open !== (key === 'arrowleft')) return false;
    session.fold(line.row.pid);
  } else return false;
  return true;
}

function Bar({
  window,
  session,
  tab,
  query,
  searching,
  chosen,
}: {
  readonly window: ProgramWindow;
  readonly session: MonitorSession;
  readonly tab: Tab;
  readonly query: string;
  readonly searching: number;
  readonly chosen: number;
}) {
  const t = useTranslation();
  const localize = useLocalize();
  const [open, setOpen] = React.useState(false);
  const narrow = window.width > 0 && window.width < NARROW;
  React.useEffect(() => {
    if (searching > 0) setOpen(true);
  }, [searching]);
  const field = !narrow || open || query !== '';
  return (
    <Row
      dataKind="monitor-toolbar"
      gapPx={12}
      style={{
        layout: {
          width: pct(100),
          height: px(HEADER),
          flexShrink: 0,
          padding: insets(0, 14, 0, window.controls ? WINDOW_LIGHTS_INSET : 14),
        },
      }}
    >
      {window.controls && <WindowControls {...window.controls} />}
      <Tools>
        <Tool
          label={t('Stop Process')}
          icon="close"
          keys="Meta+Alt+Q"
          action={chosen > 0 ? () => session.askEnd() : undefined}
        />
        <Tool
          label={t('Inspect Process')}
          icon="info"
          keys="Meta+I"
          action={chosen > 0 ? () => session.inspect() : undefined}
        />
        <MenuTool
          label={t('More Actions')}
          icon="more-horizontal"
          items={localizeMenu(moreEntries(session), localize)}
        />
      </Tools>
      <Box
        style={{
          layout: {
            display: 'flex',
            direction: 'row',
            justifyContent: 'center',
            flexGrow: 1,
            minWidth: px(0),
          },
        }}
      >
        {(!narrow || !field) && (
          <SegmentedControl<Tab>
            aria-label={t('Monitor sections')}
            size="sm"
            value={tab}
            items={TABS.map((value) => ({ value, label: t(TAB_NAMES[value]) }))}
            onChange={(next) => session.setTab(next)}
          />
        )}
      </Box>
      {field ? (
        <Box style={{ layout: { width: px(SEARCH), flexShrink: 0 } }}>
          <Input
            key={searching}
            size="sm"
            fullWidth
            clearable
            autoFocus={searching > 0}
            value={query}
            icon={<KgxIcon name="search" size={13} />}
            aria-label={t('Search')}
            placeholder={t('Search')}
            onChange={(next) => session.show({ query: next })}
            onBlur={() => setOpen(false)}
          />
        </Box>
      ) : (
        <Tools>
          <Tool label={t('Search')} icon="search" action={() => session.search()} />
        </Tools>
      )}
    </Row>
  );
}

const NO_ICON = (): undefined => undefined;

/** What runs, and what it costs in time, memory, energy, disk and network. */
export function MonitorApp({
  window,
  session,
  iconOf = NO_ICON,
}: {
  readonly window: ProgramWindow;
  readonly session: MonitorSession;
  readonly iconOf?: (app: string) => ShellIcon | undefined;
}): React.ReactElement {
  const t = useTranslation();
  const localize = useLocalize();
  const ground = useWindowKeys(window);
  React.useEffect(session.watch, [session]);
  const kept = React.useSyncExternalStore(
    session.kept.subscribe,
    session.kept.state,
    session.kept.state,
  );
  const view = React.useSyncExternalStore(
    session.view.subscribe,
    session.view.state,
    session.view.state,
  );
  const derived = React.useSyncExternalStore(
    session.now.subscribe,
    session.now.state,
    session.now.state,
  );
  const { tab, scope, sorts } = kept;
  const sort = sorts[tab];
  const named = useNamed();
  const shown = React.useMemo(
    () =>
      shownRows((derived?.rows ?? []).map(named), {
        scope,
        query: view.query,
        value: sortValue(tab, sort.column),
        down: sort.down,
        closed: view.closed,
      }),
    [derived, named, scope, view.query, view.closed, tab, sort],
  );
  const widths = React.useMemo(
    () =>
      Object.fromEntries(
        Object.entries(kept.widths).flatMap(([id, width]) =>
          id.startsWith(`${tab}.`) ? [[id.slice(tab.length + 1), width]] : [],
        ),
      ),
    [kept.widths, tab],
  );
  const width = window.width > 0 ? window.width : 920;
  const height = window.height > 0 ? window.height : 600;
  const { backdrop } = window;
  const through = backdrop !== undefined && !useKgxUi().viewport.reducedTransparency;
  React.useLayoutEffect(() => {
    backdrop?.([{ x: 0, y: 0, width, height }], 'vibrancy');
  }, [backdrop, width, height]);
  const { pids, anchor } = view.chosen;
  const empty = !derived || shown.length === 0;
  return (
    <Box
      boxRef={ground}
      tabIndex={0}
      dataKind="monitor-app"
      onKeyDown={(event) => {
        if (monitorKey(session, shown, event)) event.preventDefault();
      }}
      style={{
        ...BARE,
        // What is behind shines through only a little: the lines of the table have to be read.
        ...(through ? { material: new SolidMaterial(colorToken('surface', 0.55)) } : {}),
        layout: {
          ...column.layout,
          position: 'relative',
          width: pct(100),
          height: pct(100),
          overflow: 'hidden',
        },
      }}
    >
      <Bar
        window={window}
        session={session}
        tab={tab}
        query={view.query}
        searching={view.searching}
        chosen={pids.size}
      />
      <Box style={{ layout: { position: 'relative', flexGrow: 1, minHeight: px(0) } }}>
        <ProcessTable
          key={tab}
          rows={shown}
          columns={shownColumns(tab, kept.columns)}
          widths={widths}
          sort={sort}
          tree={scope === 'tree'}
          chosen={pids}
          focus={pids.size === 1 ? anchor : null}
          width={width}
          height={Math.max(60, height - HEADER - SUMMARY)}
          menu={localizeMenu(processEntries(session), localize)}
          headMenu={localizeMenu(columnEntries(session), localize)}
          iconOf={iconOf}
          onSort={(id) => session.sortBy(id)}
          onWidth={(id, next) => session.setWidth(id, next)}
          onChoose={(pid, how) => session.press(shown, pid, how)}
          onFold={(pid) => session.fold(pid)}
          onOpen={({ pid }) => session.inspect(pid)}
        />
        {empty && (
          <Box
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
            <Text size={13} tone="secondary">
              {t(derived ? 'No Matching Processes' : 'Reading the system…')}
            </Text>
          </Box>
        )}
      </Box>
      {derived && <Summary session={session} derived={derived} tab={tab} width={width} />}
      <Ending session={session} at={null} />
    </Box>
  );
}
