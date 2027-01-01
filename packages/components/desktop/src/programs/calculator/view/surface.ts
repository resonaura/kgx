/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as THREE from 'three';
import { facesOf, type Camera, type Spot } from '../formulas/solid.js';
import type { Curve } from '../formulas/lines.js';
import type { Size } from '../formulas/plot.js';

/** Normalize before the float32 upload so large axis ranges preserve precision. */
export function geometry(curve: Curve, reach: number, height: number) {
  const faces = facesOf(curve, reach, height);
  const count = faces.reduce((n, face) => n + Math.max(0, face.length - 2), 0);
  const vertices = new Float32Array(count * 9);
  let at = 0;
  const put = ([x, y, z]: Spot) => {
    vertices[at++] = x / reach;
    vertices[at++] = y / reach;
    vertices[at++] = z / height;
  };
  for (const [a, b, ...rest] of faces) {
    if (!a || !b) continue;
    let edge = b;
    for (const point of rest) {
      put(a);
      put(edge);
      put(point);
      edge = point;
    }
  }
  const mesh = new THREE.BufferGeometry();
  mesh.setAttribute('position', new THREE.BufferAttribute(vertices, 3));
  mesh.computeVertexNormals();
  return mesh;
}

/** Match the perspective of the axis labels, including portrait windows. */
export function positionCamera(
  camera: THREE.PerspectiveCamera,
  { turn, tilt }: Camera,
  { width, height }: Size,
) {
  camera.position
    .set(-Math.sin(turn) * Math.cos(tilt), -Math.cos(turn) * Math.cos(tilt), Math.sin(tilt))
    .multiplyScalar(6);
  camera.up.set(0, 0, 1);
  camera.lookAt(0, 0, 0);
  camera.aspect = width / height;
  camera.fov = (Math.atan(height / (3.6 * Math.min(width, height))) * 360) / Math.PI;
  camera.updateProjectionMatrix();
  camera.updateMatrixWorld();
}

export function axes(grid: THREE.Color, axis: THREE.Color) {
  const vertices: number[] = [];
  for (let i = -5; i <= 5; i++) {
    if (i) vertices.push(i / 5, -1, 0, i / 5, 1, 0, -1, i / 5, 0, 1, i / 5, 0);
  }
  const lines = (points: number[], color: THREE.Color) => {
    const buffer = new THREE.BufferGeometry();
    buffer.setAttribute('position', new THREE.Float32BufferAttribute(points, 3));
    return new THREE.LineSegments(
      buffer,
      new THREE.LineBasicMaterial({ color, toneMapped: false }),
    );
  };
  return [
    lines(vertices, grid),
    lines([-1, 0, 0, 1, 0, 0, 0, -1, 0, 0, 1, 0, 0, 0, -1, 0, 0, 1], axis),
  ];
}
