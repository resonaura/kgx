/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { colorToken, corners, insets, pct, px, SolidMaterial } from '@kgx/ir';
import { AlertDialog, Box, Button, Input, Pressable, Row, SecureField, Stack, Text } from '@kgx/ui';
import { AppleAccountCard, AppleProblemText } from '../../../system/apple-account.js';
import type { NotesSession } from '../session.js';
import { useTranslation, useLocalize } from '../../../locale/i18n.js';

type SyncTab = 'icloud' | 'obsidian' | 'resomd';

export function NotesSyncDialog({
  session,
  close,
}: {
  readonly session: NotesSession;
  readonly close: () => void;
}): React.ReactElement {
  const localize = useLocalize();
  const t = useTranslation();
  const syncState = React.useSyncExternalStore(
    session.sync.state.subscribe,
    session.sync.state.state,
    session.sync.state.state,
  );
  const [tab, setTab] = React.useState<SyncTab>('icloud');

  const [vaultPath, setVaultPath] = React.useState(
    syncState.obsidian.vaultPath || session.folderSync?.root || '/home/yuzu/Documents',
  );
  const [resoUrl, setResoUrl] = React.useState(
    syncState.resomd.serverUrl || 'https://api.resomd.com',
  );
  const [resoToken, setResoToken] = React.useState('');

  const connectObsidian = (): void => {
    if (!vaultPath.trim()) return;
    void session.sync.connectObsidian(vaultPath.trim());
  };

  const connectResoMd = (): void => {
    if (!resoUrl.trim()) return;
    void session.sync.connectResoMd({
      serverUrl: resoUrl.trim(),
      ...(resoToken.trim() ? { token: resoToken.trim() } : {}),
    });
    setResoToken('');
  };

  return (
    <AlertDialog
      open
      dismissible
      onOpenChange={(open) => {
        if (!open) close();
      }}
      title={t('Notes Sync & External Sources')}
      actions={
        <Row justify="end">
          <Button variant="primary" onClick={close}>
            {t('Done')}
          </Button>
        </Row>
      }
      style={{ layout: { width: px(470) } }}
    >
      <Stack gapPx={12}>
        {session.folderSync && (
          <Box
            style={{
              layout: {
                display: 'flex',
                direction: 'row',
                alignItems: 'center',
                justifyContent: 'between',
                padding: insets(8, 10),
                width: pct(100),
              },
              corners: corners(8, 'superellipse', 1.4),
              material: new SolidMaterial(colorToken('surfaceSecondary', 0.6)),
            }}
          >
            <Stack gapPx={2}>
              <Text size={12} weight={600} tone="primary">
                {t('Shared Disk Folder: {path}', { path: session.folderSync.root })}
              </Text>
              <Text size={11} tone="secondary">
                {t('All unlocked notes are mirrored as `.md` files editable in Editor & Files.')}
              </Text>
            </Stack>
            <Button
              size="sm"
              onClick={() =>
                void session.folderSync?.syncFromDisk().then(() => session.folderSync?.syncToDisk())
              }
            >
              {t('Sync Folder')}
            </Button>
          </Box>
        )}

        <Box
          style={{
            layout: {
              display: 'flex',
              direction: 'row',
              gap: px(4),
              padding: insets(3),
              width: pct(100),
            },
            corners: corners(8, 'superellipse', 1.4),
            material: new SolidMaterial(colorToken('textPrimary', 0.06)),
          }}
        >
          {(
            [
              ['icloud', 'iCloud Notes', syncState.icloud.connected],
              ['obsidian', 'Obsidian Vault', syncState.obsidian.connected],
              ['resomd', 'ResoMD', syncState.resomd.connected],
            ] as const
          ).map(([id, label, connected]) => {
            const active = tab === id;
            return (
              <Pressable
                key={id}
                ariaLabel={t('Tab {name}', { name: localize(label) })}
                onActivate={() => setTab(id)}
                style={{
                  layout: {
                    display: 'flex',
                    direction: 'row',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: px(5),
                    flexGrow: 1,
                    height: px(28),
                  },
                  corners: corners(6, 'superellipse', 1.4),
                  material: new SolidMaterial(
                    active ? colorToken('surface') : colorToken('surface', 0),
                  ),
                }}
              >
                <Box
                  style={{
                    layout: { width: px(6), height: px(6) },
                    corners: corners(3, 'round'),
                    material: new SolidMaterial(
                      connected ? colorToken('hueGreen') : colorToken('textMuted', 0.35),
                    ),
                  }}
                />
                <Text
                  size={11.5}
                  weight={active ? 600 : 500}
                  tone={active ? 'primary' : 'secondary'}
                >
                  {localize(label)}
                </Text>
              </Pressable>
            );
          })}
        </Box>

        {tab === 'icloud' && (
          <Stack gapPx={9}>
            {session.sync.apple ? (
              <AppleAccountCard account={session.sync.apple} />
            ) : (
              <Text size={12} tone="secondary">
                {t('Apple cannot be reached from here.')}
              </Text>
            )}
            {syncState.icloud.connected && (
              <Row justify="between" align="center" gapPx={8}>
                <Text size={12} tone="secondary">
                  {t('Notes: {count}', { count: syncState.icloud.count })}
                </Text>
                <Button
                  size="sm"
                  disabled={syncState.syncing}
                  onClick={() => void session.sync.syncICloud()}
                >
                  {t('Sync')}
                </Button>
              </Row>
            )}
            <AppleProblemText problem={syncState.icloud.problem} />
          </Stack>
        )}

        {tab === 'obsidian' && (
          <Stack gapPx={9}>
            <Text size={12} tone="secondary">
              {t(
                'Point to any Obsidian Vault folder on disk. Reads `.md` files recursively (skipping `.obsidian` & `.trash`), YAML frontmatter, `#tags`, and `[[wikilinks]]`.',
              )}
            </Text>
            <Input
              fullWidth
              aria-label={t('Obsidian Vault Path')}
              placeholder="/home/yuzu/Documents/MyVault"
              value={vaultPath}
              onChange={setVaultPath}
              onSubmit={connectObsidian}
            />
            <Row justify="between" align="center">
              <Text size={11.5} tone="secondary">
                {syncState.obsidian.connected
                  ? t('Notes synced from {name}: {count}', {
                      count: syncState.obsidian.count,
                      name: syncState.obsidian.label,
                    })
                  : t('Not connected')}
              </Text>
              <Row gapPx={6}>
                {syncState.obsidian.connected && (
                  <Button size="sm" onClick={() => session.sync.disconnectObsidian()}>
                    {t('Disconnect')}
                  </Button>
                )}
                <Button
                  variant="primary"
                  disabled={syncState.syncing || !vaultPath.trim()}
                  onClick={connectObsidian}
                >
                  {syncState.obsidian.connected ? t('Resync Vault') : t('Connect Vault')}
                </Button>
              </Row>
            </Row>
            {syncState.obsidian.error && (
              <Text size={11.5} tone="critical">
                {localize(syncState.obsidian.error)}
              </Text>
            )}
          </Stack>
        )}

        {tab === 'resomd' && (
          <Stack gapPx={9}>
            <Text size={12} tone="secondary">
              {t(
                'Connect a ResoMD server (`/v1/files/tree` & `/v1/files/document/:id`) using a Bearer token or an active browser `rsnra_session` cookie.',
              )}
            </Text>
            <Input
              fullWidth
              aria-label={t('ResoMD Server URL')}
              placeholder="https://api.resomd.com"
              value={resoUrl}
              onChange={setResoUrl}
            />
            <SecureField
              aria-label={t('ResoMD Bearer Token')}
              placeholder={t('Optional Bearer JWT (leave blank for session cookie)')}
              value={resoToken}
              onChange={setResoToken}
              onSubmit={connectResoMd}
            />
            <Row justify="between" align="center">
              <Text size={11.5} tone="secondary">
                {syncState.resomd.connected
                  ? t('Documents synced: {count}', { count: syncState.resomd.count })
                  : t('Not connected')}
              </Text>
              <Row gapPx={6}>
                {syncState.resomd.connected && (
                  <Button size="sm" onClick={() => session.sync.disconnectResoMd()}>
                    {t('Disconnect')}
                  </Button>
                )}
                <Button
                  variant="primary"
                  disabled={syncState.syncing || !resoUrl.trim()}
                  onClick={connectResoMd}
                >
                  {syncState.resomd.connected ? t('Sync ResoMD') : t('Connect ResoMD')}
                </Button>
              </Row>
            </Row>
            {syncState.resomd.error && (
              <Text size={11.5} tone="critical">
                {localize(syncState.resomd.error)}
              </Text>
            )}
          </Stack>
        )}
      </Stack>
    </AlertDialog>
  );
}
