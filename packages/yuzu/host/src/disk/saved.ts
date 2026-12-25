/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { ROOT, TRASH, type DiskNode } from './node.js';
import type { BuiltImage } from './image.js';
import { freeName } from './path.js';

export const DISK_VERSION = 1;

/** A disk as it is kept. */
export interface SavedDisk {
  readonly version: number;
  readonly nodes: readonly DiskNode[];
  /** Entries of the image that the person removed. They do not come back by themselves. */
  readonly gone: readonly string[];
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);
const isOptional = (value: unknown, type: 'string' | 'number' | 'boolean'): boolean =>
  value === undefined || typeof value === type;
const isTexts = (value: unknown): value is readonly string[] =>
  Array.isArray(value) && value.every((item) => typeof item === 'string');

function isNode(value: unknown): value is DiskNode {
  return (
    isRecord(value) &&
    typeof value['id'] === 'string' &&
    (value['parent'] === null || typeof value['parent'] === 'string') &&
    typeof value['name'] === 'string' &&
    (value['kind'] === 'folder' || value['kind'] === 'file') &&
    typeof value['created'] === 'number' &&
    typeof value['modified'] === 'number' &&
    typeof value['size'] === 'number' &&
    isOptional(value['bytes'], 'string') &&
    isOptional(value['origin'], 'string') &&
    isOptional(value['deleted'], 'number') &&
    isOptional(value['protected'], 'boolean') &&
    isOptional(value['pristine'], 'boolean') &&
    (value['tags'] === undefined || isTexts(value['tags']))
  );
}

/** Each step brings a disk of the version that it is named by to the next one. */
const MIGRATIONS: Readonly<
  Record<number, (disk: Record<string, unknown>) => Record<string, unknown>>
> = {};

/** Throws for what is not a disk, and for a disk of a later version, which must stay as it is. */
export function readSaved(text: string): SavedDisk {
  let disk: unknown = JSON.parse(text);
  if (!isRecord(disk) || typeof disk['version'] !== 'number')
    throw new Error('The saved disk cannot be read.');
  if (disk['version'] > DISK_VERSION)
    throw new Error('The saved disk is of a later version of the system.');
  for (let version = disk['version']; version < DISK_VERSION; version += 1) {
    const step = MIGRATIONS[version];
    if (!step || !isRecord(disk))
      throw new Error(`No way leads from a disk of version ${version}.`);
    disk = step(disk);
  }
  if (!isRecord(disk)) throw new Error('The saved disk cannot be read.');
  const { nodes, gone } = disk;
  if (!Array.isArray(nodes) || !nodes.every(isNode) || !isTexts(gone))
    throw new Error('The saved disk is damaged.');
  return { version: DISK_VERSION, nodes, gone };
}

/** The nodes that can be reached from the root or the trash, without rings and doubles. */
function connected(nodes: ReadonlyMap<string, DiskNode>): readonly DiskNode[] {
  const inside = new Map<string, DiskNode[]>();
  for (const node of nodes.values()) {
    if (node.parent === null) continue;
    const folder = inside.get(node.parent) ?? [];
    inside.set(node.parent, folder);
    folder.push(node);
  }
  const found: DiskNode[] = [];
  const next = [nodes.get(ROOT), nodes.get(TRASH)];
  for (let node = next.pop(); node; node = next.pop()) {
    found.push(node);
    const names = new Set<string>();
    const children = inside.get(node.id) ?? [];
    // A new part of the system takes its name from what the person has called so.
    const parts = children.filter((child) => child.protected === true);
    for (const child of [...parts, ...children.filter((other) => other.protected !== true)]) {
      const name =
        node.id === TRASH ? child.name : freeName(child.name, (taken) => names.has(taken));
      names.add(name);
      next.push(name === child.name ? child : { ...child, name });
    }
  }
  return found;
}

/**
 * The saved disk with the image of this version of the system: what is new in the image comes, what
 * the person changed, moved or removed stays so, and what is protected is as the image has it.
 */
export function mergeImage(image: BuiltImage, saved: SavedDisk): readonly DiskNode[] {
  const nodes = new Map(saved.nodes.map((node) => [node.id, node]));
  const gone = new Set(saved.gone);
  const names = new Set(saved.nodes.map(({ parent, name }) => `${parent ?? ''}/${name}`));
  for (const fresh of image.nodes) {
    const old = nodes.get(fresh.id);
    if (fresh.protected === true || fresh.parent === null) {
      nodes.set(fresh.id, old?.tags ? { ...fresh, tags: old.tags } : fresh);
    } else if (old) {
      if (old.pristine !== true) continue;
      const { bytes: _bytes, ...rest } = old;
      const { size, bytes, modified } = fresh;
      nodes.set(fresh.id, { ...rest, size, modified, ...(bytes === undefined ? {} : { bytes }) });
    } else if (!gone.has(fresh.id) && !names.has(`${fresh.parent}/${fresh.name}`)) {
      nodes.set(fresh.id, fresh);
    }
  }
  return connected(nodes);
}
