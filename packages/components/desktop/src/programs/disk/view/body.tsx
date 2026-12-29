/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { colorToken, corners, insets, pct, px, SolidMaterial } from '@kgx/ir';
import { Box, Button, KgxIcon, Row, ScrollView, Text } from '@kgx/ui';
import type { StorageVolume } from '../../../core/storage.js';
import { useTranslation } from '../../../locale/i18n.js';
import { phraseWords } from '../../../locale/phrase.js';
import { formatMoment, useSystemTimeLocale } from '../../../locale/system.js';
import { Tool, Tools } from '../../tools.js';
import { kindWords, nameOf } from '../names.js';
import { piecesOf } from '../plan/bar.js';
import type { DiskSession } from '../session.js';
import { SIGNS, signOf } from '../signs.js';
import { factsOf, type Fact } from './facts.js';
import { PlainRow, UsageBar, useBytes, useLook, useStorage } from './parts.js';

export function Facts({
  facts,
  wide,
}: {
  readonly facts: readonly Fact[];
  readonly wide: boolean;
}): React.ReactElement {
  const t = useTranslation();
  return (
    <Row wrap gapPx={0} style={{ layout: { width: pct(100), flexShrink: 0 } }}>
      {facts.map(({ label, value, bad }, at) => (
        <Box
          key={label}
          style={{
            layout: {
              display: 'flex',
              direction: 'row',
              alignItems: 'center',
              justifyContent: 'between',
              gap: px(12),
              width: pct(wide ? 50 : 100),
              minHeight: px(32),
              padding: wide
                ? insets(0, at % 2 === 0 ? 16 : 0, 0, at % 2 === 0 ? 0 : 16)
                : insets(0),
            },
            border: {
              width: 0,
              color: colorToken('border'),
              sides: { bottom: { width: 1, color: colorToken('border') } },
            },
          }}
        >
          <Text size={12} tone="secondary" style={{ layout: { flexShrink: 0 } }}>
            {t(label)}
          </Text>
          <Text
            size={12}
            weight={500}
            {...(bad ? { tone: 'critical' as const } : {})}
            style={{ layout: { minWidth: px(0) }, typography: { truncate: true, align: 'right' } }}
          >
            {value}
          </Text>
        </Box>
      ))}
    </Row>
  );
}

/** The kept states of a volume, which can be thrown away. */
function Snapshots({
  session,
  volume,
}: {
  readonly session: DiskSession;
  readonly volume: StorageVolume;
}): React.ReactElement {
  const t = useTranslation();
  const bytes = useBytes();
  const system = useSystemTimeLocale();
  const [open, setOpen] = React.useState(true);
  const [chosen, choose] = React.useState<readonly string[]>([]);
  const { snapshots = [] } = volume;
  const there = chosen.filter((id) => snapshots.some((one) => one.id === id));
  const { createSnapshot, removeSnapshots } = session.storage;
  return (
    <Box style={{ layout: { width: pct(100), flexShrink: 0, padding: insets(20, 0, 0, 0) } }}>
      <Row align="center" justify="between" style={{ layout: { height: px(34) } }}>
        <Button
          variant="ghost"
          size="sm"
          aria-label={t('Snapshots')}
          onClick={() => setOpen(!open)}
        >
          <Row align="center" gapPx={6}>
            <KgxIcon icon={open ? SIGNS.unfolded : SIGNS.folded} size={15} />
            <Text size={13} weight={600}>
              {`${t('Snapshots')} (${snapshots.length})`}
            </Text>
          </Row>
        </Button>
        {open && (
          <Tools>
            <Tool
              label={t('Create Snapshot…')}
              icon={SIGNS.plus}
              action={
                createSnapshot &&
                (() => session.set({ dialog: { kind: 'snapshot', id: volume.id } }))
              }
            />
            <Tool
              label={t('Delete Snapshots…')}
              icon={SIGNS.minus}
              action={
                removeSnapshots && there.length > 0
                  ? () =>
                      session.set({
                        dialog: { kind: 'remove-snapshots', id: volume.id, snapshots: there },
                      })
                  : undefined
              }
            />
          </Tools>
        )}
      </Row>
      {open && snapshots.length === 0 && (
        <Text size={12} tone="muted" style={{ layout: { padding: insets(6, 10) } }}>
          {t('A snapshot keeps the files of the volume as they are now.')}
        </Text>
      )}
      {open &&
        snapshots.map(({ id, name, made, size }) => (
          <PlainRow
            key={id}
            label={name}
            on={there.includes(id)}
            onPress={() =>
              choose(there.includes(id) ? there.filter((one) => one !== id) : [...there, id])
            }
          >
            <Text
              size={12}
              weight={500}
              style={{
                layout: { flexGrow: 1, width: px(0) },
                typography: { truncate: true, align: 'left' },
              }}
            >
              {name}
            </Text>
            <Text size={12} tone="secondary">
              {made === undefined
                ? '—'
                : formatMoment(system, made, {
                    day: 'numeric',
                    month: 'short',
                    year: 'numeric',
                    hour: 'numeric',
                    minute: '2-digit',
                  })}
            </Text>
            <Box style={{ layout: { width: px(74) } }}>
              <Text size={12} tone="secondary" style={{ typography: { align: 'right' } }}>
                {bytes(size)}
              </Text>
            </Box>
          </PlainRow>
        ))}
    </Box>
  );
}

