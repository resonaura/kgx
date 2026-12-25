/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { FsError, type FsEntry, type FsTrashed } from '../port/fs.js';
import { ROOT, type Draft, type DiskNode, type NodeChange } from './node.js';
import { split } from './path.js';

export const refused = (path: string): FsError =>
  new FsError('protected', path, 'This belongs to the system.');

export const above = (draft: Draft, node: DiskNode): DiskNode | undefined =>
  node.parent === null ? undefined : draft.get(node.parent);

/** Nothing can be put into the root; a protected folder below it takes things as any other. */
export function mayWriteIn(folder: DiskNode, path: string): void {
  if (folder.id === ROOT) throw refused(path);
}

export const holdsProtected = (draft: Draft, node: DiskNode): boolean =>
  draft.children(node.id).some((child) => child.protected === true || holdsProtected(draft, child));

export function find(draft: Draft, path: string): DiskNode | undefined {
  let at = draft.get(ROOT);
  for (const name of split(path)) at = at && draft.child(at.id, name);
  return at;
}

export function nodeAt(draft: Draft, path: string): DiskNode {
  const node = find(draft, path);
  if (!node) throw new FsError('missing', path, 'Nothing is there.');
  return node;
}

export function folderAt(draft: Draft, path: string): DiskNode {
  const node = nodeAt(draft, path);
  if (node.kind !== 'folder') throw new FsError('not-a-folder', path, 'This is a file.');
  return node;
}

export function entryOf(draft: Draft, node: DiskNode, path = draft.path(node)): FsEntry {
  const { name, kind, created, modified, size, tags = [] } = node;
  return {
    path: path ?? node.origin ?? name,
    name: node.id === ROOT ? '/' : name,
    kind,
    created,
    modified,
    tags,
    protected: node.protected === true,
    ...(kind === 'file' ? { size } : {}),
  };
}

export const trashedOf = (draft: Draft, node: DiskNode): FsTrashed => ({
  id: node.id,
  origin: node.origin ?? `/${node.name}`,
  deleted: node.deleted ?? node.modified,
  entry: entryOf(draft, node),
});

/** Every place that is another one now, as it was called before and is after. */
export function pathsOf(
  before: Draft,
  after: Draft,
  changes: readonly NodeChange[],
): ReadonlySet<string> {
  const paths = new Set<string>();
  for (const change of changes) {
    const was = change.before && before.path(change.before);
    const is = change.after && after.path(change.after);
    for (const path of [was, is]) if (path) paths.add(path);
  }
  return paths;
}
