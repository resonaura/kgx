/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { colorToken, corners, insets, pct, px, SolidMaterial } from '@kgx/ir';
import {
  Badge,
  Box,
  Button,
  KgxIcon,
  Pressable,
  Row,
  SearchField,
  SidebarLayout,
  Stack,
  Text,
  WINDOW_HEADER_HEIGHT,
  WINDOW_LIGHTS_INSET,
  WindowControls,
  type SemanticIconName,
} from '@kgx/ui';
import { STORE_APP_NAME } from '../../locale/programs/apps/app-store.js';
import { BARE, useBackdrop } from '../files.js';
import type { ProgramWindow } from '../host.js';
import { AppDetailView } from './detail.js';
import { DiscoverView } from './discover.js';
import type { AppStoreSession } from './session.js';
import type { StoreSection } from './types.js';
import { InstalledAccountView, UpdatesView } from './updates-installed.js';

export interface AppStoreAppProps {
  readonly window: ProgramWindow;
  readonly session: AppStoreSession;
}

const SIDEBAR_WIDTH = 220;

const NAV_ITEMS: readonly {
  readonly id: Exclude<StoreSection, 'installed'>;
  readonly label: string;
  readonly icon: SemanticIconName;
}[] = [
  { id: 'discover', label: 'Discover', icon: 'compass' },
  { id: 'create', label: 'Create', icon: 'paintbrush' },
  { id: 'work', label: 'Work', icon: 'layers' },
  { id: 'play', label: 'Play', icon: 'play' },
  { id: 'develop', label: 'Develop', icon: 'terminal' },
  { id: 'categories', label: 'Categories', icon: 'layout-grid' },
  { id: 'updates', label: 'Updates', icon: 'download' },
];

