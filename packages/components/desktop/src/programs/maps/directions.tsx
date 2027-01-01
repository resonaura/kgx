/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { colorToken, corners, insets, px, SolidMaterial } from '@kgx/ir';
import type { MapPlace, MapRoute, RouteMode } from '@kgx/maps';
import {
  Box,
  Button,
  Input,
  KgxIcon,
  Pressable,
  Row,
  SegmentedControl,
  Stack,
  Switch,
  Text,
} from '@kgx/ui';
import { useTranslation } from '../../locale/i18n.js';
import { useSystemNow, useSystemTimeLocale } from '../../locale/system.js';
import { Tool } from '../tools.js';
import { formatArrival, formatDuration, formatLength, TURN_WORDS } from './format.js';
import { Note, PlaceRow } from './parts.js';
import type { Directions, MapsSession, MapsState, Stop } from './session.js';
import { SIGNS, TURN_SIGNS } from './signs.js';

const MODES: readonly (readonly [RouteMode, 'mapDrive' | 'mapWalk' | 'mapCycle'])[] = [
  ['drive', 'mapDrive'],
  ['walk', 'mapWalk'],
  ['cycle', 'mapCycle'],
];
type End = 'from' | 'to';

/** One end of the way: it is typed, and the places that are meant come below. */
function StopField({
  end,
  stop,
  session,
  onFound,
}: {
  readonly end: End;
  readonly stop: Stop | null;
  readonly session: MapsSession;
  readonly onFound: (found: readonly MapPlace[], end: End) => void;
}): React.ReactElement {
  const t = useTranslation();
  const [typed, setTyped] = React.useState<string | null>(null);
  const told = stop === null ? '' : stop === 'here' ? t('mapHere') : stop.name;
  React.useEffect(() => setTyped(null), [stop]);
  React.useEffect(() => {
    const text = typed?.trim() ?? '';
    if (text.length < 2) return onFound([], end);
    const mine = new AbortController();
    const timer = setTimeout(() => {
      session.look(text, mine.signal).then(
        (found) => !mine.signal.aborted && onFound(found, end),
        // The list stays empty; the way itself tells of a service that is not there.
        () => !mine.signal.aborted && onFound([], end),
      );
    }, 260);
    return () => {
      clearTimeout(timer);
      mine.abort();
    };
  }, [end, onFound, session, typed]);
  return (
    <Input
      aria-label={t(end === 'from' ? 'mapFrom' : 'mapTo')}
      placeholder={t(end === 'from' ? 'mapFrom' : 'mapTo')}
      value={typed ?? told}
      onChange={setTyped}
      style={{ layout: { flexGrow: 1, minWidth: px(0) } }}
    />
  );
}

function RouteRow({
  route,
  chosen,
  best,
  onChoose,
}: {
  readonly route: MapRoute;
  readonly chosen: boolean;
  readonly best: boolean;
  readonly onChoose: () => void;
}): React.ReactElement {
  const t = useTranslation();
  const locale = useSystemTimeLocale();
  const now = useSystemNow();
  return (
    <Pressable
      ariaLabel={`${formatDuration(locale, route.seconds)}, ${formatLength(locale, route.metres)}`}
      ariaPressed={chosen}
      onActivate={onChoose}
      style={{
        layout: {
          display: 'flex',
          direction: 'row',
          alignItems: 'center',
          gap: px(10),
          padding: insets(9, 12),
        },
        corners: corners(11, 'superellipse'),
        material: new SolidMaterial(
          chosen ? colorToken('info', 0.18) : colorToken('selectionHighlight', 0),
        ),
        states: chosen
          ? {}
          : { hover: { material: new SolidMaterial(colorToken('selectionHighlight')) } },
      }}
    >
      <Stack gapPx={1} style={{ layout: { flexGrow: 1, minWidth: px(0) } }}>
        <Text size={16} weight={700}>
          {formatDuration(locale, route.seconds)}
        </Text>
        <Text size={11.5} tone="secondary" style={{ typography: { truncate: true } }}>
          {[
            t('mapArrival', { time: formatArrival(locale, now, route.seconds) }),
            formatLength(locale, route.metres),
          ].join(' · ')}
        </Text>
        {route.by !== '' && (
          <Text size={11.5} tone="secondary" style={{ typography: { truncate: true } }}>
            {t('mapVia', { street: route.by })}
          </Text>
        )}
      </Stack>
      {best && (
        <Text
          size={11}
          weight={600}
          style={{ typography: { color: colorToken('success') }, layout: { flexShrink: 0 } }}
        >
          {t('mapFastest')}
        </Text>
      )}
    </Pressable>
  );
}

