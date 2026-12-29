/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { colorToken, corners, insets, pct, px, SolidMaterial } from '@kgx/ir';
import {
  AlertDialog,
  Box,
  Button,
  Input,
  KgxIcon,
  Pressable,
  Row,
  SecureField,
  Stack,
  Text,
} from '@kgx/ui';
import { getDefaultSyncProxy } from '../../sync/index.js';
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

  const defaultProxy = getDefaultSyncProxy() ?? '';
  const [appleId, setAppleId] = React.useState(syncState.icloud.label);
  const [applePassword, setApplePassword] = React.useState('');
  const [proxyUrl, setProxyUrl] = React.useState(defaultProxy);
  const [twoFaCode, setTwoFaCode] = React.useState('');
  const [manualCkUrl, setManualCkUrl] = React.useState('');
  const [manualCookie, setManualCookie] = React.useState('');
  const [manualMode, setManualMode] = React.useState(false);

  const [vaultPath, setVaultPath] = React.useState(
    syncState.obsidian.vaultPath || session.folderSync?.root || '/home/yuzu/Documents',
  );
  const [resoUrl, setResoUrl] = React.useState(
    syncState.resomd.serverUrl || 'https://api.resomd.com',
  );
  const [resoToken, setResoToken] = React.useState('');

  const signInICloud = (): void => {
    if (!appleId.trim() || !applePassword) return;
    const pwd = applePassword;
    setApplePassword('');
    void session.sync.beginICloudSignIn(appleId.trim(), pwd, proxyUrl.trim());
  };

  const verify2FA = (): void => {
    if (twoFaCode.trim().length < 6) return;
    void session.sync.completeICloud2FA(twoFaCode.trim());
    setTwoFaCode('');
  };

  const connectManualICloud = (): void => {
    if (!manualCkUrl.trim()) return;
    void session.sync.connectICloudSession({
      accountName: appleId.trim() || 'iCloud Notes',
      dsid: '',
      ckDatabaseWsUrl: manualCkUrl.trim().replace(/\/+$/, ''),
      sessionToken: '',
      ...(manualCookie.trim() ? { cookies: manualCookie.trim() } : {}),
      ...(proxyUrl.trim() ? { proxyUrl: proxyUrl.trim() } : {}),
    });
    setManualCookie('');
  };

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
            {syncState.icloud.connected ? (
              <Box
                style={{
                  layout: {
                    display: 'flex',
                    direction: 'row',
                    alignItems: 'center',
                    justifyContent: 'between',
                    padding: insets(10, 12),
                  },
                  corners: corners(8, 'superellipse', 1.4),
                  material: new SolidMaterial(colorToken('hueGreen', 0.12)),
                }}
              >
                <Stack gapPx={2}>
                  <Text size={12.5} weight={600} tone="primary">
                    {t('iCloud · {name}', { name: syncState.icloud.label })}
                  </Text>
                  <Text size={11} tone="secondary">
                    {t('CloudKit notes decoded via protobuf: {count}', {
                      count: syncState.icloud.count,
                    })}
                  </Text>
                </Stack>
                <Row gapPx={6}>
                  <Button size="sm" onClick={() => void session.sync.syncICloud()}>
                    {t('Sync')}
                  </Button>
                  <Button size="sm" onClick={() => session.sync.disconnectICloud()}>
                    {t('Disconnect')}
                  </Button>
                </Row>
              </Box>
            ) : syncState.icloud.pending2FA ? (
              <Stack gapPx={8}>
                <Row gapPx={8} align="center">
                  <KgxIcon name="lock" size={14} color={colorToken('accent')} />
                  <Text size={12} tone="primary">
                    {t('Enter the 6-digit Apple verification code:')}
                  </Text>
                </Row>
                <Input
                  autoFocus
                  fullWidth
                  aria-label={t('Apple 2FA Code')}
                  placeholder="123456"
                  value={twoFaCode}
                  onChange={setTwoFaCode}
                  onSubmit={verify2FA}
                />
                <Row justify="end" gapPx={8}>
                  <Button onClick={() => session.sync.disconnectICloud()}>{t('Cancel')}</Button>
                  <Button
                    variant="primary"
                    disabled={twoFaCode.trim().length < 6}
                    onClick={verify2FA}
                  >
                    {t('Verify Code')}
                  </Button>
                </Row>
              </Stack>
            ) : (
              <>
                <Input
                  fullWidth
                  aria-label={t('Apple ID')}
                  placeholder="name@icloud.com"
                  value={appleId}
                  onChange={setAppleId}
                />
                {!manualMode ? (
                  <>
                    <SecureField
                      aria-label={t('Apple ID Password')}
                      placeholder={t('Apple ID Password (GSA-SRP6a, never stored)')}
                      value={applePassword}
                      onChange={setApplePassword}
                      onSubmit={signInICloud}
                    />
                    <Input
                      fullWidth
                      aria-label={t('Sync Proxy URL')}
                      placeholder={
                        defaultProxy
                          ? t('Dev Server Proxy ({url})', { url: defaultProxy })
                          : t('Optional Proxy URL (blank = direct)')
                      }
                      value={proxyUrl}
                      onChange={setProxyUrl}
                    />
                    {proxyUrl.trim() !== '' && (
                      <Text size={11} tone="muted">
                        {t('Proxying CORS & Apple cookies via {url}', {
                          url: proxyUrl.trim(),
                        })}
                      </Text>
                    )}
                    <Row justify="between" align="center">
                      <Pressable onActivate={() => setManualMode(true)}>
                        <Text size={11.5} tone="accent">
                          {t('Use CloudKit session cookie')}
                        </Text>
                      </Pressable>
                      <Button
                        variant="primary"
                        disabled={syncState.syncing || !appleId.trim() || !applePassword}
                        onClick={signInICloud}
                      >
                        {syncState.syncing ? t('Signing In…') : t('Connect iCloud')}
                      </Button>
                    </Row>
                  </>
                ) : (
                  <>
                    <Input
                      fullWidth
                      aria-label={t('CloudKit Database URL')}
                      placeholder="https://p123-ckdatabasews.icloud.com"
                      value={manualCkUrl}
                      onChange={setManualCkUrl}
                    />
                    <SecureField
                      aria-label={t('iCloud Session Cookie')}
                      placeholder="X-APPLE-WEBAUTH-TOKEN=..."
                      value={manualCookie}
                      onChange={setManualCookie}
                      onSubmit={connectManualICloud}
                    />
                    <Row justify="between" align="center">
                      <Pressable onActivate={() => setManualMode(false)}>
                        <Text size={11.5} tone="accent">
                          {t('Back to SRP sign-in')}
                        </Text>
                      </Pressable>
                      <Button
                        variant="primary"
                        disabled={syncState.syncing || !manualCkUrl.trim()}
                        onClick={connectManualICloud}
                      >
                        {t('Connect Session')}
                      </Button>
                    </Row>
                  </>
                )}
              </>
            )}
            {syncState.icloud.error && (
              <Text size={11.5} tone="critical">
                {localize(syncState.icloud.error)}
              </Text>
            )}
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
