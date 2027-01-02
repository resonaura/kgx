/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as THREE from 'three';
import { facesOf, type Camera, type Spot } from '../formulas/solid.js';
import type { Curve } from '../formulas/lines.js';
import type { Size } from '../formulas/plot.js';

/** Normalize before the float32 upload so large axis ranges preserve precision. */
export function geometry(curve: Curve, reach: number, height: number) {
  const faces = facesOf(curve, reach, height);
  // Weld coincident grid corners into indexed vertices so curved 3D surfaces get smooth vertex
  // normals and crisp directional lighting + shadows instead of flat unlit facets.
  const indexByKey = new Map<string, number>();
  const positions: number[] = [];
  const indices: number[] = [];
  const addVertex = ([x, y, z]: Spot): number => {
    const nx = x / reach;
    const ny = y / reach;
    const nz = z / height;
    const key = `${Math.round(nx * 1e5)},${Math.round(ny * 1e5)},${Math.round(nz * 1e5)}`;
    const existing = indexByKey.get(key);
    if (existing !== undefined) return existing;
    const idx = positions.length / 3;
    positions.push(nx, ny, nz);
    indexByKey.set(key, idx);
    return idx;
  };
  for (const [a, b, ...rest] of faces) {
    if (!a || !b) continue;
    const ia = addVertex(a);
    let ib = addVertex(b);
    for (const point of rest) {
      const ic = addVertex(point);
      indices.push(ia, ib, ic);
      ib = ic;
    }
  }
  const mesh = new THREE.BufferGeometry();
  mesh.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  mesh.setIndex(indices);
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
