/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { colorToken, corners, insets, pct, px, SolidMaterial } from '@kgx/ir';
import {
  Box,
  Button,
  Input,
  KgxIcon,
  Pressable,
  Row,
  ScrollView,
  SecureField,
  SegmentedControl,
  Stack,
  Text,
} from '@kgx/ui';
import { useTranslation } from '../../locale/i18n.js';
import { useWindowMaterial } from '../../view/material.js';
import type { MessagesSession } from './session.js';
import type { MessagesState } from './types.js';

type IMessageTab = 'hardware' | 'mac-relay' | 'bluebubbles';

/** Streamlined Liquid Glass sheet for Messages accounts (iMessage / Apple Account, Matrix / Beeper, SMS). */
export function MessagesAccountsModal({
  session,
  state,
}: {
  readonly session: MessagesSession;
  readonly state: MessagesState;
}): React.ReactElement | null {
  const t = useTranslation();
  const glass = useWindowMaterial('vibrancy');
  const bridge = state.localBridge;
  const [tab, setTab] = React.useState<IMessageTab>(
    bridge?.mode === 'mac-relay'
      ? 'mac-relay'
      : bridge?.mode === 'bluebubbles'
        ? 'bluebubbles'
        : 'hardware',
  );
  const [showAdvanced, setShowAdvanced] = React.useState(false);
  const [showAppleGuidance, setShowAppleGuidance] = React.useState(false);
  const [hwCode, setHwCode] = React.useState('');
  const [imsgUrl, setImsgUrl] = React.useState(bridge?.relayUrl ?? state.imessageConfig.serverUrl);
  const [imsgPass, setImsgPass] = React.useState('');
  const [mxServer, setMxServer] = React.useState(state.matrixConfig.homeserver || 'https://matrix.org');
  const [mxToken, setMxToken] = React.useState('');
  const [busy, setBusy] = React.useState<'imsg' | 'mx' | null>(null);
  const [notice, setNotice] = React.useState('');

  if (!state.accountsOpen) return null;

  const imsgHealth = state.transports.find((tr) => tr.id === 'imessage');
  const mxHealth = state.transports.find((tr) => tr.id === 'matrix');
  const smsHealth = state.transports.find((tr) => tr.id === 'sms');
  const appleEmail = state.appleAccountEmail?.trim() ?? '';

  const paired = Boolean(
    bridge?.running ? bridge.mode !== 'unpaired' : imsgHealth?.connected,
  );

  const continueWithApple = async (): Promise<void> => {
    setNotice('');
    if (!appleEmail) {
      session.openAppleSettings();
      return;
    }
    setBusy('imsg');
    try {
      await session.refresh();
      const latest = session.state.state().localBridge;
      const nowPaired = Boolean(latest?.running ? latest.mode !== 'unpaired' : imsgHealth?.connected);
      if (!nowPaired) setShowAppleGuidance(true);
    } finally {
      setBusy(null);
    }
  };

  const connectIMessage = async (): Promise<void> => {
    setBusy('imsg');
    setNotice('');
    try {
      if (bridge?.running) {
        if (tab === 'hardware') {
          await session.pairLocalHardware(hwCode);
          setHwCode('');
        } else {
          await session.pairLocalRelay(tab, imsgUrl, imsgPass);
          setImsgPass('');
        }
      } else {
        await session.configureIMessage(tab === 'bluebubbles' ? 'bluebubbles' : 'openbubbles', imsgUrl, imsgPass);
        setImsgPass('');
      }
      setShowAppleGuidance(false);
    } catch (err) {
      setNotice(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(null);
    }
  };

  const connectMatrix = async (): Promise<void> => {
    setBusy('mx');
    setNotice('');
    try {
      await session.configureMatrix(mxServer, mxToken);
      setMxToken('');
    } catch (err) {
      setNotice(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(null);
    }
  };

  const cardStyle = {
    layout: { width: pct(100), padding: insets(14) },
    corners: corners(14, 'superellipse', 1.4),
    material: new SolidMaterial(colorToken('textPrimary', 0.06)),
    border: { width: 1, style: 'solid' as const, color: colorToken('borderSubtle') },
  };

  const connectedHandle = bridge?.handle || imsgHealth?.accountHandle || appleEmail;

  return (
    <Box
      style={{
        layout: {
          position: 'absolute',
          inset: { top: px(0), left: px(0), right: px(0), bottom: px(0) },
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          padding: insets(24),
        },
        material: new SolidMaterial(colorToken('shadow', 0.45)),
      }}
    >
      <Box
        style={{
          layout: {
            width: px(520),
            maxWidth: pct(94),
            maxHeight: pct(90),
            display: 'flex',
            direction: 'column',
            overflow: 'hidden',
          },
          corners: corners(18, 'superellipse', 1.4),
          material: glass,
          border: { width: 1, style: 'solid', color: colorToken('borderSubtle') },
        }}
      >
        <Row
          justify="between"
          align="center"
          style={{
            layout: { padding: insets(14, 18), flexShrink: 0 },
            border: {
              width: 0,
              style: 'solid',
              color: colorToken('borderSubtle'),
              sides: { bottom: { width: 1, color: colorToken('borderSubtle') } },
            },
          }}
        >
          <Text size={16} weight={700}>
            {t('msgAccounts')}
          </Text>
          <Pressable
            ariaLabel={t('Close')}
            onActivate={() => session.setAccountsOpen(false)}
            style={{
              layout: {
                width: px(28),
                height: px(28),
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
              },
              corners: corners(14, 'round'),
              material: new SolidMaterial(colorToken('textPrimary', 0.08)),
            }}
          >
            <KgxIcon name="close" size={14} color={colorToken('textPrimary')} />
          </Pressable>
        </Row>

        <ScrollView ariaLabel={t('msgAccounts')} style={{ layout: { flexGrow: 1, minHeight: px(0) } }}>
          <Stack gapPx={12} style={{ layout: { padding: insets(16, 18) } }}>
            {notice && (
              <Text size={12} tone="critical">
                {notice}
              </Text>
            )}

            {/* Primary iMessage Card — clean Apple Account onboarding first, technical options tucked under Advanced */}
            <Box style={cardStyle}>
              <Stack gapPx={10}>
                <Row justify="between" align="center">
                  <Row gapPx={8} align="center">
                    <Box
                      style={{
                        layout: { width: px(10), height: px(10) },
                        corners: corners(5, 'round'),
                        material: new SolidMaterial(
                          paired ? colorToken('info') : colorToken('textMuted'),
                        ),
                      }}
                    />
                    <Text size={14} weight={600}>
                      iMessage
                    </Text>
                  </Row>
                  <Text size={11} tone={paired ? 'accent' : 'secondary'}>
                    {paired ? (connectedHandle || t('msgConnected')) : t('msgNotConnected')}
                  </Text>
                </Row>

                <Text size={12} tone="secondary">
                  {t('msgIMessageSimpleDesc')}
                </Text>

                {!paired ? (
                  <Stack gapPx={8}>
                    {appleEmail && (
                      <Row
                        gapPx={8}
                        align="center"
                        style={{
                          layout: { padding: insets(8, 10) },
                          corners: corners(10, 'superellipse', 1.4),
                          material: new SolidMaterial(colorToken('textPrimary', 0.05)),
                        }}
                      >
                        <KgxIcon name="user" size={14} color={colorToken('accent')} />
                        <Text size={12} weight={500}>
                          {t('msgAppleSignedInAs', { email: appleEmail })}
                        </Text>
                      </Row>
                    )}

                    <Row gapPx={8} align="center" style={{ layout: { wrap: 'wrap' } }}>
                      <Button
                        variant="primary"
                        disabled={busy === 'imsg'}
                        onClick={() => void continueWithApple()}
                      >
                        {appleEmail ? t('msgContinueWithApple') : t('msgSignInWithApple')}
                      </Button>
                      <Button
                        onClick={() => {
                          setMxServer('https://matrix.beeper.com');
                          setShowAppleGuidance(false);
                        }}
                      >
                        {t('msgNoMacUseBeeper')}
                      </Button>
                    </Row>

                    {showAppleGuidance && (
                      <Box
                        style={{
                          layout: { width: pct(100), padding: insets(10, 12) },
                          corners: corners(10, 'superellipse', 1.4),
                          material: new SolidMaterial(colorToken('info', 0.1)),
                          border: { width: 1, style: 'solid', color: colorToken('info', 0.25) },
                        }}
                      >
                        <Text size={11.5} tone="secondary">
                          {t('msgAppleIdAttestationHint')}
                        </Text>
                      </Box>
                    )}
                  </Stack>
                ) : (
                  <Row justify="end">
                    <Button
                      onClick={() =>
                        void (bridge?.running ? session.unpairLocalBridge() : session.disconnectIMessage())
                      }
                    >
                      {t('msgDisconnect')}
                    </Button>
                  </Row>
                )}

                {/* Collapsible Advanced Options (Hardware Code / Mac Relay / BlueBubbles + daemon diagnostics) */}
                <Pressable
                  ariaLabel={showAdvanced ? t('msgHideAdvanced') : t('msgAdvancedOptions')}
                  ariaExpanded={showAdvanced}
                  onActivate={() => setShowAdvanced((v) => !v)}
                  style={{
                    layout: { padding: insets(4, 0) },
                    cursor: 'pointer',
                  }}
                >
                  <Row gapPx={6} align="center">
                    <KgxIcon
                      name={showAdvanced ? 'chevron-down' : 'chevron-right'}
                      size={12}
                      color={colorToken('textSecondary')}
                    />
                    <Text size={11.5} weight={500} tone="secondary">
                      {showAdvanced ? t('msgHideAdvanced') : t('msgAdvancedOptions')}
                    </Text>
                  </Row>
                </Pressable>

                {showAdvanced && (
                  <Stack gapPx={10} style={{ layout: { padding: insets(4, 0, 0, 0) } }}>
                    <Text size={11} tone="secondary">
                      {t('msgIMessageDesc')}
                    </Text>

                    <SegmentedControl<IMessageTab>
                      aria-label="iMessage Bridge Mode"
                      value={tab}
                      items={[
                        { value: 'hardware', label: 'Hardware Code' },
                        { value: 'mac-relay', label: 'Mac Relay' },
                        { value: 'bluebubbles', label: 'BlueBubbles' },
                      ]}
                      onChange={setTab}
                    />

                    {tab === 'hardware' && bridge?.running ? (
                      <Input
                        fullWidth
                        aria-label="Hardware Registration Code"
                        placeholder="OB:... / base64 validation-data"
                        value={hwCode}
                        onChange={setHwCode}
                        onSubmit={() => void connectIMessage()}
                      />
                    ) : (
                      <>
                        <Input
                          fullWidth
                          aria-label={t('msgServerUrl')}
                          placeholder={
                            tab === 'mac-relay' ? 'http://192.168.x.x:8789' : 'https://imessage.local:1234'
                          }
                          value={imsgUrl}
                          onChange={setImsgUrl}
                        />
                        <SecureField
                          aria-label={t('msgBridgeSecret')}
                          placeholder={t('msgBridgeSecret')}
                          value={imsgPass}
                          onChange={setImsgPass}
                          onSubmit={() => void connectIMessage()}
                        />
                      </>
                    )}

                    <Row gapPx={8} justify="end">
                      <Button
                        variant="primary"
                        disabled={
                          busy === 'imsg' ||
                          (tab === 'hardware' && bridge?.running ? !hwCode.trim() : !imsgUrl.trim())
                        }
                        onClick={() => void connectIMessage()}
                      >
                        {t('msgConnect')}
                      </Button>
                    </Row>

                    {bridge?.running && (
                      <Box
                        style={{
                          layout: { width: pct(100), padding: insets(8, 10) },
                          corners: corners(10, 'superellipse', 1.4),
                          material: new SolidMaterial(colorToken('textPrimary', 0.04)),
                        }}
                      >
                        <Stack gapPx={3}>
                          <Row justify="between">
                            <Text size={10.5} tone="muted">yuzu-imessaged</Text>
                            <Text size={10.5} tone="secondary">{`:${bridge.port} · ${bridge.mode}`}</Text>
                          </Row>
                          <Row justify="between">
                            <Text size={10.5} tone="muted">Apple IDS Bag</Text>
                            <Text size={10.5} tone={bridge.idsBagOk ? 'accent' : 'muted'}>
                              {bridge.idsBagOk ? 'OK' : 'Offline'}
                            </Text>
                          </Row>
                          <Row justify="between">
                            <Text size={10.5} tone="muted">APNs Courier TLS</Text>
                            <Text size={10.5} tone={bridge.apnsConnected ? 'accent' : 'muted'}>
                              {bridge.apnsConnected ? `Connected ${bridge.apnsTokenPrefix}` : 'Idle'}
                            </Text>
                          </Row>
                          {bridge.hardwareModel && (
                            <Row justify="between">
                              <Text size={10.5} tone="muted">Hardware Identity</Text>
                              <Text size={10.5} tone="accent">{bridge.hardwareModel}</Text>
                            </Row>
                          )}
                        </Stack>
                      </Box>
                    )}
                  </Stack>
                )}
              </Stack>
            </Box>

            {/* Matrix / Beeper Bridged Networks Card */}
            <Box style={cardStyle}>
              <Stack gapPx={10}>
                <Row justify="between" align="center">
                  <Row gapPx={8} align="center">
                    <Box
                      style={{
                        layout: { width: px(10), height: px(10) },
                        corners: corners(5, 'round'),
                        material: new SolidMaterial(
                          mxHealth?.connected ? colorToken('accent') : colorToken('textMuted'),
                        ),
                      }}
                    />
                    <Text size={14} weight={600}>
                      Matrix / Beeper
                    </Text>
                  </Row>
                  <Text size={11} tone={mxHealth?.connected ? 'accent' : 'secondary'}>
                    {mxHealth?.connected
                      ? (mxHealth.accountHandle ?? t('msgConnected'))
                      : t('msgNotConnected')}
                  </Text>
                </Row>
                <Text size={11.5} tone="secondary">
                  {t('msgMatrixDesc')}
                </Text>
                <Row gapPx={8} align="center">
                  <Box style={{ layout: { flexGrow: 1, minWidth: px(0) } }}>
                    <Input
                      fullWidth
                      aria-label="Matrix Homeserver"
                      placeholder="https://matrix.beeper.com"
                      value={mxServer}
                      onChange={setMxServer}
                    />
                  </Box>
                  <Button size="sm" onClick={() => setMxServer('https://matrix.beeper.com')}>
                    {t('msgUseBeeperPreset')}
                  </Button>
                </Row>
                <SecureField
                  aria-label={t('msgAccessToken')}
                  placeholder={t('msgAccessToken')}
                  value={mxToken}
                  onChange={setMxToken}
                  onSubmit={() => void connectMatrix()}
                />
                <Row gapPx={8} justify="end">
                  {mxHealth?.connected && (
                    <Button onClick={() => void session.disconnectMatrix()}>
                      {t('msgDisconnect')}
                    </Button>
                  )}
                  <Button
                    variant="primary"
                    disabled={busy === 'mx' || !mxServer.trim() || !mxToken.trim()}
                    onClick={() => void connectMatrix()}
                  >
                    {t('msgConnect')}
                  </Button>
                </Row>
              </Stack>
            </Box>

            {/* SMS / Phone & Plugin Transports Card */}
            <Box style={cardStyle}>
              <Stack gapPx={6}>
                <Row justify="between" align="center">
                  <Text size={14} weight={600}>
                    {t('msgSmsAndPlugins')}
                  </Text>
                  <Text size={11} tone={smsHealth?.connected ? 'accent' : 'secondary'}>
                    {smsHealth?.statusText ?? t('msgNotConnected')}
                  </Text>
                </Row>
                <Text size={11} tone="secondary">
                  {t('msgPluginsDesc')}
                </Text>
              </Stack>
            </Box>
          </Stack>
        </ScrollView>
      </Box>
    </Box>
  );
}
