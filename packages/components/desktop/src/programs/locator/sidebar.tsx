/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { colorToken, corners, insets, pct, px, SolidMaterial, transparentColor } from '@kgx/ir';
import {
  Box,
  Glass,
  KgxIcon,
  Pressable,
  Row,
  SegmentedControl,
  Spinner,
  Stack,
  Text,
  WindowControls,
} from '@kgx/ui';
import { useTranslation } from '../../locale/i18n.js';
import { useSystemTimeLocale } from '../../locale/system.js';
import type { ProgramWindow } from '../host.js';
import { distanceKm, formatDistance, formatFreshness } from './geo.js';
import type { LocatorSession, LocatorState } from './session.js';
import { MeTab } from './sidebar-me.js';
import { EntityThumb } from './silhouettes.js';
import type {
  LocatorDevice,
  LocatorEntity,
  LocatorItem,
  LocatorPerson,
  LocatorProviderKind,
  LocatorTab,
} from './types.js';

export const LOCATOR_SIDEBAR_WIDTH = 344;

const TABS: readonly LocatorTab[] = ['people', 'devices', 'items', 'me'];

function providerShortLabel(
  kind: LocatorProviderKind,
  t: ReturnType<typeof useTranslation>,
): string {
  if (kind === 'yuzu-findd') return t('locProviderYuzu');
  if (kind === 'apple-bridge') return t('locProviderApple');
  return t('locProviderGoogle');
}

function EntityRow({
  entity,
  selected,
  refreshing,
  subtitle,
  extraLine,
  rightText,
  providerTag,
  onSelect,
}: {
  readonly entity: LocatorEntity;
  readonly selected: boolean;
  readonly refreshing: boolean;
  readonly subtitle: string;
  readonly extraLine?: string;
  readonly rightText: string;
  readonly providerTag?: string;
  readonly onSelect: () => void;
}): React.ReactElement {
  const [hovered, setHovered] = React.useState(false);
  const titleColor = selected ? colorToken('accentForeground') : colorToken('textPrimary');
  const subColor = selected ? colorToken('accentForeground', 0.84) : colorToken('textSecondary');

  return (
    <Pressable
      ariaLabel={entity.name}
      ariaPressed={selected}
      onPointerEnter={() => setHovered(true)}
      onPointerLeave={() => setHovered(false)}
      onActivate={onSelect}
      style={{
        layout: { width: pct(100), padding: insets(8, 10) },
        corners: corners(12, 'superellipse', 1.4),
        material: new SolidMaterial(selected ? colorToken('accent') : transparentColor),
        cursor: 'pointer',
        states: selected
          ? undefined
          : { hover: { material: new SolidMaterial(colorToken('surfaceHover')) } },
      }}
    >
      <Row gapPx={11} align="center" style={{ layout: { width: pct(100) } }}>
        <EntityThumb entity={entity} size={38} selected={selected} />
        <Stack gapPx={2} style={{ layout: { minWidth: px(0), flexGrow: 1 } }}>
          <Row gapPx={6} align="center">
            <Text
              size={13.5}
              weight={600}
              style={{ typography: { color: titleColor, truncate: true } }}
            >
              {entity.name}
            </Text>
            {providerTag && (hovered || selected) && (
              <Box
                style={{
                  layout: { padding: insets(1, 5), flexShrink: 0 },
                  corners: corners(5, 'round'),
                  material: new SolidMaterial(
                    selected
                      ? colorToken('accentForeground', 0.2)
                      : colorToken('surfaceElevated', 0.85),
                  ),
                }}
              >
                <Text
                  size={9.5}
                  weight={600}
                  style={{
                    typography: {
                      color: selected
                        ? colorToken('accentForeground')
                        : colorToken('textSecondary'),
                    },
                  }}
                >
                  {providerTag}
                </Text>
              </Box>
            )}
          </Row>
          <Text size={11.5} style={{ typography: { color: subColor, truncate: true } }}>
            {subtitle}
          </Text>
          {extraLine && (
            <Text size={10.5} style={{ typography: { color: subColor, truncate: true } }}>
              {extraLine}
            </Text>
          )}
        </Stack>
        <Box style={{ layout: { flexShrink: 0 } }}>
          {refreshing ? (
            <Spinner size="sm" />
          ) : (
            <Text size={11.5} weight={500} style={{ typography: { color: subColor } }}>
              {rightText}
            </Text>
          )}
        </Box>
      </Row>
    </Pressable>
  );
}

