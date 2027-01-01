/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { colorToken, corners, insets, pct, px, SolidMaterial, transparentColor } from '@kgx/ir';
import { Box, KgxIcon, Pressable, Row, Stack, Text, useKgxUi } from '@kgx/ui';
import { useTranslation } from '../../locale/i18n.js';
import { PhoneOutlineGlyph } from './aura.js';
import type { PhoneMirrorSession } from './session.js';
import type { MirrorDevice, MirrorState } from './types.js';

const EASE_OUT = [0.22, 1, 0.36, 1] as const;

function badgeKeyFor(
  device: MirrorDevice,
): 'mirrorBadgeWifi' | 'mirrorBadgeUsb' | 'mirrorBadgeEsp32' | 'mirrorBadgeAirPlay' {
  if (device.supportsCoreDevice && device.pairedWifi && !device.usbMuxId) return 'mirrorBadgeWifi';
  if (device.esp32Port) return 'mirrorBadgeEsp32';
  if (device.usbMuxId) return 'mirrorBadgeUsb';
  return 'mirrorBadgeAirPlay';
}

/**
 * Calm macOS-style Phone Mirror surface for connecting, pairing, discovering, or idle states.
 * Renders cleanly over the window's Vibrancy backdrop (zero gradients, zero fake pseudo-OS).
 */
