/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { SkySpecification } from 'maplibre-gl';
import type { MapLook } from './compose.js';

/** The air around the globe from afar and over the horizon when the map leans. */
export function skyOf({ dark, ground }: MapLook): SkySpecification {
  const night = dark || ground === 'satellite';
  return {
    'sky-color': night ? '#0b1633' : '#7fbdf5',
    'horizon-color': night ? '#27375c' : '#e4f1fb',
    'fog-color': night ? '#1c2434' : '#f2f3f1',
    'sky-horizon-blend': 0.7,
    'horizon-fog-blend': 0.6,
    'fog-ground-blend': 0.72,
    'atmosphere-blend': ['interpolate', ['linear'], ['zoom'], 0, 1, 5, 0.85, 7, 0],
  };
}

/** Space behind the globe, which the map leaves clear. */
export const spaceOf = (look: Pick<MapLook, 'dark' | 'ground'>): readonly [string, string] =>
  look.dark || look.ground === 'satellite' ? ['#05070d', '#10182b'] : ['#cfe3f5', '#eef4f9'];