export function LocatorSidebar({
  window,
  session,
  state,
  onOpenAdd,
  onOpenProviders,
  onOpenNotifications,
  onOpenHelpFriend,
}: {
  readonly window: ProgramWindow;
  readonly session: LocatorSession;
  readonly state: LocatorState;
  readonly onOpenAdd: () => void;
  readonly onOpenProviders: () => void;
  readonly onOpenNotifications: () => void;
  readonly onOpenHelpFriend: () => void;
}): React.ReactElement {
  const t = useTranslation();
  const locale = useSystemTimeLocale();
  const now = Date.now();

  const fresh = (ts: number) =>
    formatFreshness(ts, now, {
      now: t('locNow'),
      mins: (n) => t('locMinsAgo', { n }),
      hrs: (n) => t('locHrsAgo', { n }),
      days: (n) => t('locDaysAgo', { n }),
      wks: (n) => t('locWksAgo', { n }),
    });

  const distOf = (entity: LocatorEntity): string =>
    entity.coord
      ? formatDistance(locale, distanceKm(state.me.coord, entity.coord), t('locNearby'))
      : '';

  const tabTitle =
    state.tab === 'people'
      ? t('locPeople')
      : state.tab === 'devices'
        ? t('locDevices')
        : state.tab === 'items'
          ? t('locItems')
          : t('locMe');

  const tabItems = TABS.map((value) => ({
    value,
    label:
      value === 'people'
        ? t('locPeople')
        : value === 'devices'
          ? t('locDevices')
          : value === 'items'
            ? t('locItems')
            : t('locMe'),
  }));

  const myDevices = state.devices.filter((d) => d.group === 'mine');
  const sharedDevices = state.devices.filter((d) => d.group === 'shared');
  const myItems = state.items.filter((i) => i.group === 'mine');
  const sharedItems = state.items.filter((i) => i.group === 'shared');

  const renderPerson = (p: LocatorPerson) => (
    <EntityRow
      key={p.id}
      entity={p}
      selected={state.selectedId === p.id}
      refreshing={state.refreshing}
      subtitle={`${p.place ?? t('locAddrUnavailable')} · ${fresh(p.updatedAt)}`}
      rightText={distOf(p)}
      providerTag={providerShortLabel(p.provider, t)}
      onSelect={() => session.select(p.id)}
    />
  );

  const renderDevice = (d: LocatorDevice) => (
    <EntityRow
      key={d.id}
      entity={d}
      selected={state.selectedId === d.id}
      refreshing={state.refreshing || d.sound === 'connecting'}
      subtitle={
        !d.coord
          ? t('locNoLocation')
          : `${d.place ?? t('locAddrUnavailable')} · ${fresh(d.updatedAt)}`
      }
      extraLine={
        d.lost.active
          ? t('locLostActive')
          : d.sound === 'pending'
            ? t('locSoundPending')
            : d.ownerName
      }
      rightText={d.coord ? distOf(d) : ''}
      providerTag={providerShortLabel(d.provider, t)}
      onSelect={() => session.select(d.id)}
    />
  );

  const renderItem = (it: LocatorItem) => (
    <EntityRow
      key={it.id}
      entity={it}
      selected={state.selectedId === it.id}
      refreshing={state.refreshing || it.sound === 'connecting'}
      subtitle={
        !it.coord
          ? t('locNoLocation')
          : `${it.place ?? t('locAddrUnavailable')} · ${fresh(it.updatedAt)}`
      }
      extraLine={it.sharedWith ? t('locSharedWith', { name: it.sharedWith }) : undefined}
      rightText={it.coord ? distOf(it) : ''}
      providerTag={providerShortLabel(it.provider, t)}
      onSelect={() => session.select(it.id)}
    />
  );

  return (
    <Box
      dataKind="locator-sidebar"
      style={{
        layout: {
          position: 'absolute',
          inset: { top: px(10), left: px(10), bottom: px(10) },
          width: px(LOCATOR_SIDEBAR_WIDTH),
        },
      }}
    >
      <Glass paddingPx={12} radiusPx={18} style={{ layout: { width: pct(100), height: pct(100) } }}>
        <Stack gapPx={10} style={{ layout: { width: pct(100), height: pct(100) } }}>
          <Row
            justify="between"
            align="center"
            style={{ layout: { height: px(28), flexShrink: 0 } }}
          >
            {window.controls ? <WindowControls {...window.controls} /> : <Box />}
            <Pressable
              ariaLabel={t('locRefresh')}
              onActivate={() => void session.refresh()}
              style={{
                layout: {
                  width: px(28),
                  height: px(28),
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                },
                corners: corners(14, 'round'),
                material: new SolidMaterial(transparentColor),
                cursor: 'pointer',
                states: { hover: { material: new SolidMaterial(colorToken('surfaceHover')) } },
              }}
            >
              {state.refreshing ? (
                <Spinner size="sm" />
              ) : (
                <KgxIcon name="refresh" size={14} color={colorToken('textSecondary')} />
              )}
            </Pressable>
          </Row>

          <SegmentedControl<LocatorTab>
            size="sm"
            aria-label={t('Locator')}
            value={state.tab}
            items={tabItems}
            onChange={(next) => session.setTab(next)}
          />

          <Row
            justify="between"
            align="center"
            style={{ layout: { padding: insets(2, 4, 0, 4), flexShrink: 0 } }}
          >
            <Stack gapPx={2} style={{ layout: { minWidth: px(0), flexGrow: 1 } }}>
              <Text size={22} weight={700}>
                {tabTitle}
              </Text>
              {state.tab === 'me' && (
                <Text size={12} tone="secondary" style={{ typography: { truncate: true } }}>
                  {state.me.streetAddress}
                </Text>
              )}
            </Stack>
            <Pressable
              ariaLabel={t('locAdd')}
              onActivate={onOpenAdd}
              style={{
                layout: {
                  width: px(30),
                  height: px(30),
                  flexShrink: 0,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                },
                corners: corners(15, 'round'),
                material: new SolidMaterial(colorToken('surfaceSecondary', 0.85)),
                border: { width: 1, style: 'solid', color: colorToken('borderSubtle') },
                cursor: 'pointer',
                states: { hover: { material: new SolidMaterial(colorToken('surfaceHover')) } },
              }}
            >
              <KgxIcon name="plus" size={16} color={colorToken('textPrimary')} />
            </Pressable>
          </Row>

          <Stack
            gapPx={6}
            style={{
              layout: {
                flexGrow: 1,
                minHeight: px(0),
                width: pct(100),
                overflow: 'auto',
                padding: insets(2, 0, 4, 0),
              },
            }}
          >
            {state.tab === 'people' && state.people.map(renderPerson)}

            {state.tab === 'devices' && (
              <>
                <Text
                  size={11}
                  weight={600}
                  tone="secondary"
                  style={{ layout: { padding: insets(4, 8, 2, 8) } }}
                >
                  {t('locMyDevices')}
                </Text>
                {myDevices.map(renderDevice)}
                {sharedDevices.length > 0 && (
                  <>
                    <Text
                      size={11}
                      weight={600}
                      tone="secondary"
                      style={{ layout: { padding: insets(10, 8, 2, 8) } }}
                    >
                      {t('locSharedDevices')}
                    </Text>
                    {sharedDevices.map(renderDevice)}
                  </>
                )}
              </>
            )}

            {state.tab === 'items' && (
              <>
                <Text
                  size={11}
                  weight={600}
                  tone="secondary"
                  style={{ layout: { padding: insets(4, 8, 2, 8) } }}
                >
                  {t('locMyItems')}
                </Text>
                {myItems.map(renderItem)}
                {sharedItems.length > 0 && (
                  <>
                    <Text
                      size={11}
                      weight={600}
                      tone="secondary"
                      style={{ layout: { padding: insets(10, 8, 2, 8) } }}
                    >
                      {t('locSharedItems')}
                    </Text>
                    {sharedItems.map(renderItem)}
                  </>
                )}
              </>
            )}

            {state.tab === 'me' && (
              <MeTab
                session={session}
                state={state}
                onOpenProviders={onOpenProviders}
                onOpenNotifications={onOpenNotifications}
                onOpenHelpFriend={onOpenHelpFriend}
              />
            )}
          </Stack>
        </Stack>
      </Glass>
    </Box>
  );
}
