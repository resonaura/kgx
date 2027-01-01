/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { colorToken, insets, pct, px } from '@kgx/ir';
import type { MapPlace } from '@kgx/maps';
import { Box, Button, Row, SearchField, Stack, WindowControls } from '@kgx/ui';
import { useTranslation } from '../../locale/i18n.js';
import { useSystemTimeLocale } from '../../locale/system.js';
import { useWindowMaterial } from '../../view/material.js';
import type { ProgramWindow } from '../host.js';
import { HEADER, Tool, Tools } from '../tools.js';
import { DirectionsPanel } from './directions.js';
import { formatLength, lengthBetween } from './format.js';
import { Heading, Note, PlaceRow } from './parts.js';
import { PlaceCard } from './place.js';
import type { MapsSession, MapsState } from './session.js';
import { SIGNS } from './signs.js';

export const MAPS_SIDEBAR = 320;

function Places({
  session,
  state,
}: {
  readonly session: MapsSession;
  readonly state: MapsState;
}): React.ReactElement {
  const t = useTranslation();
  const locale = useSystemTimeLocale();
  const row = (place: MapPlace) => (
    <PlaceRow
      key={place.id}
      place={place}
      detail={state.here ? formatLength(locale, lengthBetween(state.here.at, place.at)) : undefined}
      onActivate={() => session.choose(place)}
    />
  );
  if (state.query.trim().length >= 2) {
    if (state.searchFailed)
      return (
        <Stack align="center">
          <Note>{t('mapNoService')}</Note>
          <Button size="sm" onPress={() => void session.find()}>
            {t('Try Again')}
          </Button>
        </Stack>
      );
    if (state.found.length > 0) return <Box>{state.found.map(row)}</Box>;
    return <Note>{t(state.searching ? 'mapFinding' : 'mapNothing')}</Note>;
  }
  const recent = state.recent.filter((one) => !session.isSaved(one));
  return (
    <Box>
      {state.saved.length > 0 && <Heading>{t('mapSavedPlaces')}</Heading>}
      {state.saved.map(row)}
      {recent.length > 0 && <Heading>{t('mapRecents')}</Heading>}
      {recent.map(row)}
      {state.saved.length === 0 && recent.length === 0 && <Note>{t('mapEmpty')}</Note>}
    </Box>
  );
}

/** The panel on the left, up to the edges of the window; the map shines through it. */
export function MapsSidebar({
  window,
  session,
  state,
  searching,
}: {
  readonly window: ProgramWindow;
  readonly session: MapsSession;
  readonly state: MapsState;
  /** Grows with each wish to type a search. */
  readonly searching: number;
}): React.ReactElement {
  const t = useTranslation();
  const material = useWindowMaterial('vibrancy');
  const { directions, place, query } = state;
  const isSearch = query.trim().length >= 2;
  const side = directions || (place && !isSearch) ? 0 : 6;
  return (
    <Box
      dataKind="maps-sidebar"
      style={{
        layout: {
          position: 'absolute',
          inset: { top: px(0), left: px(0), bottom: px(0) },
          width: px(MAPS_SIDEBAR),
          display: 'flex',
          direction: 'column',
        },
        material,
        pointerEvents: 'auto',
        border: {
          width: 0,
          style: 'solid',
          color: colorToken('borderSubtle'),
          sides: { right: { width: 1, color: colorToken('borderSubtle') } },
        },
      }}
    >
      <Row
        justify="between"
        align="center"
        style={{ layout: { height: px(HEADER), flexShrink: 0, padding: insets(0, 12, 0, 14) } }}
      >
        {window.controls ? <WindowControls {...window.controls} /> : <Box />}
        {!directions && (
          <Tools>
            <Tool
              label={t('Directions')}
              icon={SIGNS.way}
              keys="Meta+R"
              action={() => session.startDirections()}
            />
          </Tools>
        )}
      </Row>
      {!directions && (
        <Box style={{ layout: { flexShrink: 0, padding: insets(0, 14, 8, 14) } }}>
          <SearchField
            key={searching}
            autoFocus={searching > 0}
            aria-label={t('mapSearch')}
            placeholder={t('mapSearch')}
            value={query}
            onChange={(next) => session.type(next)}
            onSubmit={() =>
              void session.find().then(([first]) => {
                if (first) session.choose(first);
              })
            }
            style={{ layout: { width: pct(100) } }}
          />
        </Box>
      )}
      <Box
        style={{
          layout: {
            flexGrow: 1,
            minHeight: px(0),
            width: pct(100),
            overflow: 'auto',
            padding: insets(2, side, 10, side),
          },
        }}
      >
        {directions ? (
          <DirectionsPanel session={session} state={state} directions={directions} />
        ) : place && !isSearch ? (
          <PlaceCard session={session} state={state} place={place} />
        ) : (
          <Places session={session} state={state} />
        )}
      </Box>
    </Box>
  );
}
