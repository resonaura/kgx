/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

export const ROOT = 'root';
/** The folder that holds what was thrown away. No path leads into it. */
export const TRASH = 'trash';

export interface DiskNode {
  readonly id: string;
  /** Only the root and the trash have none. */
  readonly parent: string | null;
  readonly name: string;
  readonly kind: 'folder' | 'file';
  readonly created: number;
  readonly modified: number;
  readonly size: number;
  /** Which bytes a file has. Copies share them, and none are there for an empty file. */
  readonly bytes?: string;
  readonly tags?: readonly string[];
  readonly protected?: boolean;
  /** A file of the image that nobody has written to, so a newer image may replace it. */
  readonly pristine?: boolean;
  /** Of a thing in the trash. */
  readonly origin?: string;
  readonly deleted?: number;
}

/** What one operation did to one node. */
export interface NodeChange {
  readonly id: string;
  readonly before: DiskNode | undefined;
  readonly after: DiskNode | undefined;
}

/** The nodes of a disk by their ids, and by their names in their folders. */
export class Tree {
  private readonly nodes = new Map<string, DiskNode>();
  private readonly folders = new Map<string, Map<string, string>>();

  constructor(nodes: Iterable<DiskNode> = []) {
    for (const node of nodes) this.put(node);
  }

  get(id: string): DiskNode | undefined {
    return this.nodes.get(id);
  }

  all(): Iterable<DiskNode> {
    return this.nodes.values();
  }

  childIds(id: string): Iterable<string> {
    return this.folders.get(id)?.values() ?? [];
  }

  childId(id: string, name: string): string | undefined {
    return this.folders.get(id)?.get(name);
  }

  apply(changes: readonly NodeChange[]): void {
    // Names that are given up go first, so that two nodes can change places.
    for (const { before } of changes) if (before) this.drop(before);
    for (const { after } of changes) if (after) this.put(after);
  }

  private put(node: DiskNode): void {
    this.nodes.set(node.id, node);
    if (node.parent === null) return;
    const names = this.folders.get(node.parent) ?? new Map<string, string>();
    this.folders.set(node.parent, names);
    names.set(this.key(node), node.id);
  }

  private drop(node: DiskNode): void {
    this.nodes.delete(node.id);
    if (node.parent === null) return;
    const names = this.folders.get(node.parent);
    if (names?.get(this.key(node)) === node.id) names.delete(this.key(node));
  }

  /** In the trash two things may have one name. */
  private key(node: DiskNode): string {
    return node.parent === TRASH ? node.id : node.name;
  }
}

/**
 * The changes of one operation over a tree that stays as it is until they are kept. An operation
 * that fails half way has therefore changed nothing.
 */
export class Draft {
  private readonly changed = new Map<string, DiskNode | undefined>();

  constructor(private readonly tree: Tree) {}

  get(id: string): DiskNode | undefined {
    return this.changed.has(id) ? this.changed.get(id) : this.tree.get(id);
  }

  set(node: DiskNode): DiskNode {
    this.changed.set(node.id, node);
    return node;
  }

  delete(id: string): void {
    for (const child of this.children(id)) this.delete(child.id);
    this.changed.set(id, undefined);
  }

  children(id: string): readonly DiskNode[] {
    const found: DiskNode[] = [];
    for (const child of this.tree.childIds(id)) {
      const node = this.changed.has(child) ? undefined : this.tree.get(child);
      if (node) found.push(node);
    }
    for (const node of this.changed.values()) if (node?.parent === id) found.push(node);
    return found;
  }

  child(id: string, name: string): DiskNode | undefined {
    const known = this.tree.childId(id, name);
    if (known !== undefined && !this.changed.has(known)) return this.tree.get(known);
    for (const node of this.changed.values()) {
      if (node?.parent === id && node.name === name) return node;
    }
    return undefined;
  }

  /** The path of a node, or null for one in the trash. */
  path(node: DiskNode): string | null {
    const names: string[] = [];
    for (let at: DiskNode | undefined = node; at;) {
      if (at.id === TRASH) return null;
      if (at.parent === null) break;
      names.unshift(at.name);
      at = this.get(at.parent);
    }
    return `/${names.join('/')}`;
  }

  changes(): readonly NodeChange[] {
    return [...this.changed]
      .map(([id, after]) => ({ id, before: this.tree.get(id), after }))
      .filter(({ before, after }) => before !== after);
  }
}