export function AppStoreApp({ window: win, session }: AppStoreAppProps): React.ReactElement {
  useBackdrop(win, SIDEBAR_WIDTH);
  const state = React.useSyncExternalStore(
    session.state.subscribe,
    session.state.state,
    session.state.state,
  );

  React.useEffect(() => {
    if (state.loading && state.apps.length === 0) {
      void session.start();
    }
  }, [session, state.loading, state.apps.length]);

  const updateCount = state.apps.filter((a) => a.installed && Boolean(a.updateAvailable)).length;
  const installedCount = state.apps.filter((a) => a.installed).length;
  const selectedApp = state.selectedAppId
    ? (state.apps.find((a) => a.id === state.selectedAppId) ??
      state.searchResults.find((a) => a.id === state.selectedAppId) ??
      null)
    : null;
  const matchedRecipe = selectedApp?.recipeId
    ? state.recipes.find((r) => r.id === selectedApp.recipeId)
    : undefined;

  const sections = [
    {
      items: NAV_ITEMS.map((item) => ({
        id: item.id,
        label: item.label,
        icon: item.icon,
        ...(item.id === 'updates' && updateCount > 0 ? { badge: String(updateCount) } : {}),
      })),
    },
  ];

  const { controls } = win;

  return (
    <SidebarLayout
      style={BARE}
      sidebar={{
        width: SIDEBAR_WIDTH,
        backdrop: win.backdrop !== undefined,
        ariaLabel: STORE_APP_NAME,
        header: controls ? <WindowControls {...controls} /> : <Box />,
        beforeItems: (
          <Stack gapPx={8} style={{ layout: { margin: insets(6, 0, 10, 0), flexShrink: 0 } }}>
            <SearchField
              fullWidth
              aria-label={`Search ${STORE_APP_NAME}`}
              value={state.query}
              placeholder="Search"
              onChange={(value) => void session.setQuery(value)}
              onSubmit={() => void session.setQuery(state.query)}
            />
          </Stack>
        ),
        sections,
        selection: state.section,
        onSelectionChange: (id) => session.setSection(id as StoreSection),
        footer: (
          <Pressable
            ariaLabel="Account and Installed Apps"
            onActivate={() => session.setSection('installed')}
            style={{
              layout: { padding: insets(8, 10), width: pct(100) },
              corners: corners(10, 'superellipse'),
              ...(state.section === 'installed'
                ? { material: new SolidMaterial(colorToken('controlFill')) }
                : {}),
            }}
          >
            <Row justify="between" align="center" gapPx={8}>
              <Row align="center" gapPx={8} style={{ layout: { minWidth: px(0), flexGrow: 1 } }}>
                <Box
                  style={{
                    layout: {
                      width: px(28),
                      height: px(28),
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      flexShrink: 0,
                    },
                    corners: corners(14, 'round'),
                    material: new SolidMaterial(colorToken('accent')),
                  }}
                >
                  <KgxIcon name="user" size={14} color={colorToken('accentForeground')} />
                </Box>
                <Stack gapPx={1} style={{ layout: { minWidth: px(0), flexGrow: 1 } }}>
                  <Text size={12} weight={600} style={{ typography: { truncate: true } }}>
                    Account & Apps
                  </Text>
                  <Text size={10} tone="secondary" style={{ typography: { truncate: true } }}>
                    {installedCount} installed · {state.channel}
                  </Text>
                </Stack>
              </Row>
              {state.distro && (
                <Badge size="sm" variant="soft">
                  {state.distro.name}
                </Badge>
              )}
            </Row>
          </Pressable>
        ),
      }}
      toolbar={(trigger) => (
        <Row
          justify="between"
          align="center"
          gapPx={12}
          style={{
            layout: {
              height: px(WINDOW_HEADER_HEIGHT),
              padding: insets(0, 16, 0, WINDOW_LIGHTS_INSET),
              flexShrink: 0,
            },
          }}
        >
          <Row align="center" gapPx={10}>
            {trigger && controls && <WindowControls {...controls} />}
            {trigger}
            <Text size={15} weight={600}>
              {selectedApp ? selectedApp.name : STORE_APP_NAME}
            </Text>
            {session.host.store.mode === 'mock-testbench' && (
              <Badge size="sm" variant="soft">
                Testbench
              </Badge>
            )}
          </Row>
          <Row align="center" gapPx={8}>
            <Button
              size="sm"
              variant="secondary"
              icon={<KgxIcon name="package" size={13} />}
              onClick={() => session.setSection('installed')}
            >
              Run .exe
            </Button>
            <Button
              size="sm"
              variant="ghost"
              aria-label="Refresh Store"
              icon={<KgxIcon name="refresh" size={14} />}
              onClick={() => void session.refresh()}
            />
          </Row>
        </Row>
      )}
    >
      <Box
        dataKind="app-store-content"
        style={{
          layout: {
            flexGrow: 1,
            minHeight: px(0),
            overflow: 'auto',
            padding: insets(14, 22, 26, 22),
          },
        }}
      >
        <Stack gapPx={14} style={{ layout: { width: pct(100) } }}>
          {state.error && (
            <Box
              style={{
                layout: { padding: insets(10, 14) },
                corners: corners(10),
                material: new SolidMaterial(colorToken('surfaceElevated')),
                border: { width: 1, style: 'solid', color: colorToken('critical') },
              }}
            >
              <Row justify="between" align="center" gapPx={8}>
                <Text size={12}>{state.error}</Text>
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() => session.state.set((s) => ({ ...s, error: null }))}
                >
                  Dismiss
                </Button>
              </Row>
            </Box>
          )}
          {state.notice && (
            <Box
              style={{
                layout: { padding: insets(8, 12) },
                corners: corners(10),
                material: new SolidMaterial(colorToken('controlFill')),
              }}
            >
              <Row justify="between" align="center" gapPx={8}>
                <Text size={12} tone="secondary">
                  {state.notice}
                </Text>
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() => session.state.set((s) => ({ ...s, notice: null }))}
                >
                  OK
                </Button>
              </Row>
            </Box>
          )}

          {selectedApp ? (
            <AppDetailView
              app={selectedApp}
              distro={state.distro}
              recipe={matchedRecipe}
              progress={state.progressByApp[selectedApp.id]}
              reviews={state.reviewsByApp[selectedApp.id]?.reviews ?? []}
              ratingSummary={state.reviewsByApp[selectedApp.id]?.summary}
              busyExe={state.busyExe}
              onBack={() => session.closeDetail()}
              onInstall={(src) => void session.installApp(selectedApp.id, src)}
              onUpdate={(src) => void session.updateApp(selectedApp.id, src)}
              onRemove={(src) => void session.removeApp(selectedApp.id, src)}
              onOpen={() => void session.openApp(selectedApp.id)}
              onCancel={() => session.cancelInstall(selectedApp.id)}
              onLaunchRecipeMode={(recipeId, modeId) =>
                void session.launchWindowsInstaller({ recipeId, modeId })
              }
              onRequestNixSnippet={() => session.getNixSnippet(selectedApp)}
              onCopy={session.host.copy}
              onOpenPrivacySettings={
                session.host.openSettingsPage
                  ? () => session.host.openSettingsPage?.('Privacy')
                  : undefined
              }
              onSubmitReview={(review) =>
                session.submitReview({
                  appId: selectedApp.id,
                  version: selectedApp.version,
                  ...review,
                })
              }
            />
          ) : state.section === 'updates' ? (
            <UpdatesView
              apps={state.apps}
              channel={state.channel}
              progressByApp={state.progressByApp}
              onSelectApp={(id) => void session.openDetail(id)}
              onUpdate={(app) => void session.updateApp(app.id, app.source)}
              onUpdateAll={() => void session.updateAll()}
              onCancel={(id) => session.cancelInstall(id)}
              onOpenSoftwareUpdate={
                session.host.openSettingsPage
                  ? () => session.host.openSettingsPage?.('Software Update')
                  : undefined
              }
            />
          ) : state.section === 'installed' ? (
            <InstalledAccountView
              apps={state.apps}
              distro={state.distro}
              channel={state.channel}
              repoUrl={state.repoUrl}
              inventory={state.inventory}
              prefixes={state.prefixes}
              busyExe={state.busyExe}
              lastExeResult={state.lastExeResult}
              canSimulateDistro={session.host.store.setSimulatedDistro !== undefined}
              onSelectApp={(id) => void session.openDetail(id)}
              onOpenApp={(app) => void session.openApp(app.id)}
              onRemoveApp={(app) => void session.removeApp(app.id, app.source)}
              onSetChannel={(ch) => void session.setChannel(ch)}
              onSetSimulatedDistro={(fam) => void session.setSimulatedDistro(fam)}
              onRunExe={(path) => void session.launchWindowsInstaller(path ? { path } : {})}
            />
          ) : (
            <DiscoverView
              section={state.section}
              query={state.query}
              apps={state.apps}
              searchResults={state.searchResults}
              progressByApp={state.progressByApp}
              onSelectApp={(id) => void session.openDetail(id)}
              onInstall={(app) => void session.installApp(app.id, 'auto')}
              onUpdate={(app) => void session.updateApp(app.id, app.source)}
              onOpen={(app) => void session.openApp(app.id)}
              onCancel={(id) => session.cancelInstall(id)}
            />
          )}
        </Stack>
      </Box>
    </SidebarLayout>
  );
}
