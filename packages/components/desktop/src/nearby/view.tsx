/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import {
  colorToken,
  corners,
  insets,
  pct,
  px,
  SolidMaterial,
  transparentColor,
} from '@kgx/ir';
import {
  Box,
  Button,
  KgxIcon,
  Modal,
  Pressable,
  Row,
  ScrollView,
  Section,
  Stack,
  Text,
  type FileSidebarSection,
  type SemanticIconName,
} from '@kgx/ui';
import { useTranslation } from '../locale/i18n.js';
import { Choice } from '../settings/controls.js';
import {
  isOver,
  NEARBY_WHILE_MS,
  type NearbyKind,
  type NearbyPeer,
  type NearbyPort,
  type NearbyTransfer,
  type NearbyVisible,
  type NearbyWay,
} from './port.js';

/** Sidebar identifier in Files for the Nearby sharing view. */
export const NEARBY_PLACE = 'Nearby';

/** Prepends the `Nearby` item to the first sidebar section when Nearby sharing is available. */
export function withNearbyPlace(
  places: readonly FileSidebarSection[],
  enabled: boolean,
): readonly FileSidebarSection[] {
  if (!enabled || places.length === 0) return places;
  const [first, ...rest] = places;
  if (!first || first.items.some(({ id }) => id === NEARBY_PLACE)) return places;
  return [
    { ...first, items: [{ id: NEARBY_PLACE, label: 'Nearby', icon: 'radio' as const }, ...first.items] },
    ...rest,
  ];
}

const VISIBILITY: readonly NearbyVisible[] = ['off', 'while', 'everyone'];

