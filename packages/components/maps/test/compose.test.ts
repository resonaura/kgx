/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { ColorReliefLayerSpecification, HillshadeLayerSpecification } from 'maplibre-gl';
import { describe, expect, it } from 'vitest';
import { composeStyle, type MapDepth, type MapLook } from '../src/style/compose.js';
import { NO_OVERLAY } from '../src/style/overlay.js';

const lookOf = (overrides: Partial<MapLook> = {}): MapLook => ({
  ground: 'standard',
  depth: '2d',
  dark: true,
  fonts: ['Inter'],
  language: 'en',
  places: true,
  ...overrides,
});

describe('composeStyle terrain relief and bathymetry', () => {
  it.each<MapDepth>(['2d', '3d', 'terrain'])(
    'includes land hillshade and water bathymetry in standard %s mode',
    (depth) => {
      const style = composeStyle(lookOf({ depth }), NO_OVERLAY);
      expect(style.sources['heights']).toBeDefined();
      expect(style.sources['bathymetry']).toBeDefined();

      const ids = style.layers.map(({ id }) => id);
      const parkIdx = ids.indexOf('park');
      const woodIdx = ids.indexOf('landcover_wood');
      const hillsIdx = ids.indexOf('hills');
      const waterwayIdx = ids.indexOf('waterway_tunnel');
      const waterIdx = ids.indexOf('water');
      const depthIdx = ids.indexOf('bathymetry-depth');
      const seaHillsIdx = ids.indexOf('bathymetry-hills');
      const sandIdx = ids.indexOf('landcover_sand');

      // Land hillshade sculpts parks & woods while staying cleanly below rivers and water.
      expect(hillsIdx).toBeGreaterThan(parkIdx);
      expect(hillsIdx).toBeGreaterThan(woodIdx);
      expect(hillsIdx).toBeLessThan(waterwayIdx);
      expect(hillsIdx).toBeLessThan(waterIdx);

      // Bathymetry sits directly above water fill and below beaches, roads, and labels.
      expect(depthIdx).toBe(waterIdx + 1);
      expect(seaHillsIdx).toBe(waterIdx + 2);
      expect(seaHillsIdx).toBeLessThan(sandIdx);

      // Only terrain mode activates the 3D elevation mesh.
      if (depth === 'terrain') {
        expect(style.terrain).toEqual({ source: 'heights', exaggeration: 1.25 });
      } else {
        expect(style.terrain).toBeUndefined();
      }
    },
  );

  it('uses subtler hillshade in 2d/3d than terrain mode and Igor shading on flat plains', () => {
    const flat = composeStyle(lookOf({ depth: '2d', dark: true }), NO_OVERLAY);
    const terrain = composeStyle(lookOf({ depth: 'terrain', dark: true }), NO_OVERLAY);

    const flatHills = flat.layers.find(({ id }) => id === 'hills') as HillshadeLayerSpecification;
    const terrainHills = terrain.layers.find(
      ({ id }) => id === 'hills',
    ) as HillshadeLayerSpecification;

    expect(flatHills.paint?.['hillshade-method']).toBe('igor');
    expect(terrainHills.paint?.['hillshade-method']).toBe('igor');
    expect(flatHills.paint?.['hillshade-exaggeration']).not.toEqual(
      terrainHills.paint?.['hillshade-exaggeration'],
    );
  });

  it('omits relief layers on satellite imagery while keeping 3D terrain mesh in satellite+terrain', () => {
    const sat2d = composeStyle(lookOf({ ground: 'satellite', depth: '2d' }), NO_OVERLAY);
    expect(sat2d.sources['heights']).toBeUndefined();
    expect(sat2d.sources['bathymetry']).toBeUndefined();
    expect(sat2d.layers.some(({ id }) => id === 'hills' || id.startsWith('bathymetry'))).toBe(
      false,
    );

    const satTerrain = composeStyle(lookOf({ ground: 'satellite', depth: 'terrain' }), NO_OVERLAY);
    expect(satTerrain.sources['heights']).toBeDefined();
    expect(satTerrain.terrain).toEqual({ source: 'heights', exaggeration: 1.25 });
    expect(satTerrain.sources['bathymetry']).toBeUndefined();
    expect(satTerrain.layers.some(({ id }) => id === 'hills' || id.startsWith('bathymetry'))).toBe(
      false,
    );
  });

  it.each([true, false])(
    'keeps land and shoreline transparent on bathymetry ramp (dark=%s) with ascending stops',
    (dark) => {
      const style = composeStyle(lookOf({ dark }), NO_OVERLAY);
      const depthLayer = style.layers.find(
        ({ id }) => id === 'bathymetry-depth',
      ) as ColorReliefLayerSpecification;
      const seaHills = style.layers.find(
        ({ id }) => id === 'bathymetry-hills',
      ) as HillshadeLayerSpecification;

      const ramp = depthLayer.paint?.['color-relief-color'];
      expect(Array.isArray(ramp)).toBe(true);
      if (!Array.isArray(ramp)) return;

      // ['interpolate', ['linear'], ['elevation'], stop0, color0, ...]
      const stops: number[] = [];
      for (let i = 3; i < ramp.length; i += 2) {
        stops.push(Number(ramp[i]));
      }
      for (let i = 1; i < stops.length; i += 1) {
        expect(stops[i]).toBeGreaterThan(stops[i - 1]!);
      }
      // Last two stops cover shoreline (-0.8m) and sea level (0m) with alpha 0 so land (+2m) never bleeds.
      expect(stops[stops.length - 1]).toBe(0);
      expect(String(ramp[ramp.length - 1])).toMatch(/,\s*0\)$/);
      expect(String(ramp[ramp.length - 3])).toMatch(/,\s*0\)$/);

      // Underwater hillshade uses Igor method and fades to 0 before street zoom.
      expect(seaHills.paint?.['hillshade-method']).toBe('igor');
      const seaExag = seaHills.paint?.['hillshade-exaggeration'];
      expect(Array.isArray(seaExag)).toBe(true);
      if (Array.isArray(seaExag)) {
        expect(seaExag[seaExag.length - 1]).toBe(0);
      }
    },
  );
});
