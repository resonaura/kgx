/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import {
  BackdropMaterial,
  colorToken,
  corners,
  insets,
  pct,
  px,
  SolidMaterial,
} from '@kgx/ir';
import { Box, Button, Input, KgxIcon, Row, Section, Stack, Text, Toggle } from '@kgx/ui';
import { useTranslation } from '../locale/i18n.js';
import { Choice } from '../settings/controls.js';
import { useShell } from '../view/context.js';
import {
  NEARBY_WAYS,
  type NearbyPort,
  type NearbyVisible,
  type NearbyWay,
} from './port.js';
import {
  filesSummary,
  formatBytes,
  peerIconOf,
  setNearbyVisibility,
  useNearbyPort,
} from './view.js';

const VISIBILITY: readonly NearbyVisible[] = ['off', 'while', 'everyone'];

function wayLabelKey(way: NearbyWay) {
  if (way === 'air') return 'nearbyWayAir' as const;
  if (way === 'quick') return 'nearbyWayQuick' as const;
  if (way === 'localsend') return 'nearbyWayLocalSend' as const;
  return 'nearbyWayBluetooth' as const;
}

/** Settings -> General -> Nearby & Casting section for Nearby visibility, device name, and protocols. */
export function NearbySettingsSection({
  nearby,
}: {
  readonly nearby?: NearbyPort;
}): React.ReactElement | null {
  if (!nearby) return null;
  return <NearbySettingsBody nearby={nearby} />;
}

function NearbySettingsBody({ nearby }: { readonly nearby: NearbyPort }): React.ReactElement {
  const t = useTranslation();
  const state = useNearbyPort(nearby);
  const { wishes } = state;

  const labelOf = (v: NearbyVisible): string =>
    v === 'off' ? t('nearbyOff') : v === 'while' ? t('nearbyWhile') : t('nearbyEveryone');

  return (
    <Section header={t('nearbyTitle')} footer={t('nearbyProtocolsHint')}>
      <Choice
        label={t('nearbyDiscoverable')}
        items={VISIBILITY}
        value={wishes.visible}
        name={labelOf}
        select={(visible) => setNearbyVisibility(nearby, visible)}
      />
      <Row justify="between" align="center" gapPx={12}>
        <Text size={13}>{t('nearbyDeviceName')}</Text>
        <Box style={{ layout: { width: px(200) } }}>
          <Input
            aria-label={t('nearbyDeviceName')}
            placeholder={state.name || t('nearbyDeviceNamePlaceholder')}
            value={wishes.name}
            onChange={(name) => nearby.change({ name })}
          />
        </Box>
      </Row>
      {NEARBY_WAYS.map((way) => (
        <Stack key={way} gapPx={2}>
          <Toggle
            label={t(wayLabelKey(way))}
            isOn={wishes.ways[way]}
            onIsOnChange={(on) => nearby.change({ ways: { ...wishes.ways, [way]: on } })}
          />
          {state.missing[way] && (
            <Text size={11} tone="secondary">
              {state.missing[way]}
            </Text>
          )}
        </Stack>
      ))}
      {state.blocked && (
        <Row justify="between" align="center" gapPx={8}>
          <Text size={12} style={{ typography: { color: colorToken('warning') } }}>
            {t('nearbyFirewallBlocked')}
          </Text>
          {nearby.unblock && (
            <Button size="sm" variant="filled" onPress={() => void nearby.unblock?.()}>
              {t('nearbyFirewallAllow')}
            </Button>
          )}
        </Row>
      )}
    </Section>
  );
}

/**
 * Shell-level Liquid Glass banner surfaced in the top-right corner whenever a nearby device
 * offers files or a link (`step === 'asking'`) or is actively receiving an accepted transfer.
 */
export function NearbyIncoming(): React.ReactElement | null {
  const shell = useShell();
  const nearby = shell.ports.nearby;
  if (!nearby) return null;
  return <NearbyIncomingOverlay nearby={nearby} />;
}

