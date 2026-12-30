/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { colorToken, corners, insets, px, SolidMaterial } from '@kgx/ir';
import type { MapPlace } from '@kgx/maps';
import { Box, Row, Stack, Text } from '@kgx/ui';
import { useTranslation } from '../../locale/i18n.js';
import { useSystemTimeLocale } from '../../locale/system.js';
import { Tool } from '../tools.js';
import { formatLength, formatPoint, KIND_LABELS, lengthBetween } from './format.js';
import { CardButton, KindBadge } from './parts.js';
import type { MapsSession, MapsState } from './session.js';
import { SIGNS } from './signs.js';

const CLOSE = {
  body: '<path fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" d="M7 7L17 17M17 7L7 17"/>',
  width: 24,
  height: 24,
};

function Fact({
  label,
  children,
}: {
  readonly label: string;
  readonly children: React.ReactNode;
}): React.ReactElement {
  return (
    <Stack gapPx={2} style={{ layout: { padding: insets(10, 14) } }}>
      <Text size={11} tone="secondary">
        {label}
      </Text>
      {children}
    </Stack>
  );
}

/** All that is known of one place. */
export function PlaceCard({
  session,
  state,
  place,
}: {
  readonly session: MapsSession;
  readonly state: MapsState;
  readonly place: MapPlace;
}): React.ReactElement {
  const t = useTranslation();
  const locale = useSystemTimeLocale();
  const kind = t(KIND_LABELS[place.kind]);
  const far = state.here ? formatLength(locale, lengthBetween(state.here.at, place.at)) : null;
  const saved = session.isSaved(place);
  return (
    <Stack gapPx={12} style={{ layout: { padding: insets(4, 14, 16, 14) } }}>
      <Row gapPx={12} align="start">
        <KindBadge kind={place.kind} size={40} />
        <Stack gapPx={2} style={{ layout: { flexGrow: 1, minWidth: px(0) } }}>
          <Text size={19} weight={700}>
            {place.name}
          </Text>
          <Text size={12.5} tone="secondary">
            {[kind, far].filter(Boolean).join(' · ')}
          </Text>
        </Stack>
        <Tool label={t('Close')} icon={CLOSE} action={() => session.closePlace()} />
      </Row>
      <Row gapPx={8}>
        <CardButton
          strong
          label={t('Directions')}
          icon={SIGNS.way}
          action={() => session.startDirections(place)}
        />
        <CardButton
          label={saved ? t('mapSaved') : t('mapSave')}
          icon={saved ? SIGNS.saved : SIGNS.save}
          action={() => session.toggleSaved(place)}
        />
        <CardButton label={t('mapCopy')} icon={COPY} action={() => session.copy(place)} />
      </Row>
      <Box
        style={{
          layout: { display: 'flex', direction: 'column' },
          corners: corners(12, 'superellipse'),
          material: new SolidMaterial(colorToken('selectionHighlight')),
        }}
      >
        {(place.lines.length > 0 || state.naming) && (
          <Fact label={t('mapAddress')}>
            {place.lines.length > 0 ? (
              place.lines.map((line) => (
                <Text key={line} size={13}>
                  {line}
                </Text>
              ))
            ) : (
              <Text size={13} tone="secondary">
                {t('mapFinding')}
              </Text>
            )}
          </Fact>
        )}
        <Fact label={t('mapCoordinates')}>
          <Text size={13}>{formatPoint(place.at)}</Text>
        </Fact>
      </Box>
    </Stack>
  );
}

const COPY = {
  body: '<g fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"><rect x="8.4" y="8.4" width="11.2" height="11.2" rx="2.4"/><path d="M15.6 8.4V6.8A2.4 2.4 0 0 0 13.2 4.4H6.8A2.4 2.4 0 0 0 4.4 6.8V13.2A2.4 2.4 0 0 0 6.8 15.6H8.4"/></g>',
  width: 24,
  height: 24,
};
