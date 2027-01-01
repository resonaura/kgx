/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { UiNode, px } from '@kgx/ir';

export const names = ['YuzuOS', 'macOS', 'Windows', 'Linux'] as const;
export type SystemName = (typeof names)[number];

const box = (width: number, height: number, top: number) => ({
  layout: {
    position: 'absolute' as const,
    width: px(width),
    height: px(height),
    inset: { top: px(top) },
  },
});

/** A single boot volume. The firmware composes one tile per discovered loader. */
export function Volume(name: SystemName, selected: boolean): UiNode {
  return new UiNode({
    kind: 'button',
    style: box(448, 460, 0),
    props: { selected, ariaLabel: name },
    children: [
      new UiNode({ kind: 'image', style: box(172, 172, 66), props: { src: name } }),
      new UiNode({ kind: 'text', style: box(330, 42, 276), props: { text: name } }),
      selected && new UiNode({ kind: 'image', style: box(62, 62, 350), props: { src: 'enter' } }),
    ],
  });
}

/** Shared by the EFI handoff and the initramfs. Progress changes independently of the mark. */
export function Startup(progress: number): UiNode {
  return new UiNode({
    kind: 'surface',
    style: box(480, 480, 0),
    children: [
      new UiNode({ kind: 'image', style: box(180, 180, 150), props: { src: 'Yuzu' } }),
      new UiNode({
        kind: 'progress',
        style: box(398, 10, 456),
        props: { progress: Math.min(1, Math.max(0, progress)) },
      }),
    ],
  });
}
