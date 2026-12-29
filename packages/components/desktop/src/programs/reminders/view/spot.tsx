/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { colorToken, corners, insets, px, SolidMaterial } from '@kgx/ir';
import {
  Button,
  Input,
  Pressable,
  Row,
  Section,
  SegmentedControl,
  Stack,
  Text,
  Toggle,
} from '@kgx/ui';
import { useTranslation } from '../../../locale/i18n.js';
import type { Reminder, Spot } from '../library/types.js';
import type { RemindersSession } from '../session.js';

type Found = Omit<Spot, 'when'>;

/** Where the person is told of a reminder. Hidden where the system knows no places. */
export function SpotFields({
  session,
  reminder,
}: {
  readonly session: RemindersSession;
  readonly reminder: Reminder;
}): React.ReactElement | null {
  const t = useTranslation();
  const { id, spot } = reminder;
  const { findPlaces, here } = session.host;
  const [asked, setAsked] = React.useState(false);
  const [query, setQuery] = React.useState('');
  const [found, setFound] = React.useState<readonly Found[]>([]);
  const [trouble, setTrouble] = React.useState<string | null>(null);
  React.useEffect(() => {
    if (!findPlaces || query.trim().length < 2) {
      setFound([]);
      return undefined;
    }
    const stop = new AbortController();
    const timer = setTimeout(() => {
      findPlaces(query, stop.signal).then(
        (places) => {
          if (stop.signal.aborted) return;
          setFound(places);
          setTrouble(places.length === 0 ? t('Nothing found') : null);
        },
        () => {
          if (!stop.signal.aborted) setTrouble(t('Places cannot be looked up now.'));
        },
      );
    }, 300);
    return () => {
      clearTimeout(timer);
      stop.abort();
    };
  }, [findPlaces, query, t]);
  if (!findPlaces && !here && !spot) return null;

  const choose = (place: Found): void => {
    session.change(id, { spot: { ...place, when: spot?.when ?? 'arriving' } });
    setQuery('');
    setFound([]);
    setTrouble(null);
  };
  const on = spot !== null || asked;
  return (
    <Section>
      <Toggle
        label={t('Location')}
        isOn={on}
        onIsOnChange={(next) => {
          setAsked(next);
          if (!next && spot) session.change(id, { spot: null });
        }}
      />
      {spot && (
        <Stack gapPx={6}>
          <Text size={13}>{spot.name}</Text>
          <SegmentedControl
            even
            size="sm"
            items={[
              { value: 'arriving', label: t('Arriving') },
              { value: 'leaving', label: t('Leaving') },
            ]}
            value={spot.when}
            onChange={(when) => session.change(id, { spot: { ...spot, when } })}
          />
        </Stack>
      )}
      {on && (
        <Stack gapPx={6}>
          {here && (
            <Row>
              <Button
                size="sm"
                onClick={() => {
                  here().then(
                    (place) => choose({ ...place, name: t('Current Location') }),
                    () => setTrouble(t('The location is not known.')),
                  );
                }}
              >
                {t('Current Location')}
              </Button>
            </Row>
          )}
          {findPlaces && (
            <Input
              aria-label={t('Enter a Location')}
              placeholder={t('Enter a Location')}
              value={query}
              onChange={setQuery}
            />
          )}
          {found.slice(0, 5).map((place) => (
            <Pressable
              key={`${place.latitude} ${place.longitude}`}
              ariaLabel={place.name}
              onActivate={() => choose(place)}
              style={{
                layout: { padding: insets(5, 9), minWidth: px(0) },
                corners: corners(8, 'superellipse', 1.4),
                states: {
                  hover: { material: new SolidMaterial(colorToken('selectionHighlight')) },
                },
              }}
            >
              <Text size={12.5} style={{ typography: { truncate: true, align: 'left' } }}>
                {place.name}
              </Text>
            </Pressable>
          ))}
          {trouble !== null && (
            <Text size={12} tone="muted">
              {trouble}
            </Text>
          )}
        </Stack>
      )}
    </Section>
  );
}
