/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { colorToken, corners, insets, pct, px, rgba, SolidMaterial } from '@kgx/ir';
import {
  Box,
  KgxIcon,
  Pressable,
  Row,
  ScrollView,
  SearchField,
  Stack,
  Text,
  WindowControls,
  type SemanticIconName,
} from '@kgx/ui';
import { useTranslation } from '../../locale/i18n.js';
import { useWindowMaterial } from '../../view/material.js';
import type { ProgramWindow } from '../host.js';
import { HEADER } from '../tools.js';
import { sourceTint } from './shared.js';
import type { MusicSession } from './session.js';
import type { MusicNavSection, MusicState } from './types.js';

export const MUSIC_SIDEBAR_WIDTH = 248;

interface NavItem {
  readonly id: MusicNavSection;
  readonly label: string;
  readonly icon: SemanticIconName;
}

function SidebarRow({
  active,
  icon,
  label,
  badge,
  dotColor,
  onPress,
}: {
  readonly active: boolean;
  readonly icon?: SemanticIconName;
  readonly label: string;
  readonly badge?: string | undefined;
  readonly dotColor?: ReturnType<typeof rgba> | ReturnType<typeof colorToken> | undefined;
  readonly onPress: () => void;
}): React.ReactElement {
  return (
    <Pressable
      ariaLabel={label}
      onActivate={onPress}
      style={{
        layout: {
          width: pct(100),
          padding: insets(6, 10),
          display: 'flex',
          alignItems: 'center',
        },
        corners: corners(8, 'superellipse', 1.2),
        material: new SolidMaterial(active ? rgba(250, 48, 92, 0.18) : rgba(0, 0, 0, 0)),
        cursor: 'pointer',
      }}
    >
      <Row align="center" gapPx={9} style={{ layout: { width: pct(100) } }}>
        {dotColor ? (
          <Box
            style={{
              layout: { width: px(8), height: px(8), flexShrink: 0, margin: insets(0, 3) },
              corners: corners(4, 'round'),
              material: new SolidMaterial(dotColor),
            }}
          />
        ) : (
          icon && (
            <KgxIcon
              name={icon}
              size={15}
              color={active ? rgba(255, 76, 112, 1) : rgba(255, 76, 112, 0.85)}
            />
          )
        )}
        <Text
          size={13}
          weight={active ? 600 : 400}
          style={{
            layout: { flexGrow: 1, minWidth: px(0) },
            typography: {
              truncate: true,
              color: active ? colorToken('textPrimary') : colorToken('textPrimary', 0.88),
            },
          }}
        >
          {label}
        </Text>
        {badge && (
          <Text size={10.5} tone="secondary" style={{ layout: { flexShrink: 0 } }}>
            {badge}
          </Text>
        )}
      </Row>
    </Pressable>
  );
}

function SectionHeading({
  title,
  actionIcon,
  actionLabel,
  onAction,
}: {
  readonly title: string;
  readonly actionIcon?: SemanticIconName;
  readonly actionLabel?: string;
  readonly onAction?: () => void;
}): React.ReactElement {
  return (
    <Row
      align="center"
      justify="between"
      style={{ layout: { width: pct(100), padding: insets(12, 10, 4, 10) } }}
    >
      <Text size={11} weight={700} tone="secondary">
        {title}
      </Text>
      {actionIcon && onAction && (
        <Pressable
          ariaLabel={actionLabel ?? title}
          onActivate={onAction}
          style={{ layout: { padding: insets(2) }, cursor: 'pointer' }}
        >
          <KgxIcon name={actionIcon} size={13} color={colorToken('textSecondary')} />
        </Pressable>
      )}
    </Row>
  );
}

