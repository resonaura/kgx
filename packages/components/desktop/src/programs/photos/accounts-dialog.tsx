/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { colorToken, corners, insets, pct, px, SolidMaterial } from '@kgx/ir';
import { AlertDialog, Box, Button, Input, Pressable, Row, SecureField, Stack, Text } from '@kgx/ui';
import { AppleAccountCard, AppleProblemText } from '../../system/apple-account.js';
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

  const connectImmich = (): void => {
    if (!immichUrl.trim() || !immichKey.trim()) return;
    void session.connectImmich({ serverUrl: immichUrl.trim(), apiKey: immichKey.trim() });
    setImmichKey('');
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
            {session.apple ? (
              <AppleAccountCard account={session.apple} />
            ) : (
              <Text size={12} tone="secondary">
                {t('Apple cannot be reached from here.')}
              </Text>
            )}
            {state.icloud.connected && (
              <Row justify="between" align="center" gapPx={8}>
                <Text size={12} tone="secondary">
                  {t('Photos: {count}', { count: state.icloud.assetCount })}
                </Text>
                <Button
                  size="sm"
                  disabled={state.syncing}
                  onClick={() => void session.syncICloud()}
                >
                  {t('Sync')}
                </Button>
              </Row>
            )}
            <AppleProblemText problem={state.icloud.problem} />
          </Stack>
        )}
      </Stack>
    </AlertDialog>
  );
}
