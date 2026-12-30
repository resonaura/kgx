/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { MapServiceError, placeAt, type LngLat } from '@kgx/maps';
import { useSystemTimeLocale } from '../../../locale/system.js';
import { mapLanguage } from '../../maps/format.js';
import type { GeoCoord } from '../types.js';

/** A house, and no more: a device that shakes by some metres is not asked about again. */
const near = (degrees: number): number => Math.round(degrees * 1e4) / 1e4;
/** The address of a spot is only told where the spot is known well enough to have one. */
const SURE_M = 1500;

/** The true address of a place, as the map knows it. */
export function useAddress(coord: GeoCoord | null | undefined): string | undefined {
  const locale = useSystemTimeLocale();
  const language = mapLanguage(locale.preferredLanguages[0]);
  const sure = coord && (coord.accuracyM ?? 0) <= SURE_M ? coord : undefined;
  const [lat, lon] = [sure && near(sure.lat), sure && near(sure.lon)];
  const [found, setFound] = React.useState<{ readonly at: string; readonly address: string }>();
  const at = lat === undefined || lon === undefined ? '' : `${lat},${lon},${language}`;
  React.useEffect(() => {
    if (lat === undefined || lon === undefined) return;
    const ends = new AbortController();
    const spot: LngLat = [lon, lat];
    placeAt(spot, language, { signal: ends.signal })
      .then((place) => {
        if (!place || ends.signal.aborted) return;
        const [first = '', ...rest] = place.lines;
        setFound({ at, address: [first || place.name, ...rest.slice(0, 1)].join(', ') });
      })
      .catch((error: unknown) => {
        // Without the network the place goes on without an address.
        if (
          !ends.signal.aborted &&
          !(error instanceof MapServiceError || error instanceof TypeError)
        )
          console.warn('[locator] address', error);
      });
    return () => ends.abort();
  }, [at, lat, lon, language]);
  return found?.at === at ? found.address : undefined;
}
