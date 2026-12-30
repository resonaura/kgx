/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { colorToken, corners, insets, pct, px, SolidMaterial } from '@kgx/ir';
import { KgxIcon, Pressable, Row, Spinner, Stack, Text } from '@kgx/ui';
import { useTranslation } from '../../locale/i18n.js';
import { useSystemTimeLocale } from '../../locale/system.js';
import { distanceKm, estimateDriveMins, formatDistance, formatFreshness } from './geo.js';
import type { LocatorSession, LocatorState } from './session.js';
import { SIGNS } from './signs.js';
import { EntityThumb } from './silhouettes.js';
import type { LocatorEntity } from './types.js';

/** How long ago something was seen, in the words of the person. */
export function useFreshness(): (at: number) => string {
  const t = useTranslation();
  return (at) =>
    formatFreshness(at, Date.now(), {
      now: t('locNow'),
      mins: (n) => t('locMinsAgo', { n }),
      hrs: (n) => t('locHrsAgo', { n }),
      days: (n) => t('locDaysAgo', { n }),
      wks: (n) => t('locWksAgo', { n }),
    });
}

/** A round button of a card. */
export function RoundButton({
  label,
  icon,
  name,
  size = 26,
  tone = 'textPrimary',
  on = false,
  action,
}: {
  readonly label: string;
  readonly icon?: (typeof SIGNS)[keyof typeof SIGNS];
  readonly name?: React.ComponentProps<typeof KgxIcon>['name'];
  readonly size?: number;
  readonly tone?: 'textPrimary' | 'info';
  readonly on?: boolean;
  readonly action: () => void;
}): React.ReactElement {
  return (
    <Pressable
      ariaLabel={label}
      title={label}
      ariaPressed={on}
      onActivate={action}
      style={{
        layout: {
          width: px(size),
          height: px(size),
          flexShrink: 0,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
        },
        corners: corners(size / 2, 'round'),
        material: new SolidMaterial(on ? colorToken('info') : colorToken(tone, 0.12)),
        states: { hover: { material: new SolidMaterial(colorToken(tone, on ? 0.9 : 0.2)) } },
      }}
    >
      <KgxIcon
        {...(icon ? { icon } : { name })}
        size={Math.round(size * 0.58)}
        color={on ? colorToken('accentForeground') : colorToken(tone)}
      />
    </Pressable>
  );
}

/** One line of the list; the chosen one opens into a card with what can be done at once. */
export function EntityRow({
  entity,
  session,
  state,
  onInspect,
}: {
  readonly entity: LocatorEntity;
  readonly session: LocatorSession;
  readonly state: LocatorState;
  readonly onInspect: () => void;
}): React.ReactElement {
  const t = useTranslation();
  const locale = useSystemTimeLocale();
  const fresh = useFreshness();
  const selected = state.selectedId === entity.id;
  const { coord } = entity;
  const km = coord && state.meKnown ? distanceKm(state.me.coord, coord) : undefined;
  const distance = km === undefined ? '' : formatDistance(locale, km, t('locNearby'));
  const minutes = km === undefined || km < 0.15 ? undefined : estimateDriveMins(km);
  const tracked = entity.kind === 'person' ? undefined : entity;
  const note = tracked?.lost.active
    ? t('locLostActive')
    : tracked?.sound === 'pending'
      ? t('locSoundPending')
      : undefined;
  const place = coord ? (entity.place ?? t('locAddrUnavailable')) : t('locNoLocation');
  const seen = coord ? fresh(entity.updatedAt) : '';
  const busy = state.refreshing || tracked?.sound === 'connecting';
  const line = [place, seen].filter(Boolean).join(' · ');

  return (
    <Stack
      gapPx={10}
      style={{
        layout: { width: pct(100), padding: insets(selected ? 10 : 0, 0), flexShrink: 0 },
        corners: corners(14, 'superellipse', 1.4),
        ...(selected ? { material: new SolidMaterial(colorToken('textPrimary', 0.09)) } : {}),
      }}
    >
      <Row
        gapPx={0}
        align="start"
        style={{ layout: { width: pct(100), padding: insets(0, selected ? 10 : 0, 0, 0) } }}
      >
        <Pressable
          ariaLabel={[entity.name, line, distance].filter(Boolean).join(', ')}
          ariaPressed={selected}
          onActivate={() => session.select(entity.id)}
          style={{
            layout: {
              flexGrow: 1,
              minWidth: px(0),
              padding: insets(selected ? 0 : 8, 10),
            },
            corners: corners(12, 'superellipse', 1.4),
            ...(selected
              ? {}
              : { states: { hover: { material: new SolidMaterial(colorToken('surfaceHover')) } } }),
          }}
        >
          <Row gapPx={10} align={selected ? 'start' : 'center'}>
            <EntityThumb entity={entity} size={34} />
            <Stack gapPx={1} style={{ layout: { minWidth: px(0), flexGrow: 1 } }}>
              <Text size={13} weight={600} style={{ typography: { truncate: true } }}>
                {entity.name}
              </Text>
              {selected && distance && (
                <Text size={11} weight={500}>
                  {distance}
                </Text>
              )}
              <Text size={11} tone="secondary" style={{ typography: { truncate: !selected } }}>
                {selected ? place : line}
              </Text>
              {selected && seen && (
                <Text size={11} tone="muted">
                  {seen}
                </Text>
              )}
              {note && (
                <Text size={11} weight={500} tone={tracked?.lost.active ? 'critical' : 'accent'}>
                  {note}
                </Text>
              )}
            </Stack>
            {!selected && !busy && (
              <Text size={12} tone="secondary" style={{ layout: { flexShrink: 0 } }}>
                {distance}
              </Text>
            )}
            {busy && <Spinner size="sm" />}
          </Row>
        </Pressable>
        {selected && <RoundButton label={t('locMore')} icon={SIGNS.options} action={onInspect} />}
      </Row>
      {selected && (coord || tracked) && (
        <Row gapPx={8} align="center" style={{ layout: { padding: insets(0, 10, 0, 54) } }}>
          <Pressable
            ariaLabel={t('locDirections')}
            disabled={km === undefined}
            onActivate={() => session.showDirections(entity.id)}
            style={{
              layout: {
                flexGrow: 1,
                height: px(28),
                display: 'flex',
                direction: 'row',
                alignItems: 'center',
                justifyContent: 'center',
                gap: px(6),
              },
              corners: corners(14, 'round'),
              material: new SolidMaterial(colorToken('info', 0.2)),
              opacity: km === undefined ? 0.45 : 1,
              states: { hover: { material: new SolidMaterial(colorToken('info', 0.3)) } },
            }}
          >
            <KgxIcon icon={SIGNS.car} size={16} color={colorToken('info')} />
            <Text size={12} weight={600} style={{ typography: { color: colorToken('info') } }}>
              {minutes === undefined ? t('locDirections') : t('locMinutes', { n: minutes })}
            </Text>
          </Pressable>
          {tracked && (
            <RoundButton
              label={tracked.sound === 'playing' ? t('locStopSound') : t('locPlaySound')}
              name="volume-2"
              size={28}
              tone="info"
              on={tracked.sound === 'playing'}
              action={() => void session.playSound(tracked.id)}
            />
          )}
        </Row>
      )}
    </Stack>
  );
}
