/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { colorToken, corners, insets, pct, px, SolidMaterial } from '@kgx/ir';
import { Box, Button, KgxIcon, Pressable, Row, Spinner, Stack, Text, Toggle } from '@kgx/ui';
import { useTranslation } from '../../../locale/i18n.js';
import type { CalendarSession } from '../session.js';
import type { CalendarAccount } from '../sync/index.js';

export function ProviderChip({
  active,
  label,
  icon,
  onPress,
}: {
  readonly active: boolean;
  readonly label: string;
  readonly icon: string;
  readonly onPress: () => void;
}): React.ReactElement {
  return (
    <Pressable
      role="radio"
      ariaChecked={active}
      ariaLabel={label}
      onActivate={onPress}
      style={{
        layout: {
          display: 'flex',
          direction: 'row',
          alignItems: 'center',
          gap: px(6),
          padding: insets(6, 10),
        },
        corners: corners(10, 'superellipse', 1.4),
        material: new SolidMaterial(
          active ? colorToken('accent') : colorToken('surfaceSecondary', 0.9),
        ),
        border: {
          width: 1,
          style: 'solid',
          color: active ? colorToken('accent') : colorToken('borderSubtle'),
        },
        cursor: 'pointer',
      }}
    >
      <KgxIcon
        name={icon}
        size={13}
        color={active ? colorToken('accentForeground') : colorToken('textSecondary')}
      />
      <Text
        size={12}
        weight={600}
        style={{
          typography: {
            color: active ? colorToken('accentForeground') : colorToken('textPrimary'),
          },
        }}
      >
        {label}
      </Text>
    </Pressable>
  );
}

export function AccountListRow({
  account,
  session,
}: {
  readonly account: CalendarAccount;
  readonly session: CalendarSession;
}): React.ReactElement {
  const t = useTranslation();
  const busy = account.syncState === 'syncing';
  const failed = account.syncState === 'error';
  return (
    <Box
      style={{
        layout: { padding: insets(10, 12), width: pct(100) },
        corners: corners(12, 'superellipse', 1.4),
        material: new SolidMaterial(colorToken('surfaceSecondary', 0.72)),
        border: {
          width: 1,
          style: 'solid',
          color: failed ? colorToken('critical', 0.45) : colorToken('borderSubtle'),
        },
      }}
    >
      <Stack gapPx={6}>
        <Row justify="between" align="center" gapPx={8}>
          <Stack gapPx={2} style={{ layout: { minWidth: px(0), flexGrow: 1 } }}>
            <Row gapPx={6} align="center">
              <Text size={13} weight={600} style={{ typography: { truncate: true } }}>
                {account.label}
              </Text>
              {busy && <Spinner size="sm" />}
            </Row>
            <Text size={11} tone="secondary" style={{ typography: { truncate: true } }}>
              {[
                account.mode === 'caldav'
                  ? 'CalDAV'
                  : account.mode === 'local-folder'
                    ? 'ICS Folder'
                    : 'iCal / webcal',
                t('Calendars count', { count: account.calendars.length }),
                account.lastSyncAt
                  ? `${t('Synced')} ${new Date(account.lastSyncAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`
                  : '',
              ]
                .filter(Boolean)
                .join(' · ')}
            </Text>
          </Stack>
          <Row gapPx={6} align="center">
            <Toggle
              aria-label={account.label}
              isOn={account.enabled}
              onIsOnChange={(enabled) => session.sync.updateAccount(account.id, { enabled })}
            />
            <Button
              size="sm"
              disabled={busy || !account.enabled}
              onClick={() => void session.sync.syncAccount(account.id)}
            >
              {t('Sync Now')}
            </Button>
            <Button
              size="sm"
              destructive
              onClick={() => void session.sync.removeAccount(account.id)}
            >
              {t('Delete')}
            </Button>
          </Row>
        </Row>
        {account.lastError && (
          <Text size={11} tone="critical">
            {account.lastError}
          </Text>
        )}
      </Stack>
    </Box>
  );
}