export function DiskBody({
  session,
  width,
}: {
  readonly session: DiskSession;
  readonly width: number;
}): React.ReactElement {
  const t = useTranslation();
  const bytes = useBytes();
  const { reading, trouble: failed } = useStorage(session);
  const { trouble } = useLook(session);
  const { found } = session;
  if (!found)
    return (
      <Row justify="center" align="center" style={{ layout: { flexGrow: 1 } }}>
        <Text tone="muted">{t(reading ? 'Looking for disks…' : 'No Disks')}</Text>
      </Row>
    );
  const { volume } = found;
  const said = trouble ?? failed;
  const pieces = piecesOf(found);
  return (
    <ScrollView
      style={{ layout: { flexGrow: 1, minHeight: px(0), padding: insets(8, 26, 26, 26) } }}
    >
      <Row align="center" gapPx={16} style={{ layout: { flexShrink: 0, minHeight: px(64) } }}>
        <Box
          style={{
            layout: {
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              width: px(60),
              height: px(60),
              flexShrink: 0,
            },
            corners: corners(16, 'superellipse', 1.4),
            material: new SolidMaterial(colorToken('textPrimary', 0.07)),
          }}
        >
          <KgxIcon icon={signOf(found)} size={36} strokeWidth={1.4} color={colorToken('accent')} />
        </Box>
        <Box style={{ layout: { flexGrow: 1, width: px(0) } }}>
          <Text size={20} weight={600} style={{ typography: { truncate: true } }}>
            {nameOf(found)}
          </Text>
          <Text size={12} tone="secondary" style={{ typography: { truncate: true } }}>
            {kindWords(found, t)}
          </Text>
        </Box>
        <Box style={{ layout: { flexShrink: 0 } }}>
          <Text size={20} weight={600} style={{ typography: { align: 'right' } }}>
            {bytes(volume?.bytes ?? found.part?.bytes ?? found.disk.bytes)}
          </Text>
          {(found.part?.volumes.length ?? 0) > 1 && volume && (
            <Text size={11} tone="muted" style={{ typography: { align: 'right' } }}>
              {t('Shared by {count} volumes', { count: found.part?.volumes.length ?? 0 })}
            </Text>
          )}
        </Box>
      </Row>
      {said !== undefined && (
        <Text
          size={12}
          role="alert"
          tone="critical"
          style={{ layout: { padding: insets(8, 0, 0, 0) } }}
        >
          {phraseWords(said, t)}
        </Text>
      )}
      <Box style={{ layout: { padding: insets(18, 0, 20, 0), flexShrink: 0 } }}>
        {pieces.length > 0 ? (
          <UsageBar pieces={pieces} />
        ) : (
          <Row align="center" justify="between">
            <Text size={12} tone="muted">
              {t(
                volume?.locked
                  ? 'This volume opens only with its password.'
                  : 'This volume is not mounted.',
              )}
            </Text>
            <Button size="sm" onClick={() => session.toggleMount(found)}>
              {t(volume?.locked ? 'Unlock…' : 'Mount')}
            </Button>
          </Row>
        )}
      </Box>
      <Facts facts={factsOf(found, t, bytes)} wide={width > 520} />
      {volume?.snapshots && volume.path !== undefined && (
        <Snapshots key={volume.id} session={session} volume={volume} />
      )}
    </ScrollView>
  );
}
