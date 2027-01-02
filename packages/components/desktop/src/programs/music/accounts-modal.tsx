/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { colorToken, corners, insets, pct, px, rgba, SolidMaterial } from '@kgx/ir';
import {
  Box,
  Button,
  Glass,
  Input,
  Pressable,
  Row,
  ScrollView,
  SecureField,
  Stack,
  Text,
} from '@kgx/ui';
import { useTranslation } from '../../locale/i18n.js';
import { LocalAndServersSection, ModeTabs, QrCard } from './accounts/servers.js';
import { RSNRA_AUTH_BASE, RSNRA_CALLBACK_URI, RSNRA_OAUTH_CLIENT_ID } from './rsnra-types.js';
import { SourcePill } from './shared.js';
import type { MusicSession } from './session.js';
import type { MusicState } from './types.js';

/**
 * User-friendly Accounts & Music Sources dialog:
 * - `rsnra.link`: pre-connected by default, optional Email + Password or QR Code sign-in.
 * - Spotify: 1-click "Sign in with Spotify" (email/password/Apple/Google in browser, auto-linked)
 *   or Phone / QR Code (no technical jargon).
 * - Local Music folder picker & collapsible Home Servers (Navidrome / Jellyfin).
 */
export function MusicAccountsModal({
  session,
  state,
}: {
  readonly session: MusicSession;
  readonly state: MusicState;
}): React.ReactElement | null {
  const t = useTranslation();
  const [rsnraMode, setRsnraMode] = React.useState<'email' | 'qr'>('email');
  const [rsnraEmail, setRsnraEmail] = React.useState('');
  const [rsnraPass, setRsnraPass] = React.useState('');
  const [rsnraBusy, setRsnraBusy] = React.useState(false);

  const [spMode, setSpMode] = React.useState<'browser' | 'qr'>('browser');
  const [spBusy, setSpBusy] = React.useState(false);
  const [spQrUrl, setSpQrUrl] = React.useState('https://open.spotify.com/');
  const [statusMsg, setStatusMsg] = React.useState('');
  const [isError, setIsError] = React.useState(false);

  const rsnraQrUrl = React.useMemo(() => {
    const qs = new URLSearchParams({
      client_id: RSNRA_OAUTH_CLIENT_ID,
      redirect_uri: RSNRA_CALLBACK_URI,
      response_type: 'code',
    });
    return `${RSNRA_AUTH_BASE}/oauth/authorize?${qs.toString()}`;
  }, []);

  // Automatically make "YuzuOS Music" discoverable to the Spotify phone app when viewing Phone/QR.
  React.useEffect(() => {
    if (!state.accountsOpen || spMode !== 'qr' || state.spotify.connected) return;
    if (!state.spotify.zeroconfActive) {
      void session.backend.startSpotifyZeroConf?.().catch(() => undefined);
    }
  }, [state.accountsOpen, spMode, state.spotify.connected, state.spotify.zeroconfActive, session]);

  if (!state.accountsOpen) return null;

  const notify = (msg: string, error = false): void => {
    setStatusMsg(msg);
    setIsError(error);
  };

  const signInRsnra = async (): Promise<void> => {
    if (!rsnraEmail.trim() || !rsnraPass) {
      notify('Enter your rsnra.link email and password.', true);
      return;
    }
    setRsnraBusy(true);
    try {
      const done = await session.backend.loginRsnraPassword?.(rsnraEmail.trim(), rsnraPass);
      setRsnraPass('');
      notify(`Signed in to rsnra.link as ${done?.label ?? rsnraEmail.trim()}.`);
      await session.refresh();
    } catch (err) {
      notify(err instanceof Error ? err.message : String(err), true);
    } finally {
      setRsnraBusy(false);
    }
  };

  const signInSpotify = async (): Promise<void> => {
    setSpBusy(true);
    try {
      const res = await session.backend.startSpotifyLogin?.();
      if (res?.authorizeUrl) {
        setSpQrUrl(res.authorizeUrl);
        session.openExternal(res.authorizeUrl);
        notify('Complete sign-in in your browser — Music will connect automatically.');
      }
    } catch (err) {
      notify(err instanceof Error ? err.message : String(err), true);
    } finally {
      setSpBusy(false);
    }
  };

  return (
    <Box
      role="dialog"
      ariaLabel={t('musicAccounts')}
      style={{
        layout: {
          position: 'absolute',
          inset: insets(0),
          zIndex: 75,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          padding: insets(24),
        },
        material: new SolidMaterial(rgba(0, 0, 0, 0.45)),
      }}
    >
      <Glass
        paddingPx={20}
        radiusPx={18}
        style={{ layout: { width: px(600), maxWidth: pct(100), maxHeight: pct(90) } }}
      >
        <Stack gapPx={14} style={{ layout: { maxHeight: pct(100) } }}>
          <Row align="center" justify="between">
            <Text size={16} weight={700}>
              {t('musicAccounts')}
            </Text>
            <Button variant="secondary" size="sm" onPress={() => session.setAccountsOpen(false)}>
              Done
            </Button>
          </Row>

          {statusMsg && (
            <Box
              style={{
                layout: { padding: insets(8, 12) },
                corners: corners(10, 'round'),
                material: new SolidMaterial(
                  isError ? rgba(255, 69, 58, 0.18) : rgba(48, 209, 88, 0.16),
                ),
              }}
            >
              <Text size={12}>{statusMsg}</Text>
            </Box>
          )}

          <ScrollView style={{ layout: { maxHeight: px(520) } }}>
            <Stack gapPx={14} style={{ layout: { padding: insets(0, 4, 8, 0) } }}>
              {/* 1. rsnra.link */}
              <Box
                style={{
                  layout: { padding: insets(16) },
                  corners: corners(14, 'superellipse', 1.3),
                  material: new SolidMaterial(colorToken('textPrimary', 0.045)),
                }}
              >
                <Stack gapPx={10}>
                  <Row align="center" justify="between">
                    <Row align="center" gapPx={8}>
                      <SourcePill source="rsnra" />
                      <Text size={14} weight={700}>
                        rsnra.link
                      </Text>
                    </Row>
                    <Text size={11.5} tone="secondary">
                      {state.rsnraSignedIn
                        ? `Signed in · ${state.rsnraUserLabel ?? 'Account'}`
                        : state.rsnraLive
                          ? 'Connected · Free streaming active'
                          : 'Default source'}
                    </Text>
                  </Row>
                  <Text size={12} tone="secondary">
                    Browse and stream all releases for free without signing in. Sign in to sync your
                    liked songs and playlists.
                  </Text>
                  {state.rsnraSignedIn ? (
                    <Row gapPx={8}>
                      <Button
                        variant="secondary"
                        size="sm"
                        onPress={() =>
                          void session.backend.signOutRsnra?.().then(() => session.refresh())
                        }
                      >
                        Sign Out
                      </Button>
                    </Row>
                  ) : (
                    <Stack gapPx={10}>
                      <ModeTabs
                        value={rsnraMode}
                        onChange={setRsnraMode}
                        options={[
                          { id: 'email', label: 'Email & Password' },
                          { id: 'qr', label: 'QR Code' },
                        ]}
                      />
                      {rsnraMode === 'email' ? (
                        <Stack gapPx={8}>
                          <Input
                            size="sm"
                            value={rsnraEmail}
                            onChange={setRsnraEmail}
                            placeholder="Email address"
                          />
                          <SecureField
                            value={rsnraPass}
                            onChange={setRsnraPass}
                            placeholder="Password"
                          />
                          <Row align="center" justify="between">
                            <Button
                              variant="primary"
                              size="sm"
                              onPress={() => void signInRsnra()}
                              disabled={rsnraBusy}
                            >
                              {rsnraBusy ? 'Signing in…' : 'Sign In'}
                            </Button>
                            <Pressable
                              ariaLabel="Create rsnra.link account"
                              onActivate={() => session.openExternal(`${RSNRA_AUTH_BASE}/register`)}
                              style={{ cursor: 'pointer' }}
                            >
                              <Text size={11.5} tone="secondary">
                                Create account →
                              </Text>
                            </Pressable>
                          </Row>
                        </Stack>
                      ) : (
                        <QrCard
                          url={rsnraQrUrl}
                          caption="Scan this QR code with your phone camera to open auth.rsnra.com, or sign in directly in your browser."
                          actionLabel="Open in Browser"
                          onAction={() => session.openExternal(rsnraQrUrl)}
                        />
                      )}
                    </Stack>
                  )}
                </Stack>
              </Box>

              {/* 2. Spotify */}
              <Box
                style={{
                  layout: { padding: insets(16) },
                  corners: corners(14, 'superellipse', 1.3),
                  material: new SolidMaterial(colorToken('textPrimary', 0.045)),
                }}
              >
                <Stack gapPx={10}>
                  <Row align="center" justify="between">
                    <Row align="center" gapPx={8}>
                      <SourcePill source="spotify" />
                      <Text size={14} weight={700}>
                        Spotify
                      </Text>
                    </Row>
                    <Text size={11.5} tone="secondary">
                      {state.spotify.connected
                        ? `Connected · ${state.spotify.username ?? 'Premium'}`
                        : 'Not signed in'}
                    </Text>
                  </Row>

                  {state.spotify.connected ? (
                    <Row align="center" justify="between">
                      <Text size={12} tone="secondary">
                        {state.spotify.detail}
                      </Text>
                      <Button
                        variant="secondary"
                        size="sm"
                        onPress={() =>
                          void session.backend.disconnectSpotify?.().then(() => session.refresh())
                        }
                      >
                        Sign Out
                      </Button>
                    </Row>
                  ) : (
                    <Stack gapPx={10}>
                      <ModeTabs
                        value={spMode}
                        onChange={setSpMode}
                        options={[
                          { id: 'browser', label: 'Sign In' },
                          { id: 'qr', label: 'Phone / QR' },
                        ]}
                      />
                      {spMode === 'browser' ? (
                        <Stack gapPx={8}>
                          <Text size={12} tone="secondary">
                            Sign in with your Spotify email, password, Apple, or Google account.
                            Music connects automatically once you finish.
                          </Text>
                          <Row>
                            <Button
                              variant="primary"
                              size="sm"
                              onPress={() => void signInSpotify()}
                              disabled={spBusy}
                            >
                              {spBusy ? 'Opening Spotify…' : 'Sign in with Spotify'}
                            </Button>
                          </Row>
                        </Stack>
                      ) : (
                        <QrCard
                          url={spQrUrl}
                          caption={`Open Spotify on your phone (or scan the QR code), tap the speaker/devices icon, and select “${state.spotify.deviceName}”.`}
                        />
                      )}
                    </Stack>
                  )}
                </Stack>
              </Box>

              {/* 3. Local Music & Home Servers */}
              <LocalAndServersSection session={session} onNotify={notify} />
            </Stack>
          </ScrollView>
        </Stack>
      </Glass>
    </Box>
  );
}
