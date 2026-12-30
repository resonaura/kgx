/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import type { HostKeyEvent, HostMotionLayerHandle } from '@kgx/host';
import { insets, px, SolidMaterial, transparentColor } from '@kgx/ir';
import { FRAME, focusNode, WindowFrame, type FrameDrag } from '@kgx/shell';
import { mainScreen, type Rect } from '@kgx/spaces';
import { Box, WindowTitleBar } from '@kgx/ui';
import { useShell, useShellSelector } from '../view/context.js';
import { BARE } from '../programs/files.js';
import { useWindowMaterial } from '../view/material.js';

const noFocus = (): void => undefined;

/**
 * A window of the shell itself, in the frame that all windows have. It begins in the middle of the
 * main screen, stays in front of the programs, and lets what is behind it shine through.
 */
export function SystemWindow({
  kind,
  title,
  width,
  height,
  untitled = false,
  onClose,
  ownFocus = false,
  onKeyDown,
  children,
}: {
  readonly kind: string;
  readonly title: string;
  readonly width: number;
  /** Of what is under the title. */
  readonly height: number;
  /** Its title is only said, not shown. */
  readonly untitled?: boolean;
  readonly onClose: () => void;
  /** Something inside of it takes the keys itself as soon as it is there. */
  readonly ownFocus?: boolean;
  /** Keys that nothing inside has taken. */
  readonly onKeyDown?: (event: HostKeyEvent) => void;
  readonly children: React.ReactNode;
}): React.ReactElement {
  const shell = useShell();
  const solid = useShellSelector((state) => state.wishes.material === 'solid');
  const material = useWindowMaterial(solid ? 'solid' : 'vibrancy');
  const mover = React.useRef<HostMotionLayerHandle>(null);
  const [{ frame, bar }] = React.useState(() => {
    const { frame: at, insets: taken } = mainScreen(shell.state().desktop);
    return { frame: at, bar: taken.top };
  });
  const [rect, setRect] = React.useState<Rect>(() => ({
    x: Math.round(frame.x + (frame.width - width) / 2),
    y: Math.round(frame.y + (frame.height - height - FRAME.title) / 2),
    width,
    height: height + FRAME.title,
  }));
  const ground = React.useRef<unknown>(null);
  React.useEffect(() => {
    if (!ownFocus) focusNode(ground.current);
  }, [ownFocus]);
  const onKey = (event: HostKeyEvent): void => {
    const closes = event.key.toLowerCase() === 'w' && (event.metaKey || event.ctrlKey);
    if (event.key === 'Escape' || closes) {
      event.preventDefault();
      event.stopPropagation();
      onClose();
    } else onKeyDown?.(event);
  };
  const onDrag = ({ phase, from, to }: FrameDrag): void => {
    const x = to.x - from.x;
    // Its title never goes under the menu bar, where no hand could take it.
    const y = Math.max(frame.y + bar - rect.y, to.y - from.y);
    if (phase === 'end') setRect((before) => ({ ...before, x: before.x + x, y: before.y + y }));
    else mover.current?.set(phase === 'cancel' ? { x: 0, y: 0 } : { x, y });
  };
  return (
    <Box
      role="dialog"
      ariaLabel={title}
      dataKind={kind}
      style={{
        layout: { position: 'absolute', inset: insets(0), zIndex: 8100 },
        pointerEvents: 'none',
      }}
    >
      <WindowFrame
        title={title}
        rect={rect}
        mover={mover}
        material={material}
        backdrop={[{ x: 0, y: 0, width: rect.width, height: rect.height }]}
        active
        resizable={false}
        // Its title is a part of what lies on the material.
        bare
        grip={FRAME.title}
        onFocus={noFocus}
        onDrag={onDrag}
        onClose={onClose}
      >
        <WindowTitleBar
          title={untitled ? '' : title}
          controls={{ active: true, onClose }}
          style={{
            layout: { height: px(FRAME.title), padding: insets(0, 15) },
            material: new SolidMaterial(transparentColor),
          }}
        />
        <Box
          boxRef={ground}
          tabIndex={-1}
          onKeyDown={onKey}
          style={{ ...BARE, layout: { height: px(height) } }}
        >
          {children}
        </Box>
      </WindowFrame>
    </Box>
  );
}