function Steps({
  route,
  session,
}: {
  readonly route: MapRoute;
  readonly session: MapsSession;
}): React.ReactElement {
  const t = useTranslation();
  const locale = useSystemTimeLocale();
  return (
    <Stack style={{ layout: { padding: insets(4, 0, 0, 0) } }}>
      {route.steps.map((step, index) => {
        const turn =
          step.turn === 'roundabout' && step.exit
            ? t('mapRoundaboutExit', { n: step.exit })
            : t(TURN_WORDS[step.turn]);
        return (
          <Pressable
            key={`${index}:${step.at.join()}`}
            ariaLabel={[turn, step.street].filter(Boolean).join(', ')}
            onActivate={() => session.showStep(step.at)}
            style={{
              layout: {
                display: 'flex',
                direction: 'row',
                alignItems: 'center',
                gap: px(12),
                padding: insets(8, 12),
              },
              corners: corners(9, 'superellipse'),
              states: { hover: { material: new SolidMaterial(colorToken('selectionHighlight')) } },
            }}
          >
            <KgxIcon icon={TURN_SIGNS[step.turn]} size={22} color={colorToken('textPrimary')} />
            <Stack gapPx={1} style={{ layout: { flexGrow: 1, minWidth: px(0) } }}>
              <Text size={13} weight={600}>
                {turn}
              </Text>
              {step.street !== '' && (
                <Text size={12} tone="secondary">
                  {step.street}
                </Text>
              )}
            </Stack>
            {step.metres > 0 && (
              <Text size={11.5} tone="secondary" style={{ layout: { flexShrink: 0 } }}>
                {formatLength(locale, step.metres)}
              </Text>
            )}
          </Pressable>
        );
      })}
    </Stack>
  );
}

export function DirectionsPanel({
  session,
  state,
  directions,
}: {
  readonly session: MapsSession;
  readonly state: MapsState;
  readonly directions: Directions;
}): React.ReactElement {
  const t = useTranslation();
  const [found, setFound] = React.useState<{
    readonly end: End;
    readonly places: readonly MapPlace[];
  }>({ end: 'from', places: [] });
  const onFound = React.useCallback(
    (places: readonly MapPlace[], end: End) =>
      setFound((was) =>
        places.length === 0 && (was.end !== end || was.places.length === 0) ? was : { end, places },
      ),
    [],
  );
  const { routes, chosen, trouble, finding } = directions;
  const way = routes.find(({ id }) => id === chosen);
  const quickest =
    routes.length > 1 ? routes.toSorted((a, b) => a.seconds - b.seconds)[0]?.id : null;
  const suggest = directions.from === null || directions.to === null;
  const offers = suggest && found.places.length === 0 ? [...state.saved, ...state.recent] : [];
  const open: End = directions.from === null ? 'from' : 'to';
  const other = open === 'from' ? directions.to : directions.from;
  return (
    <Stack gapPx={10} style={{ layout: { padding: insets(4, 10, 16, 10) } }}>
      <Row justify="between" align="center" style={{ layout: { padding: insets(0, 4) } }}>
        <Text size={19} weight={700}>
          {t('Directions')}
        </Text>
        <Button size="sm" onPress={() => session.closeDirections()}>
          {t('mapEnd')}
        </Button>
      </Row>
      <SegmentedControl<RouteMode>
        aria-label={t('mapHow')}
        even
        value={directions.mode}
        items={MODES.map(([value, label]) => ({
          value,
          label: (
            <Row gapPx={6} align="center">
              <KgxIcon icon={SIGNS[value]} size={16} />
              <Text size={12} weight={500}>
                {t(label)}
              </Text>
            </Row>
          ),
        }))}
        onChange={(mode) => session.setMode(mode)}
      />
      <Row gapPx={6} align="center">
        <Stack gapPx={6} style={{ layout: { flexGrow: 1, minWidth: px(0) } }}>
          <StopField end="from" stop={directions.from} session={session} onFound={onFound} />
          <StopField end="to" stop={directions.to} session={session} onFound={onFound} />
        </Stack>
        <Tool label={t('mapSwap')} icon={SIGNS.swap} action={() => session.swapStops()} />
      </Row>
      <Row justify="between" align="center" style={{ layout: { padding: insets(2, 4) } }}>
        <Text size={12} tone="secondary">
          {t('mapAvoidBorders')}
        </Text>
        <Switch
          size="sm"
          aria-label={t('mapAvoidBorders')}
          checked={directions.avoidBorders}
          onChange={(checked) => session.setAvoidBorders(checked)}
        />
      </Row>
      {found.places.length > 0 && (
        <Box>
          {found.places.map((place) => (
            <PlaceRow
              key={place.id}
              place={place}
              onActivate={() => {
                setFound({ end: found.end, places: [] });
                session.setStop(found.end, place);
              }}
            />
          ))}
        </Box>
      )}
      {suggest && found.places.length === 0 && session.canLocate && other !== 'here' && (
        <Button onPress={() => session.setStop(open, 'here')}>{t('mapHere')}</Button>
      )}
      {state.locateFailed && suggest && <Note>{t('mapNoHere')}</Note>}
      {offers.length > 0 && (
        <Box>
          {[...new Map(offers.map((one) => [one.id, one])).values()]
            .filter((one) => typeof other !== 'object' || other?.id !== one.id)
            .map((place) => (
              <PlaceRow
                key={place.id}
                place={place}
                onActivate={() => session.setStop(open, place)}
              />
            ))}
        </Box>
      )}
      {finding && <Note>{t('mapFindingWay')}</Note>}
      {trouble === 'none' && <Note>{t('mapNoWay')}</Note>}
      {trouble === 'failed' && (
        <Stack gapPx={4} align="center">
          <Note>{t('mapNoService')}</Note>
          <Button size="sm" onPress={() => void session.route()}>
            {t('Try Again')}
          </Button>
        </Stack>
      )}
      {routes.length > 0 && (
        <Stack gapPx={4}>
          {routes.map((route) => (
            <RouteRow
              key={route.id}
              route={route}
              chosen={route.id === chosen}
              best={route.id === quickest}
              onChoose={() => session.chooseRoute(route.id)}
            />
          ))}
        </Stack>
      )}
      {way && <Steps route={way} session={session} />}
    </Stack>
  );
}