export function PhoneMirrorIdleView({
  session,
  state,
}: {
  readonly session: PhoneMirrorSession;
  readonly state: MirrorState;
  readonly width: number;
  readonly height: number;
}): React.ReactElement {
  const t = useTranslation();
  const { viewport } = useKgxUi();
  const reduced = viewport.reducedMotion;
  const [scanning, setScanning] = React.useState(false);

  const listening = state.daemonOnline && state.airplayPort > 0;
  const receiverLabel = listening ? t('mirrorStopAirPlay') : t('mirrorListenAirPlay');
  const connecting =
    state.phase === 'connecting' || state.phase === 'pairing' || state.phase === 'discovering';

  const rescan = async (): Promise<void> => {
    setScanning(true);
    try {
      await session.scan();
    } finally {
      setScanning(false);
    }
  };

  if (connecting) {
    const label =
      state.phase === 'pairing'
        ? t('mirrorPairingWith')
        : state.phase === 'discovering'
          ? t('mirrorSearching')
          : t('mirrorConnectingTo');
    const targetName = state.activeDevice?.name ?? state.devices[0]?.name ?? t('Phone Mirror');

    return (
      <Box
        style={{
          layout: { position: 'relative', width: pct(100), height: pct(100) },
          material: new SolidMaterial(transparentColor),
        }}
      >
        <Stack
          align="center"
          justify="center"
          gapPx={6}
          motion={{
            initial: reduced ? { opacity: 0 } : { opacity: 0, scale: 0.96, blur: 6 },
            animate: { opacity: 1, scale: 1, blur: 0 },
            durationMs: reduced ? 0 : 320,
            ease: EASE_OUT,
          }}
          style={{
            layout: {
              position: 'absolute',
              inset: insets(0, 20),
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
            },
            pointerEvents: 'none',
          }}
        >
          <Text
            size={14}
            weight={500}
            style={{
              typography: {
                color: colorToken('textSecondary'),
                align: 'center',
              },
            }}
          >
            {label}
          </Text>
          <Text
            size={22}
            weight={700}
            style={{
              typography: {
                color: colorToken('textPrimary'),
                align: 'center',
                letterSpacing: -0.02,
              },
            }}
          >
            {targetName}
          </Text>
        </Stack>

        <Row
          justify="center"
          style={{
            layout: {
              position: 'absolute',
              inset: { left: px(20), right: px(20), bottom: px(28) },
            },
          }}
        >
          <Pressable
            ariaLabel={t('mirrorCancel')}
            onActivate={() => void session.disconnect()}
            style={{
              layout: { padding: insets(7, 18) },
              corners: corners(99, 'round'),
              material: new SolidMaterial(colorToken('textPrimary', 0.1)),
              border: { width: 0.5, style: 'solid', color: colorToken('borderSubtle') },
              opacity: 0.82,
              transitionMs: 160,
              states: {
                hover: {
                  material: new SolidMaterial(colorToken('textPrimary', 0.16)),
                  opacity: 1,
                },
              },
            }}
          >
            <Text
              size={12.5}
              weight={500}
              style={{ typography: { color: colorToken('textPrimary') } }}
            >
              {t('mirrorCancel')}
            </Text>
          </Pressable>
        </Row>
      </Box>
    );
  }

  return (
    <Box
      style={{
        layout: { position: 'relative', width: pct(100), height: pct(100) },
        material: new SolidMaterial(transparentColor),
      }}
    >
      <Stack
        align="center"
        justify="center"
        gapPx={20}
        motion={{
          initial: reduced ? { opacity: 0 } : { opacity: 0, y: 8, scale: 0.97 },
          animate: { opacity: 1, y: 0, scale: 1 },
          durationMs: reduced ? 0 : 280,
          ease: EASE_OUT,
        }}
        style={{
          layout: {
            position: 'absolute',
            inset: insets(0),
            padding: insets(30, 20, 26, 20),
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            overflow: 'auto',
          },
        }}
      >
        <Stack align="center" gapPx={12}>
          <PhoneOutlineGlyph size={52} color={colorToken('textPrimary', 0.82)} />
          <Text
            size={20}
            weight={700}
            style={{
              typography: {
                color: colorToken('textPrimary'),
                align: 'center',
                letterSpacing: -0.02,
              },
            }}
          >
            {t('Phone Mirror')}
          </Text>
          <Text
            size={12.5}
            style={{
              layout: { maxWidth: px(228) },
              typography: {
                color: colorToken('textSecondary'),
                align: 'center',
                lineHeight: 1.4,
              },
            }}
          >
            {state.browserMode
              ? t('mirrorBrowserSubtitle')
              : listening
                ? t('mirrorReadySubtitle', { name: state.airplayName })
                : t('mirrorStartAirPlay')}
          </Text>
        </Stack>

        {state.error && (
          <Box
            role="alert"
            style={{
              layout: { width: pct(100), maxWidth: px(248), padding: insets(8, 12) },
              corners: corners(14, 'superellipse', 1.4),
              material: new SolidMaterial(colorToken('critical', 0.16)),
              border: { width: 0.5, style: 'solid', color: colorToken('critical', 0.42) },
            }}
          >
            <Text
              size={11.5}
              style={{ typography: { color: colorToken('textPrimary'), align: 'center' } }}
            >
              {state.error}
            </Text>
          </Box>
        )}

        {state.browserMode ? (
          <Box
            style={{
              layout: { padding: insets(7, 15) },
              corners: corners(99, 'round'),
              material: new SolidMaterial(colorToken('textPrimary', 0.08)),
              border: { width: 0.5, style: 'solid', color: colorToken('borderSubtle') },
            }}
          >
            <Text
              size={11.5}
              weight={500}
              style={{ typography: { color: colorToken('textSecondary') } }}
            >
              {t('mirrorBrowserBadge')}
            </Text>
          </Box>
        ) : state.devices.length > 0 ? (
          <Stack gapPx={8} style={{ layout: { width: pct(100), maxWidth: px(248) } }}>
            {state.devices.map((dev) => (
              <Pressable
                key={dev.id}
                ariaLabel={`${t('mirrorConnectBtn')} ${dev.name}`}
                onActivate={() => void session.connect(dev.id)}
                style={{
                  layout: { width: pct(100), padding: insets(10, 13) },
                  corners: corners(16, 'superellipse', 1.4),
                  material: new SolidMaterial(colorToken('textPrimary', 0.08)),
                  border: { width: 0.5, style: 'solid', color: colorToken('borderSubtle') },
                  transitionMs: 150,
                  states: {
                    hover: {
                      material: new SolidMaterial(colorToken('textPrimary', 0.14)),
                    },
                    pressed: {
                      material: new SolidMaterial(colorToken('textPrimary', 0.2)),
                    },
                  },
                }}
              >
                <Row justify="between" align="center" gapPx={10}>
                  <Stack gapPx={1} style={{ layout: { minWidth: px(0), flexGrow: 1 } }}>
                    <Text
                      size={13.5}
                      weight={600}
                      style={{
                        typography: { color: colorToken('textPrimary'), truncate: true },
                      }}
                    >
                      {dev.name}
                    </Text>
                    <Text
                      size={11}
                      style={{
                        typography: { color: colorToken('textSecondary'), truncate: true },
                      }}
                    >
                      {`${dev.model ? `${dev.model} · ` : ''}${t(badgeKeyFor(dev))}`}
                    </Text>
                  </Stack>
                  <KgxIcon name="chevron-right" size={14} color={colorToken('textSecondary')} />
                </Row>
              </Pressable>
            ))}

            <Row justify="center" style={{ layout: { padding: insets(4, 0, 0, 0) } }}>
              <Pressable
                ariaLabel={t('mirrorRefresh')}
                disabled={scanning}
                onActivate={() => void rescan()}
                style={{
                  layout: { padding: insets(6, 14) },
                  corners: corners(99, 'round'),
                  opacity: scanning ? 0.5 : 0.8,
                  transitionMs: 140,
                  states: {
                    hover: {
                      material: new SolidMaterial(colorToken('textPrimary', 0.08)),
                      opacity: 1,
                    },
                  },
                }}
              >
                <Text
                  size={12}
                  weight={500}
                  style={{ typography: { color: colorToken('textPrimary') } }}
                >
                  {scanning ? t('mirrorScanning') : t('mirrorRefresh')}
                </Text>
              </Pressable>
            </Row>
          </Stack>
        ) : (
          <Stack align="center" gapPx={10}>
            <Pressable
              ariaLabel={receiverLabel}
              onActivate={() =>
                void (listening ? session.disconnect() : session.connect(undefined, 'airplay-ble'))
              }
              style={{
                layout: { padding: insets(9, 20) },
                corners: corners(99, 'round'),
                material: new SolidMaterial(colorToken('textPrimary', 0.12)),
                border: { width: 0.5, style: 'solid', color: colorToken('borderSubtle') },
                transitionMs: 150,
                states: {
                  hover: {
                    material: new SolidMaterial(colorToken('textPrimary', 0.18)),
                  },
                  pressed: {
                    material: new SolidMaterial(colorToken('textPrimary', 0.24)),
                  },
                },
              }}
            >
              <Text
                size={13}
                weight={600}
                style={{ typography: { color: colorToken('textPrimary') } }}
              >
                {receiverLabel}
              </Text>
            </Pressable>

            <Pressable
              ariaLabel={t('mirrorRefresh')}
              disabled={scanning}
              onActivate={() => void rescan()}
              style={{
                layout: { padding: insets(5, 14) },
                corners: corners(99, 'round'),
                opacity: scanning ? 0.5 : 0.78,
                transitionMs: 140,
                states: {
                  hover: {
                    material: new SolidMaterial(colorToken('textPrimary', 0.08)),
                    opacity: 1,
                  },
                },
              }}
            >
              <Text
                size={12}
                weight={500}
                style={{ typography: { color: colorToken('textPrimary') } }}
              >
                {scanning ? t('mirrorScanning') : t('mirrorRefresh')}
              </Text>
            </Pressable>
          </Stack>
        )}
      </Stack>
    </Box>
  );
}
