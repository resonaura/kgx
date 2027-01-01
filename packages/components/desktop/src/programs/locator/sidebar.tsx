/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { colorToken, insets, pct, px } from '@kgx/ir';
import { Box, Row, SegmentedControl, Stack, Text, WindowControls } from '@kgx/ui';
import { useTranslation } from '../../locale/i18n.js';
import { useWindowMaterial } from '../../view/material.js';
import type { ProgramWindow } from '../host.js';
import { HEADER, Tool, Tools } from '../tools.js';
import { EntityRow } from './rows.js';
import type { LocatorSession, LocatorState } from './session.js';
import { MeTab } from './sidebar-me.js';
import { SIGNS } from './signs.js';
import type { LocatorEntity, LocatorTab } from './types.js';

export const LOCATOR_SIDEBAR_WIDTH = 320;

const TABS = [
  ['people', 'locPeople'],
  ['devices', 'locDevices'],
  ['items', 'locItems'],
  ['me', 'locMe'],
] as const satisfies readonly (readonly [LocatorTab, string])[];

function Heading({ children }: { readonly children: string }): React.ReactElement {
  return (
    <Text
      size={11}
      weight={600}
      tone="secondary"
      style={{ layout: { padding: insets(10, 10, 4, 10) } }}
    >
      {children}
    </Text>
  );
}

function Empty({
  title,
  detail,
}: {
  readonly title: string;
  readonly detail: string;
}): React.ReactElement {
  return (
    <Stack gapPx={4} align="center" style={{ layout: { padding: insets(48, 24) } }}>
      <Text size={14} weight={600}>
        {title}
      </Text>
      <Text size={12} tone="secondary" style={{ typography: { align: 'center' } }}>
        {detail}
      </Text>
    </Stack>
  );
}

/** The list on the left, up to the edges of the window; the map shines through it. */
export function LocatorSidebar({
  window,
  session,
  state,
  onInspect,
  onOpenAdd,
  onOpenProviders,
  onOpenNotifications,
}: {
  readonly window: ProgramWindow;
  readonly session: LocatorSession;
  readonly state: LocatorState;
  readonly onInspect: () => void;
  readonly onOpenAdd: () => void;
  readonly onOpenProviders: () => void;
  readonly onOpenNotifications: () => void;
}): React.ReactElement {
  const t = useTranslation();
  const material = useWindowMaterial('vibrancy');
  const title = t(TABS.find(([tab]) => tab === state.tab)?.[1] ?? 'locPeople');
  const row = (entity: LocatorEntity) => (
    <EntityRow
      key={entity.id}
      entity={entity}
      session={session}
      state={state}
      onInspect={onInspect}
    />
  );
  const groups = (
    list: readonly (LocatorEntity & { readonly group: 'mine' | 'shared' })[],
    mine: string,
    shared: string,
  ) =>
    [
      [mine, list.filter((one) => one.group === 'mine')] as const,
      [shared, list.filter((one) => one.group === 'shared')] as const,
    ].map(
      ([name, found]) =>
        found.length > 0 && (
          <React.Fragment key={name}>
            <Heading>{name}</Heading>
            {found.map(row)}
          </React.Fragment>
        ),
    );

  const deviceGroups = () => {
    const mine = state.devices.filter((one) => one.group === 'mine');
    const shared = state.devices.filter((one) => one.group === 'shared');
    const byOwner = new Map<string, LocatorEntity[]>();
    const unnamed: LocatorEntity[] = [];
    for (const dev of shared) {
      const owner = dev.ownerName?.trim();
      if (owner) {
        const list = byOwner.get(owner) ?? [];
        list.push(dev);
        byOwner.set(owner, list);
      } else {
        unnamed.push(dev);
      }
    }
    const sections: (readonly [string, readonly LocatorEntity[]])[] = [
      ...(mine.length > 0 ? [[t('locMyDevices'), mine] as const] : []),
      ...[...byOwner.entries()]
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([owner, list]) => [owner, list] as const),
      ...(unnamed.length > 0 ? [[t('locSharedDevices'), unnamed] as const] : []),
    ];
    return sections.map(([name, found]) => (
      <React.Fragment key={name}>
        <Heading>{name}</Heading>
        {found.map(row)}
      </React.Fragment>
    ));
  };

  return (
    <Box
      dataKind="locator-sidebar"
      style={{
        layout: {
          position: 'absolute',
          inset: { top: px(0), left: px(0), bottom: px(0) },
          width: px(LOCATOR_SIDEBAR_WIDTH),
          display: 'flex',
          direction: 'column',
        },
        material,
        pointerEvents: 'auto',
        border: {
          width: 0,
          style: 'solid',
          color: colorToken('borderSubtle'),
          sides: { right: { width: 1, color: colorToken('borderSubtle') } },
        },
      }}
    >
      <Row
        justify="between"
        align="center"
        style={{ layout: { height: px(HEADER), flexShrink: 0, padding: insets(0, 14) } }}
      >
        {window.controls ? <WindowControls {...window.controls} /> : <Box />}
      </Row>
      <Box style={{ layout: { flexShrink: 0, padding: insets(0, 16) } }}>
        <SegmentedControl<LocatorTab>
          aria-label={t('Locator')}
          value={state.tab}
          items={TABS.map(([value, label]) => ({ value, label: t(label) }))}
          onChange={(next) => session.setTab(next)}
        />
      </Box>
      <Row
        justify="between"
        align="center"
        style={{ layout: { flexShrink: 0, height: px(56), padding: insets(0, 14, 0, 18) } }}
      >
        <Text size={22} weight={700}>
          {title}
        </Text>
        {state.tab !== 'me' && state.adds.length > 0 && (
          <Tools>
            <Tool label={t('locAdd')} icon={SIGNS.add} action={onOpenAdd} />
          </Tools>
        )}
      </Row>
      <Box
        style={{
          layout: {
            flexGrow: 1,
            minHeight: px(0),
            width: pct(100),
            overflow: 'auto',
            padding: insets(6, 6, 10, 6),
          },
          border: {
            width: 0,
            style: 'solid',
            color: colorToken('borderSubtle'),
            sides: { top: { width: 1, color: colorToken('borderSubtle') } },
          },
        }}
      >
        {state.tab === 'people' && state.people.map(row)}
        {state.tab === 'people' && state.people.length === 0 && (
          <Empty title={t('locNoPeople')} detail={t('locNoPeopleDesc')} />
        )}
        {state.tab === 'devices' && deviceGroups()}
        {state.tab === 'devices' && state.devices.length === 0 && !state.refreshing && (
          <Empty title={t('locNoDevices')} detail={t('locNoDevicesDesc')} />
        )}
        {state.tab === 'items' && groups(state.items, t('locMyItems'), t('locSharedItems'))}
        {state.tab === 'items' && state.items.length === 0 && (
          <Empty title={t('locNoItems')} detail={t('locNoItemsDesc')} />
        )}
        {state.tab === 'me' && (
          <MeTab
            session={session}
            state={state}
            onOpenProviders={onOpenProviders}
            onOpenNotifications={onOpenNotifications}
          />
        )}
      </Box>
    </Box>
  );
}
