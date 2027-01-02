/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { colorToken, corners, insets, pct, px, SolidMaterial } from '@kgx/ir';
import { Box, Button, KgxIcon, Pressable, Row, Spinner, Stack, Text, Toggle, useKgxUi } from '@kgx/ui';
import { useTranslation } from '../../locale/i18n.js';
import { useSystemTimeLocale } from '../../locale/system.js';
import { distanceKm, estimateDriveMins, formatDistance } from './geo.js';
import {
  DetailSectionBox,
  EntitySecurityAndSettings,
  type DetailSubPanel,
} from './detail-security.js';
import { QuestionPanel } from '../../privacy/panel.js';
import { HEADER } from '../tools.js';
import { useAddress } from './map/places.js';
import { useFreshness } from './rows.js';
import type { LocatorSession, LocatorState } from './session.js';
import { LOCATOR_SIDEBAR_WIDTH } from './sidebar.js';
import { SIGNS } from './signs.js';
import { BatteryGauge, EntityThumb } from './silhouettes.js';
import type { LocatorDevice, LocatorEntity, LocatorItem, LocatorPerson } from './types.js';

export function EntityDetailPopover({
  entity,
  open = true,
  session,
  state,
  onClose,
}: {
  readonly entity: LocatorEntity;
  readonly open?: boolean;
  readonly session: LocatorSession;
  readonly state: LocatorState;
  readonly onClose: () => void;
}): React.ReactElement {
  const t = useTranslation();
  const locale = useSystemTimeLocale();
  const { viewport } = useKgxUi();
  const [panel, setPanel] = React.useState<DetailSubPanel>('none');
  const [progress, setProgress] = React.useState(() => (viewport.reducedMotion ? 1 : 0));
  const progressRef = React.useRef(progress);

  React.useEffect(() => setPanel('none'), [entity.id]);
  React.useEffect(() => {
    if (viewport.reducedMotion) {
      const next = open ? 1 : 0;
      progressRef.current = next;
      setProgress(next);
      return;
    }
    const target = open ? 1 : 0;
    const initial = progressRef.current;
    let raf = 0;
    const start = performance.now();
    const duration = open ? 220 : 160;
    const tick = (now: number): void => {
      const raw = Math.min(1, (now - start) / duration);
      // macOS-like snappy ease-out cubic
      const eased = 1 - Math.pow(1 - raw, 3);
      const next = initial + (target - initial) * eased;
      progressRef.current = next;
      setProgress(next);
      if (raw < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [open, viewport.reducedMotion]);

  const scale = Number((0.92 + 0.08 * progress).toFixed(3));
  const slideX = Number(((1 - progress) * -14).toFixed(2));
  const motionBlur =
    !viewport.reducedMotion && progress > 0.02 && progress < 0.995
      ? Number(((1 - progress) * 5).toFixed(2))
      : undefined;

  const freshness = useFreshness()(entity.updatedAt);
  const address = useAddress(entity.place ? undefined : entity.coord);
  const place = entity.place ?? address;
  const km = entity.coord && state.meKnown ? distanceKm(state.me.coord, entity.coord) : null;
  const distLabel = km !== null ? formatDistance(locale, km, t('locNearby')) : t('locNoLocation');
  const etaMins = km !== null ? estimateDriveMins(km) : null;

  const person = entity.kind === 'person' ? (entity as LocatorPerson) : null;
  const device = entity.kind === 'device' ? (entity as LocatorDevice) : null;
  const item = entity.kind === 'item' ? (entity as LocatorItem) : null;
  const tracked = device ?? item;
  const soundActive = tracked?.sound === 'playing' || tracked?.sound === 'connecting';

  return (
    <Box
      dataKind="locator-detail"
      style={{
        layout: {
          position: 'absolute',
          inset: { top: px(HEADER + 10), left: px(LOCATOR_SIDEBAR_WIDTH + 10), bottom: px(24) },
          width: px(312),
          display: 'flex',
          direction: 'column',
        },
        pointerEvents: 'none',
      }}
    >
      <QuestionPanel
        radiusPx={18}
        style={{
          layout: {
            width: pct(100),
            maxHeight: pct(100),
            padding: insets(13),
            alignItems: 'stretch',
          },
          pointerEvents: open ? 'auto' : 'none',
          opacity: Number(progress.toFixed(3)),
          transform: { scale, translateX: slideX },
          ...(motionBlur !== undefined ? { blur: motionBlur } : {}),
        }}
      >
        <Stack
          gapPx={10}
          style={{ layout: { width: pct(100), minHeight: px(0), overflow: 'auto' } }}
        >
          {/* Header: thumb + title + circular X close button */}
          <Row gapPx={10} align="center" justify="between">
            <Row gapPx={10} align="center" style={{ layout: { minWidth: px(0), flexGrow: 1 } }}>
              <EntityThumb entity={entity} size={40} />
              <Stack gapPx={1} style={{ layout: { minWidth: px(0), flexGrow: 1 } }}>
                <Text size={15} weight={700} style={{ typography: { truncate: true } }}>
                  {entity.name}
                </Text>
                <Text size={11.5} tone="secondary" style={{ typography: { truncate: true } }}>
                  {place ? `${place} · ${freshness}` : freshness}
                </Text>
              </Stack>
            </Row>
            <Pressable
              ariaLabel={t('locClose')}
              onActivate={onClose}
              style={{
                layout: {
                  width: px(28),
                  height: px(28),
                  flexShrink: 0,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                },
                corners: corners(14, 'round'),
                material: new SolidMaterial(colorToken('surfaceSecondary', 0.9)),
                cursor: 'pointer',
                states: { hover: { material: new SolidMaterial(colorToken('surfaceHover')) } },
              }}
            >
              <KgxIcon name="close" size={14} color={colorToken('textSecondary')} />
            </Pressable>
          </Row>

          {/* Top Status Banner */}
          {tracked && (
            <DetailSectionBox>
              <Stack gapPx={6}>
                <Row justify="between" align="center">
                  <Row gapPx={6} align="center">
                    <Box
                      style={{
                        layout: { width: px(8), height: px(8) },
                        corners: corners(4, 'round'),
                        material: new SolidMaterial(
                          tracked.online ? colorToken('success') : colorToken('textSecondary', 0.5),
                        ),
                      }}
                    />
                    <Text size={12} weight={600}>
                      {tracked.online ? t('locOnline') : t('locOffline')}
                    </Text>
                    {device && (
                      <Text size={11} tone="secondary">
                        {`· ${device.model}`}
                      </Text>
                    )}
                  </Row>
                  {tracked.battery && <BatteryGauge battery={tracked.battery} compact />}
                </Row>

                {tracked.sound === 'pending' && (
                  <Row
                    gapPx={8}
                    align="center"
                    style={{
                      layout: { padding: insets(7, 9) },
                      corners: corners(10, 'round'),
                      material: new SolidMaterial(colorToken('info', 0.16)),
                      border: { width: 1, style: 'solid', color: colorToken('info', 0.4) },
                    }}
                  >
                    <Box
                      style={{
                        layout: {
                          width: px(24),
                          height: px(24),
                          flexShrink: 0,
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                        },
                        corners: corners(12, 'round'),
                        material: new SolidMaterial(colorToken('info')),
                      }}
                    >
                      <KgxIcon name="volume-2" size={13} color={colorToken('accentForeground')} />
                    </Box>
                    <Stack gapPx={1} style={{ layout: { minWidth: px(0), flexGrow: 1 } }}>
                      <Text size={12} weight={600}>
                        {t('locSoundPending')}
                      </Text>
                      <Text size={10.5} tone="secondary">
                        {t('locSoundPendingDesc')}
                      </Text>
                    </Stack>
                  </Row>
                )}

                {tracked.lost.active && (
                  <Row
                    gapPx={8}
                    align="center"
                    style={{
                      layout: { padding: insets(7, 9) },
                      corners: corners(10, 'round'),
                      material: new SolidMaterial(colorToken('critical', 0.18)),
                      border: { width: 1, style: 'solid', color: colorToken('critical', 0.45) },
                    }}
                  >
                    <KgxIcon name="lock" size={15} color={colorToken('critical')} />
                    <Stack gapPx={1} style={{ layout: { minWidth: px(0), flexGrow: 1 } }}>
                      <Text size={12} weight={600} tone="critical">
                        {t('locLostActive')}
                      </Text>
                      {tracked.lost.message && (
                        <Text size={10.5} tone="secondary">
                          {tracked.lost.message}
                        </Text>
                      )}
                    </Stack>
                  </Row>
                )}

                {device?.erased && (
                  <Text size={11.5} weight={600} tone="critical">
                    {t('locErased')}
                  </Text>
                )}
              </Stack>
            </DetailSectionBox>
          )}

          {/* 2-Column Action Grid: Play Sound + Directions */}
          {tracked && (
            <Row gapPx={8} align="stretch" style={{ layout: { width: pct(100) } }}>
              <Pressable
                ariaLabel={soundActive ? t('locStopSound') : t('locPlaySound')}
                ariaPressed={soundActive}
                onActivate={() => void session.playSound(tracked.id)}
                style={{
                  layout: { flexGrow: 1, width: px(0), padding: insets(11, 10) },
                  corners: corners(13, 'superellipse', 1.4),
                  material: new SolidMaterial(
                    soundActive ? colorToken('accent') : colorToken('surfaceSecondary', 0.78),
                  ),
                  border: {
                    width: 1,
                    style: 'solid',
                    color: soundActive ? colorToken('accent') : colorToken('borderSubtle'),
                  },
                  cursor: 'pointer',
                }}
              >
                <Stack gapPx={4} align="center">
                  {tracked.sound === 'connecting' ? (
                    <Spinner size="sm" />
                  ) : (
                    <KgxIcon
                      name="volume-2"
                      size={18}
                      color={soundActive ? colorToken('accentForeground') : colorToken('accent')}
                    />
                  )}
                  <Text
                    size={12}
                    weight={600}
                    style={{
                      typography: {
                        color: soundActive
                          ? colorToken('accentForeground')
                          : colorToken('textPrimary'),
                      },
                    }}
                  >
                    {tracked.sound === 'connecting'
                      ? t('locConnecting')
                      : tracked.sound === 'playing'
                        ? t('locPlaying')
                        : t('locPlaySound')}
                  </Text>
                </Stack>
              </Pressable>

              <Pressable
                ariaLabel={t('locDirections')}
                disabled={km === null}
                onActivate={() => session.showDirections(tracked.id)}
                style={{
                  layout: { flexGrow: 1, width: px(0), padding: insets(11, 10) },
                  corners: corners(13, 'superellipse', 1.4),
                  material: new SolidMaterial(colorToken('surfaceSecondary', 0.78)),
                  border: { width: 1, style: 'solid', color: colorToken('borderSubtle') },
                  opacity: km === null ? 0.45 : 1,
                  cursor: tracked.coord ? 'pointer' : 'default',
                  states: tracked.coord
                    ? { hover: { material: new SolidMaterial(colorToken('surfaceHover')) } }
                    : undefined,
                }}
              >
                <Stack gapPx={4} align="center">
                  <KgxIcon icon={SIGNS.car} size={20} color={colorToken('info')} />
                  <Text size={12} weight={600}>
                    {t('locDirections')}
                  </Text>
                  {etaMins !== null && (
                    <Text size={10.5} tone="secondary">
                      {t('locEta', { dist: distLabel, mins: etaMins })}
                    </Text>
                  )}
                </Stack>
              </Pressable>
            </Row>
          )}

          {/* Person Detail Controls */}
          {person && (
            <>
              <DetailSectionBox>
                <Stack gapPx={8}>
                  <Row justify="between" align="center">
                    <Text size={12} tone="secondary">
                      {t('locContact')}
                    </Text>
                    <Text size={12.5} weight={600}>
                      {person.handle}
                    </Text>
                  </Row>
                  <Button disabled={km === null} onClick={() => session.showDirections(person.id)}>
                    {etaMins !== null
                      ? `${t('locDirections')} · ${t('locEta', { dist: distLabel, mins: etaMins })}`
                      : t('locDirections')}
                  </Button>
                </Stack>
              </DetailSectionBox>

              <DetailSectionBox>
                <Stack gapPx={8}>
                  <Toggle
                    label={t('locNotifyArrive')}
                    isOn={person.notifyArrive}
                    onIsOnChange={(notifyArrive) =>
                      session.patchPerson(person.id, { notifyArrive })
                    }
                  />
                  <Toggle
                    label={t('locNotifyLeave')}
                    isOn={person.notifyLeave}
                    onIsOnChange={(notifyLeave) => session.patchPerson(person.id, { notifyLeave })}
                  />
                  <Toggle
                    label={t('locFavorite')}
                    isOn={person.favorite}
                    onIsOnChange={(favorite) => session.patchPerson(person.id, { favorite })}
                  />
                </Stack>
              </DetailSectionBox>

              <DetailSectionBox>
                <Button
                  variant={person.sharingMyLocation ? 'glass' : 'filled'}
                  onClick={() =>
                    session.patchPerson(person.id, {
                      sharingMyLocation: !person.sharingMyLocation,
                    })
                  }
                >
                  {person.sharingMyLocation ? t('locStopSharing') : t('locStartSharing')}
                </Button>
              </DetailSectionBox>
            </>
          )}

          <EntitySecurityAndSettings
            entity={entity}
            session={session}
            notifies={state.adds.length > 0}
            panel={panel}
            setPanel={setPanel}
          />
        </Stack>
      </QuestionPanel>
    </Box>
  );
}
