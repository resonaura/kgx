/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { colorToken, corners, insets, px, SolidMaterial } from '@kgx/ir';
import { Box, KgxIcon, Pressable, Row, Text, useKgxUi } from '@kgx/ui';
import { createGlassSurfaceMaterial } from '@kgx/theme-mizu';
import { useTranslation } from '../../locale/i18n.js';
import { useWindowMaterial } from '../../view/material.js';
import { HEADER, MenuTool, Tool, Tools } from '../tools.js';
import type { LocatorSession, LocatorState } from './session.js';
import { SIGNS } from './signs.js';

/** The band over the top of the map with what changes the look of it. */
export function MapBar({
  session,
  state,
  left,
}: {
  readonly session: LocatorSession;
  readonly state: LocatorState;
  readonly left: number;
}): React.ReactElement {
  const t = useTranslation();
  const material = useWindowMaterial('vibrancy');
  const look = (name: LocatorState['mapStyle'], label: string) => ({
    label,
    checked: state.mapStyle === name,
    onSelect: () => session.setMapStyle(name),
  });
  return (
    <Box
      style={{
        layout: {
          position: 'absolute',
          inset: { top: px(0), left: px(left), right: px(0) },
          height: px(HEADER),
          display: 'flex',
          direction: 'row',
          alignItems: 'center',
          justifyContent: 'end',
          gap: px(8),
          padding: insets(0, 12),
        },
        material,
        pointerEvents: 'auto',
        border: {
          width: 0,
          style: 'solid',
          color: colorToken('borderSubtle'),
          sides: { bottom: { width: 1, color: colorToken('borderSubtle') } },
        },
      }}
    >
      <Tools>
        <Tool
          label={t('locToggle3d')}
          on={state.map3d}
          keys="Meta+D"
          action={() => session.toggleMap3d()}
        >
          <Text size={12.5} weight={600}>
            3D
          </Text>
        </Tool>
      </Tools>
      <Tools>
        <Tool
          label={t('locCenterMe')}
          icon={SIGNS.arrow}
          action={state.meKnown ? () => session.centerOnMe() : undefined}
        />
        <MenuTool
          label={t('locMapLook')}
          icon={SIGNS.map}
          items={[
            look('explore', t('locMapExplore')),
            look('hybrid', t('locMapHybrid')),
            look('satellite', t('locMapSatellite')),
          ]}
        />
      </Tools>
    </Box>
  );
}

/** Closer and further, one over the other on one piece of glass. */
export function ZoomControl({
  zoomBy,
}: {
  readonly zoomBy: (steps: number) => void;
}): React.ReactElement {
  const t = useTranslation();
  const { theme, viewport } = useKgxUi();
  const material = React.useMemo(
    () =>
      viewport.reducedTransparency
        ? new SolidMaterial(colorToken('surfaceElevated'))
        : createGlassSurfaceMaterial(theme, { variant: 'field', refractionStrength: 6 }),
    [theme, viewport.reducedTransparency],
  );
  const button = (label: string, icon: 'plus' | 'minus', steps: number) => (
    <Pressable
      ariaLabel={label}
      title={label}
      onActivate={() => zoomBy(steps)}
      style={{
        layout: {
          width: px(34),
          height: px(34),
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
        },
        corners: corners(17, 'round'),
        states: { hover: { material: new SolidMaterial(colorToken('selectionHighlight')) } },
      }}
    >
      <KgxIcon name={icon} size={16} color={colorToken('textPrimary')} />
    </Pressable>
  );
  return (
    <Box
      style={{
        layout: {
          position: 'absolute',
          inset: { right: px(14), bottom: px(14) },
          display: 'flex',
          direction: 'column',
          alignItems: 'center',
          padding: insets(2),
        },
        corners: corners(19, 'round'),
        material,
      }}
    >
      {button(t('locZoomIn'), 'plus', 1)}
      <Box
        style={{
          layout: { width: px(20), height: px(1) },
          material: new SolidMaterial(colorToken('borderSubtle')),
        }}
      />
      {button(t('locZoomOut'), 'minus', -1)}
    </Box>
  );
}

/** The people who made the map ask to be named on it. */
export function MapCredit({
  satellite,
  left,
}: {
  readonly satellite: boolean;
  readonly left: number;
}): React.ReactElement {
  return (
    <Row
      style={{
        layout: { position: 'absolute', inset: { left: px(left), bottom: px(5) } },
        pointerEvents: 'none',
      }}
    >
      <Text size={9.5} style={{ typography: { color: colorToken('textPrimary', 0.55) } }}>
        {satellite
          ? 'Esri, Maxar · © OpenStreetMap'
          : 'OpenFreeMap · OpenMapTiles · © OpenStreetMap · Mapterhorn · © Open Waters'}
      </Text>
    </Row>
  );
}