export function peerIconOf(kind: NearbyKind): SemanticIconName {
  if (kind === 'computer') return 'laptop';
  if (kind === 'tablet') return 'monitor';
  return 'radio';
}

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '';
  if (bytes < 1024) return `${Math.round(bytes)} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}

export function filesSummary(transfer: Pick<NearbyTransfer, 'files' | 'link'>): string {
  if (transfer.link) return transfer.link;
  const [first] = transfer.files;
  if (!first) return '';
  return transfer.files.length === 1
    ? first.name
    : `${first.name} +${transfer.files.length - 1}`;
}

export function useNearbyPort(nearby: NearbyPort): ReturnType<NearbyPort['state']> {
  return React.useSyncExternalStore(nearby.subscribe, nearby.state, nearby.state);
}

export function setNearbyVisibility(nearby: NearbyPort, visible: NearbyVisible): void {
  nearby.change({
    visible,
    ...(visible === 'while' ? { until: Date.now() + NEARBY_WHILE_MS } : { until: undefined }),
  });
}

function wayNameKey(way: NearbyWay) {
  if (way === 'air') return 'nearbyWayAir' as const;
  if (way === 'quick') return 'nearbyWayQuick' as const;
  if (way === 'localsend') return 'nearbyWayLocalSend' as const;
  return 'nearbyWayBluetooth' as const;
}

function PeerCard({
  peer,
  actionLabel,
  onSelect,
}: {
  readonly peer: NearbyPeer;
  readonly actionLabel?: string;
  readonly onSelect?: () => void;
}): React.ReactElement {
  const t = useTranslation();
  const ways = peer.ways.map((way) => t(wayNameKey(way))).join(' · ');
  const body = (
    <Row
      gapPx={12}
      align="center"
      style={{
        layout: { width: pct(100), padding: insets(10, 12) },
        corners: corners(12, 'round'),
        material: new SolidMaterial(colorToken('surfaceSecondary', 0.72)),
        border: { width: 1, style: 'solid', color: colorToken('borderSubtle') },
      }}
    >
      <Box
        style={{
          layout: {
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            width: px(38),
            height: px(38),
            flexShrink: 0,
          },
          corners: corners(19, 'round'),
          material: new SolidMaterial(colorToken('accent', 0.16)),
        }}
      >
        <KgxIcon name={peerIconOf(peer.kind)} size={18} color={colorToken('accent')} />
      </Box>
      <Stack gapPx={2} style={{ layout: { flexGrow: 1, minWidth: px(0) } }}>
        <Text size={13} weight={600} style={{ typography: { truncate: true } }}>
          {peer.name}
        </Text>
        <Text size={11} tone="secondary" style={{ typography: { truncate: true } }}>
          {ways}
        </Text>
      </Stack>
      {actionLabel && onSelect && (
        <Button size="sm" variant="filled" onPress={onSelect}>
          {actionLabel}
        </Button>
      )}
    </Row>
  );
  if (!onSelect || actionLabel) return body;
  return (
    <Pressable
      ariaLabel={peer.name}
      onActivate={onSelect}
      style={{ layout: { width: pct(100) }, material: new SolidMaterial(transparentColor) }}
    >
      {body}
    </Pressable>
  );
}

function TransferRow({
  transfer,
  nearby,
  onOpenFolder,
}: {
  readonly transfer: NearbyTransfer;
  readonly nearby: NearbyPort;
  readonly onOpenFolder?: (folder: string) => void;
}): React.ReactElement {
  const t = useTranslation();
  const ratio =
    transfer.total > 0 ? Math.max(0, Math.min(1, transfer.moved / transfer.total)) : 0;
  const statusText =
    transfer.step === 'waiting'
      ? t('nearbyWaiting')
      : transfer.step === 'asking'
        ? t('nearbyIncomingTitle')
        : transfer.step === 'moving'
          ? transfer.direction === 'out'
            ? t('nearbySending')
            : t('nearbyReceiving')
          : transfer.step === 'done'
            ? t('nearbySaved')
            : transfer.step === 'declined'
              ? t('nearbyDeclined')
              : transfer.step === 'stopped'
                ? t('nearbyStopped')
                : transfer.problem || t('nearbyFailed');

  const savedFolder = transfer.saved?.[0]?.replace(/\/[^/]+$/, '');

  return (
    <Stack
      gapPx={6}
      style={{
        layout: { width: pct(100), padding: insets(10, 12) },
        corners: corners(12, 'round'),
        material: new SolidMaterial(colorToken('surfaceSecondary', 0.65)),
        border: { width: 1, style: 'solid', color: colorToken('borderSubtle') },
      }}
    >
      <Row gapPx={10} align="center">
        <KgxIcon name={peerIconOf(transfer.peer.kind)} size={16} color={colorToken('accent')} />
        <Stack gapPx={1} style={{ layout: { flexGrow: 1, minWidth: px(0) } }}>
          <Text size={12.5} weight={600} style={{ typography: { truncate: true } }}>
            {transfer.peer.name} · {filesSummary(transfer)}
          </Text>
          <Text size={11} tone="secondary">
            {statusText}
            {transfer.total > 0 ? ` · ${formatBytes(transfer.total)}` : ''}
            {transfer.code ? ` · ${t('nearbyCode', { code: transfer.code })}` : ''}
          </Text>
        </Stack>
        {transfer.step === 'asking' ? (
          <Row gapPx={6}>
            <Button size="sm" onPress={() => nearby.answer(transfer.id, false)}>
              {t('nearbyDecline')}
            </Button>
            <Button size="sm" variant="filled" onPress={() => nearby.answer(transfer.id, true)}>
              {t('nearbyAccept')}
            </Button>
          </Row>
        ) : isOver(transfer) ? (
          <Row gapPx={6}>
            {transfer.step === 'done' && savedFolder && onOpenFolder && (
              <Button size="sm" onPress={() => onOpenFolder(savedFolder)}>
                {t('nearbyShowFiles')}
              </Button>
            )}
            <Button size="sm" onPress={() => nearby.drop(transfer.id)}>
              {t('nearbyClear')}
            </Button>
          </Row>
        ) : (
          <Button size="sm" onPress={() => nearby.drop(transfer.id)}>
            {t('nearbyCancel')}
          </Button>
        )}
      </Row>
      {transfer.step === 'moving' && transfer.total > 0 && (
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
      )}
    </Stack>
  );
}

/** Main Nearby sharing page rendered inside Files when the user selects `Nearby` in the sidebar. */
export function NearbyPage({
  nearby,
  onOpenFolder,
}: {
  readonly nearby: NearbyPort;
  readonly onOpenFolder?: (folder: string) => void;
}): React.ReactElement {
  const t = useTranslation();
  const state = useNearbyPort(nearby);

  React.useEffect(() => nearby.look(), [nearby]);

  const labelOf = (v: NearbyVisible): string =>
    v === 'off' ? t('nearbyOff') : v === 'while' ? t('nearbyWhile') : t('nearbyEveryone');

  return (
    <ScrollView style={{ layout: { width: pct(100), height: pct(100) } }} shadowSizePx={0}>
      <Stack gapPx={16} style={{ layout: { width: pct(100), padding: insets(20, 24) } }}>
        <Row justify="between" align="center" gapPx={12}>
          <Row gapPx={12} align="center">
            <Box
              style={{
                layout: {
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  width: px(42),
                  height: px(42),
                },
                corners: corners(21, 'round'),
                material: new SolidMaterial(colorToken('accent', 0.18)),
              }}
            >
              <KgxIcon name="radio" size={20} color={colorToken('accent')} />
            </Box>
            <Stack gapPx={2}>
              <Text size={16} weight={600}>
                {t('Nearby')}
              </Text>
              <Text size={12} tone="secondary">
                {t('nearbyVisibleAs', { name: state.name || t('nearbyDeviceNamePlaceholder') })}
              </Text>
            </Stack>
          </Row>
        </Row>

        {state.blocked && (
          <Row
            justify="between"
            align="center"
            gapPx={10}
            style={{
              layout: { width: pct(100), padding: insets(10, 12) },
              corners: corners(10, 'round'),
              material: new SolidMaterial(colorToken('warning', 0.16)),
              border: { width: 1, style: 'solid', color: colorToken('warning', 0.35) },
            }}
          >
            <Text size={12}>{t('nearbyFirewallBlocked')}</Text>
            {nearby.unblock && (
              <Button size="sm" variant="filled" onPress={() => void nearby.unblock?.()}>
                {t('nearbyFirewallAllow')}
              </Button>
            )}
          </Row>
        )}

        <Section header={t('nearbyDiscoverable')}>
          <Choice
            label={t('nearbyDiscoverable')}
            items={VISIBILITY}
            value={state.wishes.visible}
            name={labelOf}
            select={(visible) => setNearbyVisibility(nearby, visible)}
          />
        </Section>

        <Section header={t('nearbyLooking')} footer={t('nearbyChooseFiles')}>
          {state.peers.length === 0 ? (
            <Stack gapPx={4} align="center" style={{ layout: { width: pct(100), padding: insets(24, 12) } }}>
              <KgxIcon name="radio" size={24} color={colorToken('textMuted')} />
              <Text size={13} weight={600}>
                {t('nearbyEmpty')}
              </Text>
              <Text size={11.5} tone="secondary">
                {t('nearbyEmptyHint')}
              </Text>
            </Stack>
          ) : (
            <Stack gapPx={8} style={{ layout: { width: pct(100) } }}>
              {state.peers.map((peer) => (
                <PeerCard key={peer.id} peer={peer} />
              ))}
            </Stack>
          )}
        </Section>

        {state.transfers.length > 0 && (
          <Section header={t('nearbyTransfers')}>
            <Stack gapPx={8} style={{ layout: { width: pct(100) } }}>
              {state.transfers.map((transfer) => (
                <TransferRow
                  key={transfer.id}
                  transfer={transfer}
                  nearby={nearby}
                  onOpenFolder={onOpenFolder}
                />
              ))}
            </Stack>
          </Section>
        )}
      </Stack>
    </ScrollView>
  );
}

/** Modal sheet opened from Files to send one or more chosen files/folders to a nearby device. */
export function NearbySendModal({
  nearby,
  paths,
  onClose,
}: {
  readonly nearby: NearbyPort;
  readonly paths: readonly string[];
  readonly onClose: () => void;
}): React.ReactElement {
  const t = useTranslation();
  const state = useNearbyPort(nearby);

  React.useEffect(() => nearby.look(), [nearby]);

  const outgoing = state.transfers.filter((tr) => tr.direction === 'out').slice(0, 4);

  return (
    <Modal
      open
      title={t('nearbySendTitle')}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      footer={
        <Button variant="filled" onPress={onClose}>
          {t('done')}
        </Button>
      }
    >
      <Stack gapPx={12} style={{ layout: { width: pct(100) } }}>
        <Text size={12} tone="secondary">
          {t('nearbySendCount', { count: paths.length })}
        </Text>
        {state.peers.length === 0 ? (
          <Stack gapPx={4} align="center" style={{ layout: { width: pct(100), padding: insets(20, 8) } }}>
            <KgxIcon name="radio" size={22} color={colorToken('textMuted')} />
            <Text size={13} weight={600}>
              {t('nearbyLooking')}
            </Text>
            <Text size={11.5} tone="secondary">
              {t('nearbyEmptyHint')}
            </Text>
          </Stack>
        ) : (
          <Stack gapPx={8} style={{ layout: { width: pct(100) } }}>
            {state.peers.map((peer) => (
              <PeerCard
                key={peer.id}
                peer={peer}
                actionLabel={t('nearbySend')}
                onSelect={() => nearby.send(peer.id, paths)}
              />
            ))}
          </Stack>
        )}
        {outgoing.length > 0 && (
          <Stack gapPx={6} style={{ layout: { width: pct(100) } }}>
            {outgoing.map((transfer) => (
              <TransferRow key={transfer.id} transfer={transfer} nearby={nearby} />
            ))}
          </Stack>
        )}
      </Stack>
    </Modal>
  );
}
