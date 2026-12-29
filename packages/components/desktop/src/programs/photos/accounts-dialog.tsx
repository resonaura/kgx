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
import { getDefaultSyncProxy } from '../sync/index.js';
import type { PhotosSession, PhotosViewState } from './session.js';
import { useTranslation, useLocalize } from '../../locale/i18n.js';

type Tab = 'immich' | 'icloud';

export function PhotosAccountsDialog({
  session,
  state,
  onClose,
}: {
  readonly session: PhotosSession;
  readonly state: PhotosViewState;
  readonly onClose: () => void;
}): React.ReactElement {
  const localize = useLocalize();
  const t = useTranslation();
  const [tab, setTab] = React.useState<Tab>('immich');
  const [immichUrl, setImmichUrl] = React.useState(state.immich.serverUrl || 'https://');
  const [immichKey, setImmichKey] = React.useState('');

  const defaultProxy = getDefaultSyncProxy() ?? '';
  const [appleId, setAppleId] = React.useState(state.icloud.accountName);
  const [applePassword, setApplePassword] = React.useState('');
  const [proxyUrl, setProxyUrl] = React.useState(defaultProxy);
  const [twoFaCode, setTwoFaCode] = React.useState('');
  const [manualCkUrl, setManualCkUrl] = React.useState('');
  const [manualCookie, setManualCookie] = React.useState('');
  const [manualMode, setManualMode] = React.useState(false);

  const connectImmich = (): void => {
    if (!immichUrl.trim() || !immichKey.trim()) return;
    void session.connectImmich({ serverUrl: immichUrl.trim(), apiKey: immichKey.trim() });
    setImmichKey('');
  };

  const signInICloud = (): void => {
    if (!appleId.trim() || !applePassword) return;
    const pwd = applePassword;
    setApplePassword('');
    void session.beginICloudSignIn(appleId.trim(), pwd, proxyUrl.trim());
  };

  const submit2FA = (): void => {
    if (twoFaCode.trim().length < 6) return;
    void session.completeICloud2FA(twoFaCode.trim());
    setTwoFaCode('');
  };

  const connectManualICloud = (): void => {
    if (!manualCkUrl.trim()) return;
    void session.connectICloudSession({
      accountName: appleId.trim() || 'iCloud Session',
      dsid: '',
      ckDatabaseWsUrl: manualCkUrl.trim().replace(/\/+$/, ''),
      sessionToken: '',
      ...(manualCookie.trim() ? { cookies: manualCookie.trim() } : {}),
      ...(proxyUrl.trim() ? { proxyUrl: proxyUrl.trim() } : {}),
    });
    setManualCookie('');
  };

  return (
    <AlertDialog
      open
      dismissible
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      title={t('Photo Library Accounts')}
      actions={
        <Row justify="end" gapPx={8}>
          <Button variant="primary" onClick={onClose}>
            {t('Done')}
          </Button>
        </Row>
      }
      style={{ layout: { width: px(460) } }}
    >
      <Stack gapPx={14}>
        <Text size={12} tone="secondary">
          {t(
            'Connect Immich and iCloud Photos simultaneously. Identical shots across providers are automatically deduplicated by checksum, timestamp, filename, and EXIF metadata.',
          )}
        </Text>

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
              ['immich', 'Immich', state.immich.connected],
              ['icloud', 'iCloud Photos', state.icloud.connected],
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
                    gap: px(6),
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
                    layout: { width: px(7), height: px(7) },
                    corners: corners(4, 'round'),
                    material: new SolidMaterial(
                      connected ? colorToken('hueGreen') : colorToken('textMuted', 0.35),
                    ),
                  }}
                />
                <Text size={12} weight={active ? 600 : 500} tone={active ? 'primary' : 'secondary'}>
                  {localize(label)}
                </Text>
              </Pressable>
            );
          })}
        </Box>

        {tab === 'immich' ? (
          <Stack gapPx={10}>
            {state.immich.connected ? (
              <Box
                style={{
                  layout: {
                    display: 'flex',
                    direction: 'row',
                    alignItems: 'center',
                    justifyContent: 'between',
                    padding: insets(10, 12),
                    width: pct(100),
                  },
                  corners: corners(8, 'superellipse', 1.4),
                  material: new SolidMaterial(colorToken('hueGreen', 0.12)),
                }}
              >
                <Stack gapPx={2}>
                  <Text size={12.5} weight={600} tone="primary">
                    {t('Connected · {name}', { name: state.immich.serverUrl })}
                  </Text>
                  <Text size={11} tone="secondary">
                    {t('Photos: {count}{version}', {
                      count: state.immich.assetCount,
                      version: state.immich.version ? ` · v${state.immich.version}` : '',
                    })}
                  </Text>
                </Stack>
                <Row gapPx={6}>
                  <Button size="sm" onClick={() => void session.syncImmich()}>
                    {t('Sync')}
                  </Button>
                  <Button size="sm" onClick={() => session.disconnectImmich()}>
                    {t('Disconnect')}
                  </Button>
                </Row>
              </Box>
            ) : (
              <>
                <Input
                  fullWidth
                  aria-label={t('Immich Server URL')}
                  placeholder="https://photos.example.com"
                  value={immichUrl}
                  onChange={setImmichUrl}
                />
                <SecureField
                  aria-label={t('Immich API Key')}
                  placeholder={t('Immich API Key (x-api-key)')}
                  value={immichKey}
                  onChange={setImmichKey}
                  onSubmit={connectImmich}
                />
                <Row justify="end">
                  <Button
                    variant="primary"
                    disabled={state.syncing || !immichUrl.trim() || !immichKey.trim()}
                    onClick={connectImmich}
                  >
                    {state.syncing ? t('Connecting…') : t('Connect Immich')}
                  </Button>
                </Row>
              </>
            )}
            {state.immich.error && (
              <Text size={11.5} tone="critical">
                {state.immich.error}
              </Text>
            )}
          </Stack>
        ) : (
          <Stack gapPx={10}>
            {state.icloud.connected ? (
              <Box
                style={{
                  layout: {
                    display: 'flex',
                    direction: 'row',
                    alignItems: 'center',
                    justifyContent: 'between',
                    padding: insets(10, 12),
                    width: pct(100),
                  },
                  corners: corners(8, 'superellipse', 1.4),
                  material: new SolidMaterial(colorToken('hueGreen', 0.12)),
                }}
              >
                <Stack gapPx={2}>
                  <Text size={12.5} weight={600} tone="primary">
                    {t('Connected · {name}', {
                      name: state.icloud.fullName ?? state.icloud.accountName,
                    })}
                  </Text>
                  <Text size={11} tone="secondary">
                    {t('CloudKit photos synced: {count}', {
                      count: state.icloud.assetCount,
                    })}
                  </Text>
                </Stack>
                <Row gapPx={6}>
                  <Button size="sm" onClick={() => void session.syncICloud()}>
                    {t('Sync')}
                  </Button>
                  <Button size="sm" onClick={() => session.disconnectICloud()}>
                    {t('Disconnect')}
                  </Button>
                </Row>
              </Box>
            ) : state.icloud.pending2FA ? (
              <Stack gapPx={8}>
                <Box
                  style={{
                    layout: {
                      display: 'flex',
                      direction: 'row',
                      alignItems: 'center',
                      gap: px(8),
                      padding: insets(8, 10),
                    },
                    corners: corners(8, 'superellipse', 1.4),
                    material: new SolidMaterial(colorToken('accent', 0.12)),
                  }}
                >
                  <KgxIcon name="lock" size={14} color={colorToken('accent')} />
                  <Text size={12} tone="primary">
                    {t('Enter the 6-digit Apple verification code sent to your trusted devices.')}
                  </Text>
                </Box>
                <Input
                  autoFocus
                  fullWidth
                  aria-label={t('Apple 2FA Code')}
                  placeholder="123456"
                  value={twoFaCode}
                  onChange={setTwoFaCode}
                  onSubmit={submit2FA}
                />
                <Row justify="end" gapPx={8}>
                  <Button onClick={() => session.disconnectICloud()}>{t('Cancel')}</Button>
                  <Button
                    variant="primary"
                    disabled={state.syncing || twoFaCode.trim().length < 6}
                    onClick={submit2FA}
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
                      placeholder={t('Apple ID Password (SRP-6a, never stored)')}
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
                          {t('Use CloudKit session cookie instead')}
                        </Text>
                      </Pressable>
                      <Button
                        variant="primary"
                        disabled={state.syncing || !appleId.trim() || !applePassword}
                        onClick={signInICloud}
                      >
                        {state.syncing ? t('Signing In…') : t('Sign In with SRP')}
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
                        disabled={state.syncing || !manualCkUrl.trim()}
                        onClick={connectManualICloud}
                      >
                        {t('Connect Session')}
                      </Button>
                    </Row>
                  </>
                )}
              </>
            )}
            {state.icloud.error && (
              <Text size={11.5} tone="critical">
                {state.icloud.error}
              </Text>
            )}
          </Stack>
        )}
      </Stack>
    </AlertDialog>
  );
}
