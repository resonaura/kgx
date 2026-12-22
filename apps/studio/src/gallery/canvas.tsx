/*
 * KazumiGX
 * Licensed under the Apache License, Version 2.0; see LICENSE.
 * SPDX-License-Identifier: Apache-2.0.
 */

import { useRef } from 'react';
import { Canvas, ThreeCanvas } from '@kgx/canvas';
import { StatGraphCard, TimeseriesChart } from '@kgx/charts';
import { useKgxUi, KgxQrCard, Image, QrGraphic, VectorGraphic, Row } from '@kgx/ui';
import { colorToken, pct, px } from '@kgx/ir';
import { resolveColorToSrgb } from '@kgx/host';
import * as THREE from 'three';
import { createShaderProgram, isWebGl2, type ShaderProgram } from './shader.js';
import type { Category } from './types.js';

const canvasStyle = { layout: { width: pct(100), height: px(160) } } as const;

function ShaderCanvas() {
  const { theme } = useKgxUi();
  const [r, g, b] = resolveColorToSrgb(colorToken('accent'), theme);
  const program = useRef<ShaderProgram | null>(null);
  return (
    <Canvas
      context="webgl2"
      frameloop="always"
      ariaLabel="Animated fragment shader"
      style={canvasStyle}
      onReady={({ context }) => {
        if (!isWebGl2(context)) return undefined;
        program.current = createShaderProgram(context, [r / 255, g / 255, b / 255]);
        return () => {
          program.current?.dispose();
          program.current = null;
        };
      }}
      onFrame={({ timeSec, size, present }) => {
        program.current?.draw(timeSec, size.pixelWidth, size.pixelHeight);
        present();
      }}
    />
  );
}

/** A canvas of a browser or of any other renderer. */
const draws2d = (context: unknown): context is CanvasRenderingContext2D =>
  typeof context === 'object' && context !== null && 'arc' in context;

function Canvas2d() {
  const { theme } = useKgxUi();
  const [r, g, b] = resolveColorToSrgb(colorToken('accent'), theme);
  return (
    <Canvas
      context="2d"
      ariaLabel="Canvas 2D drawing"
      style={canvasStyle}
      onFrame={({ context, size, present }) => {
        if (!draws2d(context)) return;
        context.setTransform(size.dpr, 0, 0, size.dpr, 0, 0);
        context.clearRect(0, 0, size.width, size.height);
        for (let i = 0; i < 24; i += 1) {
          context.fillStyle = `rgba(${r}, ${g}, ${b}, ${0.15 + (i % 12) * 0.07})`;
          context.beginPath();
          context.arc(24 + i * 26, size.height / 2 + Math.sin(i / 2) * 40, 14, 0, Math.PI * 2);
          context.fill();
        }
        present();
      }}
    />
  );
}

function Cube() {
  return (
    <ThreeCanvas
      ariaLabel="Three.js cube"
      style={canvasStyle}
      frameloop="always"
      onSceneReady={({ scene, camera }) => {
        const mesh = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshNormalMaterial());
        mesh.name = 'cube';
        scene.add(mesh);
        camera.position.set(0, 0, 3);
        return () => {
          mesh.geometry.dispose();
          scene.remove(mesh);
        };
      }}
      onFrame={({ scene, deltaSec }) => {
        const cube = scene.getObjectByName('cube');
        if (cube) cube.rotation.y += deltaSec;
      }}
    />
  );
}

const now = 1_765_000_000;
const series = Array.from({ length: 24 }, (_, i) => ({
  timestamp: now + i * 300,
  value: 20 + Math.sin(i / 3) * 3,
  min: 18 + Math.sin(i / 3) * 3,
  max: 22 + Math.sin(i / 3) * 3,
}));

const SVG =
  'data:image/svg+xml;utf8,' +
  encodeURIComponent(
    '<svg xmlns="http://www.w3.org/2000/svg" width="96" height="64"><rect width="96" height="64" rx="10" fill="#3d7bad"/><circle cx="32" cy="32" r="16" fill="#fff"/></svg>',
  );

export const media: Category = {
  id: 'media',
  title: 'Canvas & media',
  specimens: [
    { name: 'Canvas · WebGL2 shader', wide: true, render: () => <ShaderCanvas /> },
    { name: 'Canvas · 2D', wide: true, render: () => <Canvas2d /> },
    { name: 'ThreeCanvas', wide: true, render: () => <Cube /> },
    {
      name: 'TimeseriesChart',
      wide: true,
      render: () => <TimeseriesChart data={series} unit="°C" height={180} showMinMaxBand />,
    },
    {
      name: 'StatGraphCard',
      wide: true,
      render: () => (
        <StatGraphCard title="Temperature" data={series} unit="°C" selectedPreset="1h" />
      ),
    },
    {
      name: 'Image',
      render: () => (
        <Image src={SVG} alt="Sample" style={{ layout: { width: px(96), height: px(64) } }} />
      ),
    },
    {
      name: 'VectorGraphic',
      render: () => (
        <VectorGraphic
          viewWidth={24}
          viewHeight={24}
          width={48}
          height={48}
          stroke="currentColor"
          strokeWidth={2}
          fill="none"
          paths={[{ d: 'M4 12l5 5L20 6', strokeLinecap: 'round' }]}
          ariaLabel="Check mark"
        />
      ),
    },
    {
      name: 'QrGraphic · QrCard',
      render: () => (
        <Row gapPx={12} align="start">
          <QrGraphic
            data={{ size: 7, path: 'M0 0h3v3H0zM4 0h3v3H4zM0 4h3v3H0zM4 4h1v1H4zM6 6h1v1H6z' }}
            sizePx={72}
            ariaLabel="QR"
          />
          <KgxQrCard title="Guest Wi-Fi" ssid="Studio" isGuest />
        </Row>
      ),
    },
  ],
};
