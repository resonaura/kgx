/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import type { HostSurfacePointerEvent } from '@kgx/host';
import { insets, px, rgba, SolidMaterial } from '@kgx/ir';
import { Box, CanvasSurface, useKgxUi } from '@kgx/ui';
import { useTranslation } from '../../../locale/i18n.js';
import { wheelBy } from '../../calculator/view/zoom.js';
import { asCanvasLike, presentCanvas } from '../../media/types.js';
import type { MagnifierSession, Painted, Side } from '../session.js';
import { useDuo, useKept, useOptics, useView } from './hooks.js';

/** What a lens shows changes this often, in milliseconds. */
const EVERY = 40;
/** More pixels than this take longer than a frame may. */
const MOST = 1_500_000;

/** The picture of a side. It is pulled with the pointer, and comes nearer with the wheel. */
export function Stage({
  session,
  side,
  width,
  height,
}: {
  readonly session: MagnifierSession;
  readonly side: Side;
  readonly width: number;
  readonly height: number;
}): React.ReactElement {
  const t = useTranslation();
  const { viewport } = useKgxUi();
  const view = useView(session);
  const kept = useKept(session);
  const { phase } = useOptics(session);
  const duo = useDuo(session);
  const canvas = React.useRef<unknown>(null);
  const sharp = Math.min(Math.max(1, viewport.dpr), Math.sqrt(MOST / Math.max(1, width * height)));
  const [wide, high] = [
    Math.max(1, Math.round(width * sharp)),
    Math.max(1, Math.round(height * sharp)),
  ];
  // It is only ever painted once at a time, and once more when something changed meanwhile.
  const work = React.useRef({ busy: false, again: false });
  /** What is on the canvas now: the camera sends less pictures than one asks for. */
  const shown = React.useRef<Painted | null>(null);
  const paint = React.useRef((): void => undefined);
  paint.current = () => {
    if (work.current.busy) {
      work.current.again = true;
      return;
    }
    work.current.busy = true;
    session
      .paint(side, { width: wide, height: high })
      .then((painted) => {
        const node = asCanvasLike(canvas.current);
        const ctx = node?.getContext('2d');
        if (!node || !ctx) return;
        const same = node.width === wide && node.height === high;
        const last = shown.current;
        if (same && painted && last?.picture === painted.picture) {
          if (last.x === painted.x && last.y === painted.y) return;
        }
        shown.current = painted;
        if (node.width !== wide) node.width = wide;
        if (node.height !== high) node.height = high;
        ctx.clearRect(0, 0, wide, high);
        if (painted) {
          const { picture, x, y } = painted;
          const data = ctx.createImageData(picture.width, picture.height);
          data.data.set(picture.pixels);
          ctx.putImageData(data, x, y);
        }
        presentCanvas(node);
      })
      .catch((error: unknown) => {
        const words = String(error);
        // It would be told anew for each frame.
        if (session.view.state().trouble !== words) session.set({ trouble: words });
      })
      .finally(() => {
        work.current.busy = false;
        if (!work.current.again) return;
        work.current.again = false;
        paint.current();
      });
  };
  React.useEffect(() => {
    if (side === 'main') session.measure({ width, height });
  }, [session, side, width, height]);
  React.useEffect(() => paint.current(), [view, kept.filters, duo, wide, high, phase]);
  const live = side === 'main' && view.held === null && view.shot === null && phase === 'live';
  React.useEffect(() => {
    if (!live) return undefined;
    const timer = setInterval(() => paint.current(), EVERY);
    return () => clearInterval(timer);
  }, [live]);

  const held = React.useRef<{ x: number; y: number } | null>(null);
  const pull = ({ clientX, clientY, buttons }: HostSurfacePointerEvent): void => {
    const last = held.current;
    if (!last) return;
    if (buttons === 0) {
      held.current = null;
      return;
    }
    held.current = { x: clientX, y: clientY };
    session.move(clientX - last.x, clientY - last.y);
  };
  const release = (): void => {
    held.current = null;
  };
  return (
    <Box
      role="img"
      ariaLabel={t(side === 'main' ? 'Magnified picture' : 'Picture to compare with')}
      onPointerDownEvent={(event) => {
        event.setPointerCapture();
        held.current = { x: event.clientX, y: event.clientY };
      }}
      onPointerMoveEvent={pull}
      onPointerUpEvent={release}
      onPointerCancel={release}
      onWheelEvent={(event) => {
        event.preventDefault();
        event.stopPropagation?.();
        const { zoom } = session.view.state().aim;
        session.zoom(zoom / wheelBy(event));
      }}
      style={{
        layout: {
          position: 'relative',
          width: px(width),
          height: px(height),
          flexShrink: 0,
          overflow: 'hidden',
          padding: insets(0),
        },
        // As around any lens: no light comes from there.
        material: new SolidMaterial(rgba(0, 0, 0, 1)),
        cursor: view.aim.zoom > 1 ? 'grab' : 'default',
      }}
    >
      <CanvasSurface
        canvasRef={canvas}
        onCanvasReady={() => paint.current()}
        contextKind="2d"
        width={wide}
        height={high}
        ariaHidden
        style={{ layout: { width: px(width), height: px(height) }, pointerEvents: 'none' }}
      />
    </Box>
  );
}