function NearbyIncomingOverlay({ nearby }: { readonly nearby: NearbyPort }): React.ReactElement | null {
  const t = useTranslation();
  const state = useNearbyPort(nearby);
  const active = state.transfers.filter(
    (tr) => tr.direction === 'in' && (tr.step === 'asking' || tr.step === 'moving'),
  );
  if (active.length === 0) return null;

  return (
    <Box
      style={{
        pointerEvents: 'auto',
        layout: {
          position: 'absolute',
          inset: { top: px(38), right: px(16) },
          width: px(320),
          zIndex: 9200,
        },
        material: new SolidMaterial(colorToken('background', 0)),
      }}
    >
      <Stack gapPx={10} style={{ layout: { width: pct(100) } }}>
        {active.map((transfer) => {
          const ratio =
            transfer.total > 0 ? Math.max(0, Math.min(1, transfer.moved / transfer.total)) : 0;
          const summary = filesSummary(transfer);
          return (
            <Stack
              key={transfer.id}
              gapPx={10}
              style={{
                layout: { width: pct(100), padding: insets(14, 16) },
                corners: corners(16, 'round'),
                material: new BackdropMaterial(
                  {
                    blurRadius: 28,
                    saturation: 1.35,
                    vibrancy: 'regular',
                    tintColor: colorToken('surface', 0.72),
                    noiseOpacity: 0.024,
                  },
                  { fallbackColor: colorToken('surface') },
                ),
                border: { width: 1, style: 'solid', color: colorToken('borderSubtle') },
                shadows: [
                  {
                    offsetX: 0,
                    offsetY: 12,
                    blurRadius: 28,
                    color: colorToken('shadow', 0.28),
                  },
                ],
              }}
            >
              <Row gapPx={10} align="center">
                <Box
                  style={{
                    layout: {
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      width: px(34),
                      height: px(34),
                      flexShrink: 0,
                    },
                    corners: corners(17, 'round'),
                    material: new SolidMaterial(colorToken('accent', 0.18)),
                  }}
                >
                  <KgxIcon
                    name={peerIconOf(transfer.peer.kind)}
                    size={16}
                    color={colorToken('accent')}
                  />
                </Box>
                <Stack gapPx={2} style={{ layout: { flexGrow: 1, minWidth: px(0) } }}>
                  <Text size={13} weight={600}>
                    {t('nearbyIncomingTitle')}
                  </Text>
                  <Text size={12} tone="secondary">
                    {transfer.link
                      ? t('nearbyWantsLink', { name: transfer.peer.name })
                      : t('nearbyWantsFiles', { name: transfer.peer.name, items: summary })}
                  </Text>
                  {(transfer.total > 0 || transfer.code) && (
                    <Text size={11} tone="secondary">
                      {[
                        transfer.total > 0 ? formatBytes(transfer.total) : '',
                        transfer.code ? t('nearbyCode', { code: transfer.code }) : '',
                      ]
                        .filter(Boolean)
                        .join(' · ')}
                    </Text>
                  )}
                </Stack>
              </Row>
              {transfer.step === 'asking' ? (
                <Row justify="end" gapPx={8}>
                  <Button size="sm" onPress={() => nearby.answer(transfer.id, false)}>
                    {t('nearbyDecline')}
                  </Button>
                  <Button
                    size="sm"
                    variant="filled"
                    onPress={() => nearby.answer(transfer.id, true)}
                  >
                    {t('nearbyAccept')}
                  </Button>
                </Row>
              ) : (
                <Stack gapPx={6} style={{ layout: { width: pct(100) } }}>
                  <Box
                    style={{
                      layout: { width: pct(100), height: px(4), overflow: 'hidden' },
                      corners: corners(2, 'round'),
                      material: new SolidMaterial(colorToken('borderSubtle')),
                    }}
                  >
                    <Box
                      style={{
                        layout: { width: pct(Math.round(ratio * 100)), height: pct(100) },
                        material: new SolidMaterial(colorToken('accent')),
                      }}
                    />
                  </Box>
                  <Row justify="between" align="center">
                    <Text size={11} tone="secondary">
                      {t('nearbyReceiving')}
                    </Text>
                    <Button size="sm" onPress={() => nearby.drop(transfer.id)}>
                      {t('nearbyCancel')}
                    </Button>
                  </Row>
                </Stack>
              )}
            </Stack>
          );
        })}
      </Stack>
    </Box>
  );
}