/** Floating Liquid Glass Left Sidebar matching Apple Music macOS layout. */
export function MusicSidebar({
  window,
  session,
  state,
}: {
  readonly window: ProgramWindow;
  readonly session: MusicSession;
  readonly state: MusicState;
}): React.ReactElement {
  const t = useTranslation();
  const material = useWindowMaterial('vibrancy');

  const discoverItems: readonly NavItem[] = [
    { id: 'home', label: t('musicHome'), icon: 'home' },
    { id: 'browse', label: t('musicBrowse'), icon: 'compass' },
    { id: 'radio', label: t('musicRadio'), icon: 'radio' },
  ];

  const libraryItems: readonly NavItem[] = [
    { id: 'recent', label: t('musicRecentlyAdded'), icon: 'clock' },
    { id: 'artists', label: t('musicArtists'), icon: 'user' },
    { id: 'albums', label: t('musicAlbums'), icon: 'layers' },
    { id: 'songs', label: t('musicSongs'), icon: 'music' },
    { id: 'genres', label: t('musicGenres'), icon: 'tags' },
    { id: 'downloaded', label: t('musicDownloaded'), icon: 'download' },
  ];

  return (
    <Stack
      gapPx={0}
      style={{
        layout: {
          width: px(MUSIC_SIDEBAR_WIDTH),
          height: pct(100),
          flexShrink: 0,
        },
        material,
        border: { width: 1, style: 'solid', color: colorToken('textPrimary', 0.08) },
      }}
    >
      <Row
        align="center"
        justify="between"
        style={{
          layout: {
            height: px(HEADER),
            padding: insets(0, 14),
            flexShrink: 0,
          },
        }}
      >
        {window.controls ? <WindowControls {...window.controls} /> : <Box />}
        <Row align="center" gapPx={6}>
          <Pressable
            ariaLabel={t('musicAccounts')}
            onActivate={() => session.setAccountsOpen(true)}
            style={{
              layout: { padding: insets(5) },
              corners: corners(8, 'round'),
              material: new SolidMaterial(colorToken('textPrimary', 0.06)),
              cursor: 'pointer',
            }}
          >
            <KgxIcon name="settings" size={14} color={colorToken('textSecondary')} />
          </Pressable>
        </Row>
      </Row>

      <Box style={{ layout: { padding: insets(0, 12, 10, 12), flexShrink: 0 } }}>
        <SearchField
          value={state.searchQuery}
          placeholder={t('musicSearchPlaceholder')}
          onChange={(v) => session.setSearch(v)}
          size="sm"
        />
      </Box>

      <ScrollView style={{ layout: { flexGrow: 1, minHeight: px(0) } }}>
        <Stack gapPx={2} style={{ layout: { padding: insets(0, 8, 16, 8) } }}>
          {discoverItems.map((it) => (
            <SidebarRow
              key={it.id}
              active={state.section === it.id}
              icon={it.icon}
              label={it.label}
              onPress={() => session.setSection(it.id)}
            />
          ))}

          <SectionHeading title={t('musicLibrary')} />
          {libraryItems.map((it) => (
            <SidebarRow
              key={it.id}
              active={state.section === it.id}
              icon={it.icon}
              label={it.label}
              onPress={() => session.setSection(it.id)}
            />
          ))}

          <SectionHeading
            title={t('musicSources')}
            actionIcon="plus"
            actionLabel={t('musicAccounts')}
            onAction={() => session.setAccountsOpen(true)}
          />
          {state.providers.map((prov) => {
            const navId: MusicNavSection = `source:${prov.source}`;
            return (
              <SidebarRow
                key={prov.source}
                active={state.section === navId}
                dotColor={
                  prov.connected ? sourceTint(prov.source) : colorToken('textSecondary', 0.3)
                }
                label={prov.name}
                badge={
                  prov.defaultPinned
                    ? state.rsnraSignedIn
                      ? 'Synced'
                      : 'Default'
                    : prov.connected
                      ? 'Live'
                      : 'Off'
                }
                onPress={() => {
                  if (
                    !prov.connected &&
                    (prov.source === 'spotify' || prov.source === 'subsonic')
                  ) {
                    session.setAccountsOpen(true);
                  } else {
                    session.setSection(navId);
                  }
                }}
              />
            );
          })}

          <SectionHeading
            title={t('musicPlaylists')}
            actionIcon="plus"
            actionLabel={t('musicNewPlaylist')}
            onAction={() =>
              void session.createPlaylist(`Playlist ${state.catalog.playlists.length + 1}`)
            }
          />
          {state.catalog.playlists.map((pl) => {
            const navId: MusicNavSection = `playlist:${pl.id}`;
            return (
              <SidebarRow
                key={pl.id}
                active={state.section === navId}
                icon="list"
                label={pl.name}
                badge={String(pl.trackCount)}
                onPress={() => session.setSection(navId)}
              />
            );
          })}
        </Stack>
      </ScrollView>

      {/* Subtle pinned rsnra.link account pill */}
      <Pressable
        ariaLabel="rsnra.link account"
        onActivate={() => session.setAccountsOpen(true)}
        style={{
          layout: {
            margin: insets(8, 10, 10, 10),
            padding: insets(8, 10),
            flexShrink: 0,
          },
          corners: corners(10, 'superellipse', 1.3),
          material: new SolidMaterial(colorToken('textPrimary', 0.055)),
          border: { width: 1, style: 'solid', color: colorToken('textPrimary', 0.08) },
          cursor: 'pointer',
        }}
      >
        <Row align="center" gapPx={8}>
          <Box
            style={{
              layout: { width: px(8), height: px(8), flexShrink: 0 },
              corners: corners(4, 'round'),
              material: new SolidMaterial(rgba(250, 48, 92, 0.95)),
            }}
          />
          <Stack gapPx={0} style={{ layout: { flexGrow: 1, minWidth: px(0) } }}>
            <Text size={11.5} weight={600} style={{ typography: { truncate: true } }}>
              {state.rsnraSignedIn
                ? (state.rsnraUserLabel ?? 'rsnra.link')
                : 'rsnra.link · Default'}
            </Text>
            <Text size={10} tone="secondary" style={{ typography: { truncate: true } }}>
              {state.rsnraSignedIn ? 'Library synced' : 'Sign in for saved playlists'}
            </Text>
          </Stack>
          <KgxIcon name="chevron-right" size={13} color={colorToken('textSecondary')} />
        </Row>
      </Pressable>
    </Stack>
  );
}
