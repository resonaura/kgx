/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { AccessNode, AccessTree } from '@kgx/host';
import { windowMark } from './walk.js';

/**
 * What is in the window in front, where its program draws by itself and the shell sees only a
 * picture. Its places count from the corner of what the program draws.
 */
export interface ProgramTree extends Omit<AccessTree, 'pointer'> {
  /** Reads from here on, until what it gives back is called. */
  readonly start: () => () => void;
}
export interface FrontPlace {
  readonly window: number;
  readonly x: number;
  readonly y: number;
}

const OURS = 'program:';

/** The same with names that no element of the shell has, and with places on the screen. */
function moved(node: AccessNode, at: FrontPlace): AccessNode {
  const { box } = node;
  return {
    ...node,
    id: OURS + node.id,
    ...(box ? { box: { ...box, x: box.x + at.x, y: box.y + at.y } } : {}),
    children: node.children.map((child) => moved(child, at)),
  };
}

function hung(node: AccessNode, mark: string, inner: AccessNode): AccessNode {
  if (node.mark === mark) return { ...node, children: [...node.children, inner] };
  let changed = false;
  const children = node.children.map((child) => {
    const next = hung(child, mark, inner);
    changed ||= next !== child;
    return next;
  });
  return changed ? { ...node, children } : node;
}

/** The screen of the shell with the program in front in its window. */
export function joined(
  tree: AccessTree,
  programs: ProgramTree,
  front: () => FrontPlace | null,
): AccessTree {
  const mine = (id: string): string | null => (id.startsWith(OURS) ? id.slice(OURS.length) : null);
  /** To who has the element. */
  const to = <Answer>(
    id: string,
    act: (tree: Omit<AccessTree, 'pointer'>, id: string) => Answer,
  ): Answer => {
    const inner = mine(id);
    return inner === null ? act(tree, id) : act(programs, inner);
  };
  return {
    ...tree,
    read: () => {
      const root = tree.read();
      const at = front();
      const inner = at && programs.read();
      return root && inner ? hung(root, windowMark(at.window), moved(inner, at)) : root;
    },
    focused: () => {
      const inner = front() && programs.focused();
      return inner === null ? tree.focused() : OURS + inner;
    },
    focus: (id) => to(id, (one, own) => one.focus(own)),
    press: (id) => to(id, (one, own) => one.press(own)),
    adjust: (id, by) => to(id, (one, own) => one.adjust(own, by)),
    reveal: (id) => to(id, (one, own) => one.reveal(own)),
  };
}
