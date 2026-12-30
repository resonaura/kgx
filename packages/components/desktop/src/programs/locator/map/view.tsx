/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { colorToken, corners, insets, pct, px } from '@kgx/ir';
import { MapView, type LngLat, type MapPoint, type MapStage } from '@kgx/maps';
import { Box, Button, KgxIcon, Row, Text, useKgxUi } from '@kgx/ui';
import { useTranslation } from '../../../locale/i18n.js';
import { useSystemTimeLocale } from '../../../locale/system.js';
import { QuestionPanel } from '../../../privacy/panel.js';
import { mapLanguage } from '../../maps/format.js';
import { HEADER } from '../../tools.js';
import { MapBar, MapCredit, ZoomControl } from '../controls.js';
import { formatDistance } from '../geo.js';
import { groupPins, overlayOf, pinPictures } from './pins.js';
import type { LocatorSession, LocatorState } from '../session.js';
import { SIGNS } from '../signs.js';

const BEAT = 48;

/** Waves around a thing while a sound plays there. */
function Beat({ stage, at }: { readonly stage: MapStage; readonly at: LngLat }) {
  const { viewport } = useKgxUi();
  const [point, setPoint] = React.useState<MapPoint>();
  const [longitude, latitude] = at;
  React.useEffect(() => {
    const look = (): void => setPoint(stage.project([longitude, latitude]));
    look();
    return stage.subscribe(look);
  }, [stage, longitude, latitude]);
  const [part, setPart] = React.useState(0.5);
  React.useEffect(() => {
    if (viewport.reducedMotion) return;
    let frame = requestAnimationFrame(function beat(now) {
      setPart((now / 1600) % 1);
      frame = requestAnimationFrame(beat);
    });
    return () => cancelAnimationFrame(frame);
  }, [viewport.reducedMotion]);
  if (!point) return null;
  const side = BEAT + part * 64;
  return (
    <Box
      ariaHidden
      style={{
        layout: {
          position: 'absolute',
          inset: { left: px(point.x - side / 2), top: px(point.y - side / 2) },
          width: px(side),
          height: px(side),
        },
        corners: corners(side / 2, 'round'),
        border: { width: 3, style: 'solid', color: colorToken('accent') },
        opacity: 1 - part,
        pointerEvents: 'none',
      }}
    />
  );
}

export function LocatorMap({
  session,
  state,
  sidebarInsetPx,
}: {
  readonly session: LocatorSession;
  readonly state: LocatorState;
  readonly sidebarInsetPx: number;
}): React.ReactElement {
  const t = useTranslation();
  const locale = useSystemTimeLocale();
  const { theme } = useKgxUi();
  const [stage, setStage] = React.useState<MapStage>();
  const [start] = React.useState(() => ({
    center: (state.meKnown ? [state.me.coord.lon, state.me.coord.lat] : [0, 30]) satisfies LngLat,
    zoom: state.meKnown ? 13 : 1,
    pitch: 0,
    bearing: 0,
  }));
  /** In halves: things part and meet as the map comes closer, not with every step of it. */
  const [zoom, setZoom] = React.useState(start.zoom);
  React.useEffect(
    () => stage?.subscribe(() => setZoom(Math.round(stage.camera().zoom * 2) / 2)),
    [stage],
  );

  const entities = React.useMemo(() => {
    const all = [...state.people, ...state.devices, ...state.items];
    const kind = { people: 'person', devices: 'device', items: 'item', me: '' }[state.tab];
    return all.filter((one) => one.kind === kind || one.id === state.selectedId);
  }, [state.devices, state.items, state.people, state.selectedId, state.tab]);
  const { me, meKnown, route, selectedId } = state;
  const overlay = React.useMemo(
    // The map of the library is made of squares of 512 points, one level less than those of 256.
    () => overlayOf({ me, meKnown, route }, groupPins(entities, selectedId, zoom + 1)),
    [me, meKnown, route, entities, selectedId, zoom],
  );
  const now = React.useRef({ theme, entities });
  now.current = { theme, entities };
  const [drawPicture] = React.useState(() => pinPictures(() => now.current));
  React.useEffect(() => stage?.redrawPictures(), [stage, theme]);

  const { flyTarget, flyToken, flyZoom } = state;
  React.useEffect(() => {
    if (!stage || !flyTarget) return;
    stage.fly({
      center: [flyTarget.lon, flyTarget.lat],
      zoom: Math.max(0.6, (flyZoom ?? 14) - 1),
    });
  }, [stage, flyTarget, flyToken, flyZoom]);
  const points = route?.points;
  React.useEffect(() => {
    if (points && points.length > 1) stage?.fit(points);
  }, [stage, points]);

  const sounds = entities.find(({ id }) => id === state.activeChimeId)?.coord;
  return (
    <Box
      dataKind="locator-map"
      style={{
        layout: {
          position: 'absolute',
          inset: insets(0),
          width: pct(100),
          height: pct(100),
          overflow: 'hidden',
        },
      }}
    >
      <MapView
        ariaLabel={t('Locator')}
        look={{
          ground: state.mapStyle === 'explore' ? 'standard' : 'satellite',
          depth: state.map3d ? '3d' : '2d',
          dark: theme.mode === 'dark',
          language: mapLanguage(locale.preferredLanguages[0]),
          places: state.mapStyle !== 'satellite',
        }}
        start={start}
        overlay={overlay}
        insets={{ top: HEADER, right: 0, bottom: 0, left: sidebarInsetPx }}
        drawPicture={drawPicture}
        onStage={setStage}
        onClick={(hit) => {
          if (hit?.on === 'pin' && hit.id !== 'me') session.select(hit.id);
          else if (selectedId) session.select(null);
        }}
      />
      {stage && sounds && <Beat stage={stage} at={[sounds.lon, sounds.lat]} />}
      <MapCredit satellite={state.mapStyle !== 'explore'} left={sidebarInsetPx + 10} />
      <MapBar session={session} state={state} left={sidebarInsetPx} />
      <ZoomControl zoomBy={(steps) => stage?.zoomBy(steps, undefined, 280)} />

      {state.route && (
        <Box
          style={{
            layout: {
              position: 'absolute',
              inset: { bottom: px(24), left: px(sidebarInsetPx + 14) },
            },
          }}
        >
          <QuestionPanel radiusPx={16} style={{ layout: { padding: insets(8, 10) } }}>
            <Row gapPx={10} align="center">
              <KgxIcon icon={SIGNS.car} size={17} color={colorToken('info')} />
              <Text size={12.5} weight={600}>
                {t('locRouteBanner', {
                  name: state.route.targetName,
                  dist: formatDistance(locale, state.route.distanceKm, t('locNearby')),
                  mins: state.route.etaMins,
                })}
              </Text>
              <Button size="sm" onClick={() => session.clearRoute()}>
                {t('locClearRoute')}
              </Button>
            </Row>
          </QuestionPanel>
        </Box>
      )}
    </Box>
  );
}
