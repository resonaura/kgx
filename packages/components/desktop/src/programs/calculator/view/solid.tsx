/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import * as THREE from 'three';
import { ThreeCanvas, type ThreeSceneContext } from '@kgx/canvas';
import { axes, geometry, positionCamera } from './surface.js';
import { colorToken, insets, px, type ColorValue } from '@kgx/ir';
import { resolveColorToSrgb } from '@kgx/host';
import { Box, Text, useKgxUi, WINDOW_HEADER_HEIGHT } from '@kgx/ui';
import type { Size } from '../formulas/plot.js';
import {
  FIRST_CAMERA,
  look,
  suggestReach,
  zReachOf,
  type Camera,
  type Spot,
} from '../formulas/solid.js';
import { showNumber } from '../model/numbers.js';
import type { Drawn } from './graph.js';
import { wheelBy, ZoomButtons } from './zoom.js';
import { useTranslation } from '../../../locale/i18n.js';

const AXES: readonly (readonly [string, Spot])[] = [
  ['x', [1, 0, 0]],
  ['y', [0, 1, 0]],
  ['z', [0, 0, 1]],
];
const along = ([x, y, z]: Spot, by: number): Spot => [x * by, y * by, z * by];

/** Surfaces in space. They are turned by a drag and made larger by a wheel. */
export function SolidGraph({
  curves,
  size,
}: {
  readonly curves: readonly Drawn[];
  readonly size: Size;
}) {
  const t = useTranslation();
  const { theme } = useKgxUi();
  const rawCurves = React.useMemo(() => curves.map(({ curve }) => curve), [curves]);
  const idealReach = React.useMemo(() => suggestReach(rawCurves), [rawCurves]);
  const [camera, setCamera] = React.useState<Camera>(() => ({
    ...FIRST_CAMERA,
    reach: idealReach,
  }));
  const zoomedByUser = React.useRef(false);

  // Auto-frame when the user writes a localized surface that extends past the default [-5, 5] cube.
  React.useEffect(() => {
    if (!zoomedByUser.current) {
      setCamera((now) => (now.reach === idealReach ? now : { ...now, reach: idealReach }));
    }
  }, [idealReach]);

  const held = React.useRef<{ readonly x: number; readonly y: number; readonly from: Camera }>(
    undefined,
  );
  const { reach } = camera;
  const zReach = React.useMemo(() => zReachOf(rawCurves, reach), [rawCurves, reach]);

  const see = React.useMemo(() => look({ ...camera, zReach }, size), [camera, zReach, size]);

  const [context, setContext] = React.useState<ThreeSceneContext>();
  React.useLayoutEffect(() => {
    if (!context) return;
    const { scene, renderer } = context;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    const ink = (value: ColorValue) => {
      const [r, g, b] = resolveColorToSrgb(value, theme);
      return new THREE.Color().setRGB(r / 255, g / 255, b / 255, THREE.SRGBColorSpace);
    };
    const grid = axes(ink(colorToken('borderSubtle')), ink(colorToken('textSecondary')));
    const models = curves.map(({ curve, color }) => {
      const mesh = geometry(curve, reach, zReach);
      const base = ink(color);
      const material = new THREE.MeshPhongMaterial({
        color: base,
        specular: base.clone().lerp(new THREE.Color(0xffffff), 0.55),
        shininess: 46,
        side: THREE.DoubleSide,
        flatShading: false,
        polygonOffset: true,
        polygonOffsetFactor: 1,
        polygonOffsetUnits: 1,
      });
      const surface = new THREE.Mesh(mesh, material);
      surface.castShadow = true;
      surface.receiveShadow = true;
      return surface;
    });
    // Grazing directional key light + real self-shadowing + subtle sky/ground hemisphere fill
    // and cool rim light so peaks, slopes, and shadows remain clearly distinct instead of flat.
    const key = new THREE.DirectionalLight(0xffffff, 1.55);
    key.position.set(4.8, -5.6, 3.8);
    key.castShadow = true;
    key.shadow.mapSize.set(1024, 1024);
    key.shadow.camera.near = 0.5;
    key.shadow.camera.far = 18;
    key.shadow.camera.left = -2.2;
    key.shadow.camera.right = 2.2;
    key.shadow.camera.top = 2.2;
    key.shadow.camera.bottom = -2.2;
    key.shadow.bias = -0.0015;
    const rim = new THREE.DirectionalLight(0x93c5fd, 0.34);
    rim.position.set(-4.5, 4.5, 2.0);
    const hemi = new THREE.HemisphereLight(0xdbeafe, 0x0b1220, 0.34);
    const objects = [...grid, ...models];
    scene.add(key, rim, hemi, ...objects);
    context.invalidate();
    return () => {
      scene.remove(key, rim, hemi, ...objects);
      key.shadow.map?.dispose();
      for (const object of objects) {
        object.geometry.dispose();
        object.material.dispose();
      }
    };
  }, [context, curves, theme, reach, zReach]);
  React.useLayoutEffect(() => {
    context?.invalidate();
  }, [context, camera, size]);

  const zoom = (by: number): void => {
    zoomedByUser.current = true;
    setCamera((now) => ({ ...now, reach: Math.min(1e6, Math.max(1e-3, now.reach * by)) }));
  };

  return (
    <Box style={{ layout: { position: 'absolute', inset: insets(0), overflow: 'hidden' } }}>
      <Box
        role="img"
        ariaLabel={t('Graph in space, surfaces: {count}', { count: curves.length })}
        dataKind="calculator-solid"
        onPointerDownEvent={(event) => {
          // The window is moved by its top.
          if (event.button !== 0 || event.clientY - event.rect.top < WINDOW_HEADER_HEIGHT) return;
          event.setPointerCapture();
          held.current = { x: event.clientX, y: event.clientY, from: camera };
        }}
        onPointerMoveEvent={(event) => {
          const { current } = held;
          if (!current) return;
          const { x, y, from } = current;
          setCamera((now) => ({
            ...now,
            turn: from.turn + (event.clientX - x) * 0.01,
            tilt: Math.max(-1.55, Math.min(1.55, from.tilt + (event.clientY - y) * 0.01)),
          }));
        }}
        onPointerUpEvent={(event) => {
          held.current = undefined;
          event.releasePointerCapture();
        }}
        onPointerCancel={() => {
          held.current = undefined;
        }}
        onWheelEvent={(event) => {
          event.preventDefault();
          event.stopPropagation?.();
          zoom(wheelBy(event));
        }}
        style={{
          layout: { position: 'absolute', inset: insets(0), overflow: 'hidden' },
          cursor: 'default',
        }}
      >
        <Box style={{ layout: { position: 'absolute', inset: insets(0) }, pointerEvents: 'none' }}>
          <ThreeCanvas
            width={size.width}
            height={size.height}
            orbit={false}
            frameloop="demand"
            onSceneReady={setContext}
            onFrame={(ctx) => positionCamera(ctx.camera, camera, size)}
            ariaLabel={t('Surfaces')}
          />
        </Box>
        {AXES.map(([name, way]) => {
          const axisReach = name === 'z' ? zReach : reach;
          const { left, top } = see(along(way, axisReach * 1.12));
          return (
            <Box
              key={name}
              style={{
                layout: {
                  position: 'absolute',
                  inset: { left: px(left - 30), top: px(top - 8) },
                  width: px(60),
                  display: 'flex',
                  direction: 'column',
                  alignItems: 'center',
                },
                pointerEvents: 'none',
              }}
            >
              <Text size={12} tone="secondary" style={{ typography: { whiteSpace: 'nowrap' } }}>
                {`${name} ${showNumber(Number(axisReach.toPrecision(2)), { places: 3, commas: false })}`}
              </Text>
            </Box>
          );
        })}
      </Box>
      <ZoomButtons
        zoom={zoom}
        home={() => {
          zoomedByUser.current = false;
          setCamera({ ...FIRST_CAMERA, reach: idealReach });
        }}
      />
    </Box>
  );
}
