/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { colorToken, corners, insets, px, rgba, SolidMaterial } from '@kgx/ir';
import { Box, Button, Image, Input, Pressable, Row, SecureField, Stack, Text } from '@kgx/ui';
import { qrSvgDataUri } from '../qr.js';
import type { MusicSession } from '../session.js';

export function ModeTabs<T extends string>({
  value,
  options,
  onChange,
}: {
  readonly value: T;
  readonly options: readonly { readonly id: T; readonly label: string }[];
  readonly onChange: (next: T) => void;
}): React.ReactElement {
  return (
    <Row
      gapPx={4}
      style={{
        layout: { padding: insets(3), alignSelf: 'start' },
        corners: corners(10, 'round'),
        material: new SolidMaterial(colorToken('textPrimary', 0.06)),
      }}
    >
      {options.map((opt) => {
        const active = value === opt.id;
        return (
          <Pressable
            key={opt.id}
            ariaLabel={opt.label}
            onActivate={() => onChange(opt.id)}
            style={{
              layout: { padding: insets(5, 11) },
              corners: corners(8, 'round'),
              material: new SolidMaterial(
                active ? colorToken('textPrimary', 0.14) : rgba(0, 0, 0, 0),
              ),
              cursor: 'pointer',
            }}
          >
            <Text size={11.5} weight={active ? 700 : 500}>
              {opt.label}
            </Text>
          </Pressable>
        );
      })}
    </Row>
  );
}

export function QrCard({
  url,
  caption,
  actionLabel,
  onAction,
}: {
  readonly url: string;
  readonly caption: string;
  readonly actionLabel?: string;
  readonly onAction?: () => void;
}): React.ReactElement {
  const src = React.useMemo(() => qrSvgDataUri(url), [url]);
  return (
    <Row align="center" gapPx={16}>
      <Box
        style={{
          layout: {
            width: px(124),
            height: px(124),
            flexShrink: 0,
            padding: insets(6),
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
          },
          corners: corners(14, 'superellipse', 1.4),
          material: new SolidMaterial(rgba(255, 255, 255, 0.98)),
        }}
      >
        <Image
          src={src}
          alt="Sign-in QR code"
          objectFit="contain"
          style={{ layout: { width: px(112), height: px(112) } }}
        />
      </Box>
      <Stack gapPx={8} style={{ layout: { flexGrow: 1, minWidth: px(0) } }}>
        <Text size={12} tone="secondary" style={{ typography: { lineHeight: 1.45 } }}>
          {caption}
        </Text>
        {actionLabel && onAction && (
          <Row>
            <Button variant="secondary" size="sm" onPress={onAction}>
              {actionLabel}
            </Button>
          </Row>
        )}
      </Stack>
    </Row>
  );
}

