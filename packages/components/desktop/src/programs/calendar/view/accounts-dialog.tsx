/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { colorToken, corners, insets, pct, px, SolidMaterial, transparentColor } from '@kgx/ir';
import {
  AlertDialog,
  Box,
  Button,
  Input,
  Picker,
  Pressable,
  Row,
  SegmentedControl,
  Stack,
  Text,
} from '@kgx/ui';
import { useLocalize, useTranslation } from '../../../locale/i18n.js';
import { COLORS, type Color } from '../library/types.js';
import type { CalendarSession } from '../session.js';
import {
  CALDAV_PRESETS,
  REFRESH_INTERVALS,
  type CalDavPresetId,
  type CalendarProviderKind,
  type CalendarSyncMode,
} from '../sync/index.js';
import { AccountListRow, ProviderChip } from './accounts-parts.js';
import { Swatch } from './parts.js';

const COLOR_NAMES = COLORS.map((color) => [color, color.replace('hue', '')] as const);

export function CalendarAccountsDialog({
  session,
  initialProvider = 'google',
  initialTab = 'add',
  within,
  onClose,
}: {
  readonly session: CalendarSession;
  readonly initialProvider?: CalendarProviderKind;
  readonly initialTab?: 'add' | 'manage';
  readonly within: number;
  readonly onClose: () => void;
}): React.ReactElement {
  const t = useTranslation();
  const localize = useLocalize();
  const syncState = React.useSyncExternalStore(
    session.sync.state.subscribe,
    session.sync.state.state,
    session.sync.state.state,
  );
  const canLocalFolder = Boolean(session.sync.host.readLocalFolder);

  const [tab, setTab] = React.useState<'add' | 'manage'>(initialTab);
  const [provider, setProvider] = React.useState<CalendarProviderKind>(initialProvider);
  const [googleMode, setGoogleMode] = React.useState<'ics' | 'caldav'>('ics');
  const [icloudMode, setIcloudMode] = React.useState<'caldav' | 'ics'>('caldav');
  const [preset, setPreset] = React.useState<CalDavPresetId>('nextcloud');
  const [url, setUrl] = React.useState(
    initialProvider === 'icloud' ? 'https://caldav.icloud.com/' : '',
  );
  const [label, setLabel] = React.useState('');
  const [username, setUsername] = React.useState('');
  const [password, setPassword] = React.useState('');
  const [color, setColor] = React.useState<Color>('hueBlue');
  const [refresh, setRefresh] = React.useState('15');
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  const selectProvider = (next: CalendarProviderKind): void => {
    setProvider(next);
    setError(null);
    if (next === 'icloud') {
      setIcloudMode('caldav');
      setUrl('https://caldav.icloud.com/');
      setColor('hueOrange');
    } else if (next === 'google') {
      setGoogleMode('ics');
      setUrl('');
      setColor('hueBlue');
    } else if (next === 'caldav') {
      const picked = CALDAV_PRESETS.find((p) => p.id === preset);
      setUrl(picked?.url ?? '');
      setColor('hueGreen');
    } else if (next === 'webcal') {
      setUrl('');
      setColor('hueViolet');
    } else {
      setUrl('');
      setColor('hueTeal');
    }
  };

  const selectPreset = (id: CalDavPresetId): void => {
    setPreset(id);
    const found = CALDAV_PRESETS.find((p) => p.id === id);
    if (found) setUrl(found.url);
    setError(null);
  };

  const activeMode: CalendarSyncMode =
    provider === 'local-folder'
      ? 'local-folder'
      : provider === 'webcal'
        ? 'ics'
        : provider === 'google'
          ? googleMode
          : provider === 'icloud'
            ? icloudMode
            : 'caldav';

  const isCalDav = activeMode === 'caldav';
  const canConnect =
    !busy && url.trim() !== '' && (!isCalDav || (username.trim() !== '' && password.trim() !== ''));

  const submit = async (): Promise<void> => {
    if (!canConnect) return;
    setBusy(true);
    setError(null);
    try {
      await session.sync.connectAccount({
        provider,
        mode: activeMode,
        url: url.trim(),
        label: label.trim() || undefined,
        username: username.trim() || undefined,
        password: password || undefined,
        authMode: isCalDav ? 'basic' : 'none',
        color,
        refreshMinutes: Number(refresh) || 0,
      });
      setUrl('');
      setLabel('');
      setPassword('');
      setTab('manage');
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  const activePreset = CALDAV_PRESETS.find((p) => p.id === preset);
  const hint =
    provider === 'google' && googleMode === 'ics'
      ? t('Google Calendar (No API Key) Hint')
      : provider === 'icloud' && icloudMode === 'caldav'
        ? t('Apple iCloud Hint')
        : provider === 'icloud' && icloudMode === 'ics'
          ? t('Apple webcal Hint')
          : provider === 'webcal'
            ? t('Webcal Subscription Hint')
            : provider === 'local-folder'
              ? t('Local Folder Hint')
              : (activePreset?.authHint ?? '');

  return (
    <AlertDialog
      open
      dismissible={!busy}
      onOpenChange={(open) => {
        if (!open && !busy) onClose();
      }}
      title={t('Calendar Accounts')}
      style={{ layout: { maxWidth: px(500) } }}
      actions={
        <Row justify="between" align="center" style={{ layout: { width: pct(100) } }}>
          <Button onClick={onClose} disabled={busy}>
            {t('Close')}
          </Button>
          {tab === 'add' && (
            <Button variant="primary" disabled={!canConnect} onClick={() => void submit()}>
              {busy ? t('Connecting…') : t('Connect')}
            </Button>
          )}
        </Row>
      }
    >
      <Box
        style={{
          layout: {
            maxHeight: px(Math.max(220, within - 180)),
            margin: insets(0, -16),
            padding: insets(0, 16),
            overflowY: 'auto',
          },
        }}
      >
        <Stack gapPx={12}>
          <SegmentedControl
            aria-label={t('Calendar Accounts')}
            value={tab}
            onValueChange={(v) => setTab(v === 'manage' ? 'manage' : 'add')}
            options={[
              { value: 'add', label: t('Add Calendar') },
              {
                value: 'manage',
                label: `${t('Connected Accounts')} (${syncState.accounts.length})`,
              },
            ]}
          />

          {tab === 'add' ? (
            <Stack gapPx={10}>
              <Row gapPx={6} wrap role="radiogroup" ariaLabel={t('Add External Calendar')}>
                <ProviderChip
                  active={provider === 'google'}
                  label={t('Google Calendar')}
                  icon="calendar"
                  onPress={() => selectProvider('google')}
                />
                <ProviderChip
                  active={provider === 'icloud'}
                  label={t('Apple iCloud')}
                  icon="cloud"
                  onPress={() => selectProvider('icloud')}
                />
                <ProviderChip
                  active={provider === 'caldav'}
                  label={t('Third-Party CalDAV')}
                  icon="layers"
                  onPress={() => selectProvider('caldav')}
                />
                <ProviderChip
                  active={provider === 'webcal'}
                  label={t('URL / webcal')}
                  icon="link"
                  onPress={() => selectProvider('webcal')}
                />
                {canLocalFolder && (
                  <ProviderChip
                    active={provider === 'local-folder'}
                    label={t('Local Folder')}
                    icon="folder"
                    onPress={() => selectProvider('local-folder')}
                  />
                )}
              </Row>

              {provider === 'google' && (
                <SegmentedControl
                  aria-label={t('Google Calendar')}
                  value={googleMode}
                  onValueChange={(v) => {
                    setGoogleMode(v === 'caldav' ? 'caldav' : 'ics');
                    setError(null);
                  }}
                  options={[
                    { value: 'ics', label: t('iCal URL (No API Key)') },
                    { value: 'caldav', label: t('Two-way CalDAV Bridge') },
                  ]}
                />
              )}

              {provider === 'icloud' && (
                <SegmentedControl
                  aria-label={t('Apple iCloud')}
                  value={icloudMode}
                  onValueChange={(v) => {
                    const next = v === 'ics' ? 'ics' : 'caldav';
                    setIcloudMode(next);
                    setUrl(next === 'caldav' ? 'https://caldav.icloud.com/' : '');
                    setError(null);
                  }}
                  options={[
                    { value: 'caldav', label: t('iCloud Account (CalDAV)') },
                    { value: 'ics', label: t('Public webcal:// Link') },
                  ]}
                />
              )}

              {provider === 'caldav' && (
                <Picker
                  label={t('Server Preset')}
                  selection={preset}
                  options={CALDAV_PRESETS.filter((p) => p.id !== 'icloud').map((p) => ({
                    value: p.id,
                    label: p.label,
                  }))}
                  onSelectionChange={(v) => selectPreset(v as CalDavPresetId)}
                />
              )}

              {hint && (
                <Box
                  style={{
                    layout: { padding: insets(8, 10) },
                    corners: corners(10, 'superellipse', 1.4),
                    material: new SolidMaterial(colorToken('info', 0.1)),
                    border: { width: 1, style: 'solid', color: colorToken('info', 0.25) },
                  }}
                >
                  <Text size={11.5} tone="secondary">
                    {hint}
                  </Text>
                </Box>
              )}

              {provider === 'local-folder' ? (
                <Row gapPx={8} align="center">
                  <Box style={{ layout: { flexGrow: 1 } }}>
                    <Input
                      fullWidth
                      aria-label={t('Folder path')}
                      placeholder="/home/user/.calendars"
                      value={url}
                      onChange={setUrl}
                    />
                  </Box>
                  {session.sync.host.pickLocalFolder && (
                    <Button
                      onClick={() =>
                        void session.sync.host.pickLocalFolder?.().then((picked) => {
                          if (picked) setUrl(picked);
                        })
                      }
                    >
                      {t('Browse…')}
                    </Button>
                  )}
                </Row>
              ) : (
                <Input
                  fullWidth
                  aria-label={isCalDav ? t('Server URL') : t('Calendar URL')}
                  placeholder={
                    provider === 'google' && googleMode === 'ics'
                      ? 'https://calendar.google.com/calendar/ical/.../basic.ics'
                      : provider === 'icloud' && icloudMode === 'ics'
                        ? 'webcal://p01-caldav.icloud.com/published/2/...'
                        : provider === 'webcal'
                          ? 'webcal://example.com/calendar.ics'
                          : (activePreset?.placeholderUrl ?? 'https://caldav.example.com/')
                  }
                  value={url}
                  onChange={setUrl}
                />
              )}

              {isCalDav && (
                <Stack gapPx={8}>
                  <Input
                    fullWidth
                    aria-label={
                      provider === 'icloud' ? t('Apple ID / Email') : t('Username / Email')
                    }
                    placeholder={
                      provider === 'icloud' ? t('Apple ID / Email') : t('Username / Email')
                    }
                    value={username}
                    onChange={setUsername}
                  />
                  <Input
                    fullWidth
                    type="password"
                    autoComplete="off"
                    aria-label={
                      provider === 'icloud'
                        ? t('App-Specific Password')
                        : t('Password / App Password')
                    }
                    placeholder={
                      provider === 'icloud'
                        ? t('App-Specific Password')
                        : t('Password / App Password')
                    }
                    value={password}
                    onChange={setPassword}
                    onSubmit={() => void submit()}
                  />
                </Stack>
              )}

              <Input
                fullWidth
                aria-label={t('Optional name')}
                placeholder={t('Optional name')}
                value={label}
                onChange={setLabel}
              />

              {!isCalDav && (
                <Row gapPx={8} role="radiogroup" ariaLabel={t('Colour')}>
                  {COLOR_NAMES.map(([one, name]) => (
                    <Pressable
                      key={one}
                      role="radio"
                      ariaChecked={one === color}
                      ariaLabel={name}
                      onActivate={() => setColor(one)}
                      style={{
                        layout: { width: px(22), height: px(22) },
                        corners: corners(7),
                        material: new SolidMaterial(transparentColor),
                      }}
                    >
                      <Swatch color={one} on={one === color} size={22} />
                    </Pressable>
                  ))}
                </Row>
              )}

              <Picker
                label={t('Auto-Refresh')}
                selection={refresh}
                options={REFRESH_INTERVALS.map((o) => ({
                  value: o.value,
                  label: localize(o.label),
                }))}
                onSelectionChange={setRefresh}
              />

              {session.sync.host.isBrowserDemo && (
                <Text size={11} tone="muted">
                  {t('Browser CORS preview note')}
                </Text>
              )}

              {error && (
                <Box
                  role="alert"
                  style={{
                    layout: { padding: insets(8, 10) },
                    corners: corners(10, 'superellipse', 1.4),
                    material: new SolidMaterial(colorToken('critical', 0.12)),
                  }}
                >
                  <Text size={12} tone="critical">
                    {error}
                  </Text>
                </Box>
              )}
            </Stack>
          ) : (
            <Stack gapPx={8}>
              {syncState.accounts.length === 0 ? (
                <Box style={{ layout: { padding: insets(16, 10) } }}>
                  <Text size={12.5} tone="secondary" style={{ typography: { align: 'center' } }}>
                    {t('No external accounts connected yet.')}
                  </Text>
                </Box>
              ) : (
                syncState.accounts.map((acc) => (
                  <AccountListRow key={acc.id} account={acc} session={session} />
                ))
              )}
            </Stack>
          )}
        </Stack>
      </Box>
    </AlertDialog>
  );
}