export function LocalAndServersSection({
  session,
  onNotify,
}: {
  readonly session: MusicSession;
  readonly onNotify: (msg: string, error?: boolean) => void;
}): React.ReactElement {
  const [showServers, setShowServers] = React.useState(false);
  const [showAdvanced, setShowAdvanced] = React.useState(false);
  const [spClientId, setSpClientId] = React.useState('');
  const [spAuthCode, setSpAuthCode] = React.useState('');
  const [spState, setSpState] = React.useState('');
  const [subUrl, setSubUrl] = React.useState('');
  const [subUser, setSubUser] = React.useState('');
  const [subPass, setSubPass] = React.useState('');
  const [jfUrl, setJfUrl] = React.useState('');
  const [jfUser, setJfUser] = React.useState('');
  const [jfKey, setJfKey] = React.useState('');

  const scanLocal = async (): Promise<void> => {
    try {
      const folder = await session.host.pickMusicFolder?.();
      const count = await session.backend.scanLocalFolders?.(folder ? [folder] : undefined);
      onNotify(`Added ${count ?? 0} local songs to your library.`);
      await session.refresh();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : String(err), true);
    }
  };

  const connectSubsonic = async (): Promise<void> => {
    try {
      await session.backend.configureSubsonic?.({
        url: subUrl.trim(),
        username: subUser.trim(),
        password: subPass,
      });
      setSubPass('');
      onNotify('Connected to Navidrome / Subsonic server.');
      await session.refresh();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : String(err), true);
    }
  };

  const connectJellyfin = async (): Promise<void> => {
    try {
      await session.backend.configureJellyfin?.({
        url: jfUrl.trim(),
        userId: jfUser.trim(),
        apiKey: jfKey,
      });
      setJfKey('');
      onNotify('Connected to Jellyfin Music.');
      await session.refresh();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : String(err), true);
    }
  };

  const beginDeveloperSpotify = async (): Promise<void> => {
    if (!spClientId.trim()) return;
    try {
      const res = await session.backend.beginSpotifyPkce?.(spClientId.trim());
      if (res) {
        setSpState(res.state);
        session.openExternal(res.authorizeUrl);
        onNotify('Opened custom Spotify authorization in browser.');
      }
    } catch (err) {
      onNotify(err instanceof Error ? err.message : String(err), true);
    }
  };

  const finishDeveloperSpotify = async (): Promise<void> => {
    if (!spAuthCode.trim() || !spState) return;
    try {
      await session.backend.completeSpotifyPkce?.(spAuthCode.trim(), spState);
      setSpAuthCode('');
      onNotify('Custom Spotify Web API connected.');
      await session.refresh();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : String(err), true);
    }
  };

  return (
    <Box
      style={{
        layout: { padding: insets(16) },
        corners: corners(14, 'superellipse', 1.3),
        material: new SolidMaterial(colorToken('textPrimary', 0.045)),
      }}
    >
      <Stack gapPx={10}>
        <Row align="center" justify="between">
          <Stack gapPx={1}>
            <Text size={13.5} weight={700}>
              Local Music Folder
            </Text>
            <Text size={11.5} tone="secondary">
              FLAC, ALAC, WAV, MP3, AAC & Opus with embedded art and ReplayGain
            </Text>
          </Stack>
          <Button variant="secondary" size="sm" onPress={() => void scanLocal()}>
            Add Folder
          </Button>
        </Row>

        <Row align="center" gapPx={14}>
          <Pressable
            ariaLabel="Toggle Home Servers"
            onActivate={() => setShowServers((v) => !v)}
            style={{ cursor: 'pointer' }}
          >
            <Text size={11.5} weight={600} tone="secondary">
              {showServers
                ? '▾ Home Servers (Navidrome / Jellyfin)'
                : '▸ Home Servers (Navidrome / Jellyfin)'}
            </Text>
          </Pressable>
          <Pressable
            ariaLabel="Toggle Developer Options"
            onActivate={() => setShowAdvanced((v) => !v)}
            style={{ cursor: 'pointer' }}
          >
            <Text size={11.5} tone="secondary">
              {showAdvanced ? '▾ Developer options' : '▸ Developer options'}
            </Text>
          </Pressable>
        </Row>

        {showServers && (
          <Stack gapPx={8}>
            <Text size={11.5} tone="secondary">
              OpenSubsonic / Navidrome
            </Text>
            <Row gapPx={8}>
              <Box style={{ layout: { flexGrow: 1 } }}>
                <Input
                  size="sm"
                  value={subUrl}
                  onChange={setSubUrl}
                  placeholder="https://music.example.com"
                />
              </Box>
              <Box style={{ layout: { width: px(110) } }}>
                <Input size="sm" value={subUser} onChange={setSubUser} placeholder="Username" />
              </Box>
              <Box style={{ layout: { width: px(110) } }}>
                <SecureField value={subPass} onChange={setSubPass} placeholder="Password" />
              </Box>
              <Button variant="secondary" size="sm" onPress={() => void connectSubsonic()}>
                Connect
              </Button>
            </Row>
            <Text size={11.5} tone="secondary">
              Jellyfin Music
            </Text>
            <Row gapPx={8}>
              <Box style={{ layout: { flexGrow: 1 } }}>
                <Input
                  size="sm"
                  value={jfUrl}
                  onChange={setJfUrl}
                  placeholder="https://jellyfin.local:8096"
                />
              </Box>
              <Box style={{ layout: { width: px(110) } }}>
                <Input size="sm" value={jfUser} onChange={setJfUser} placeholder="User ID" />
              </Box>
              <Box style={{ layout: { width: px(110) } }}>
                <SecureField value={jfKey} onChange={setJfKey} placeholder="API Key" />
              </Box>
              <Button variant="secondary" size="sm" onPress={() => void connectJellyfin()}>
                Connect
              </Button>
            </Row>
          </Stack>
        )}

        {showAdvanced && (
          <Stack gapPx={6}>
            <Text size={11} tone="secondary">
              Optional personal Spotify Developer Client ID (127.0.0.1 callback):
            </Text>
            <Row gapPx={8}>
              <Box style={{ layout: { flexGrow: 1 } }}>
                <Input
                  size="sm"
                  value={spClientId}
                  onChange={setSpClientId}
                  placeholder="Personal Spotify Client ID"
                />
              </Box>
              <Button variant="secondary" size="sm" onPress={() => void beginDeveloperSpotify()}>
                Authorize
              </Button>
            </Row>
            {spState && (
              <Row gapPx={8}>
                <Box style={{ layout: { flexGrow: 1 } }}>
                  <Input
                    size="sm"
                    value={spAuthCode}
                    onChange={setSpAuthCode}
                    placeholder="Callback code"
                  />
                </Box>
                <Button variant="secondary" size="sm" onPress={() => void finishDeveloperSpotify()}>
                  Save
                </Button>
              </Row>
            )}
          </Stack>
        )}
      </Stack>
    </Box>
  );
}
