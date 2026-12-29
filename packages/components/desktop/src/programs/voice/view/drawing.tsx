/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { colorToken, px, type UiStyleSpec } from '@kgx/ir';
import type { HostKeyEvent, HostSurfacePointerEvent } from '@kgx/host';
import { Box, CanvasSurface, useKgxUi } from '@kgx/ui';
import { useCss } from '../../photos/edit/graph.js';
import { startFrames } from '../../weather/live/frames.js';
import { asCanvasLike, presentCanvas } from '../../media/types.js';
import type { VoiceLook, VoiceSession } from '../session.js';
import type { VoiceLibrary } from '../library/types.js';

export const useLook = ({ view }: VoiceSession): VoiceLook =>
  React.useSyncExternalStore(view.subscribe, view.state, view.state);
export const useVoice = ({ store }: VoiceSession): VoiceLibrary =>
  React.useSyncExternalStore(store.subscribe, store.state, store.state);

/** Where the red line stands, for what does not follow each frame. */
export const usePlace = ({ deck }: VoiceSession): number =>
  React.useSyncExternalStore(deck.rests.subscribe, deck.rests.state, deck.rests.state);

const ALWAYS = { current: true };

/** Calls for as long as something moves, as often as the screen shows it. */
export function useFrames(on: boolean, draw: () => void, every = 16): void {
  const latest = React.useRef(draw);
  latest.current = draw;
  React.useEffect(() => {
    if (!on) return;
    return startFrames(() => {
      latest.current();
      return every;
    }, ALWAYS);
  }, [on, every]);
}

export interface Inks {
  readonly text: string;
  readonly faint: string;
  readonly fainter: string;
  readonly red: string;
  readonly redSoft: string;
  readonly yellow: string;
  readonly yellowSoft: string;
  readonly ground: string;
}

/** The colours of the drawings, which know no tokens. */
export function useInks(): Inks {
  const css = useCss();
  return React.useMemo(
    () => ({
      text: css(colorToken('textPrimary')),
      faint: css(colorToken('textPrimary', 0.32)),
      fainter: css(colorToken('textPrimary', 0.14)),
      red: css(colorToken('hueRed')),
      redSoft: css(colorToken('hueRed', 0.5)),
      yellow: css(colorToken('hueYellow')),
      yellowSoft: css(colorToken('hueYellow', 0.16)),
      ground: css(colorToken('surface')),
    }),
    [css],
  );
}

export type Draw = (ctx: CanvasRenderingContext2D, width: number, height: number) => void;

/** A drawing that is made anew with each frame while it moves, and when what it shows is another. */
export function Drawing({
  width,
  height,
  label,
  draw,
  moves,
  value,
  most,
  words,
  onKeyDown,
  onHold,
  onPull,
  onLetGo,
  style,
}: {
  readonly width: number;
  readonly height: number;
  readonly label: string;
  readonly draw: Draw;
  readonly moves: boolean;
  /** What a screen reader tells: the place, how far it goes, and the place in words. */
  readonly value: number;
  readonly most: number;
  readonly words: string;
  readonly onKeyDown?: (event: HostKeyEvent) => void;
  /** Given the place in the drawing, in px from its left upper corner. */
  readonly onHold: (x: number, y: number, event: HostSurfacePointerEvent) => void;
  readonly onPull: (x: number, y: number) => void;
  readonly onLetGo: () => void;
  readonly style?: UiStyleSpec;
}): React.ReactElement {
  const { viewport } = useKgxUi();
  const canvas = React.useRef<unknown>(null);
  const dpr = Math.max(1, viewport.dpr);
  const [wide, high] = [
    Math.max(1, Math.round(width * dpr)),
    Math.max(1, Math.round(height * dpr)),
  ];
  const paint = (): void => {
    const node = asCanvasLike(canvas.current);
    const ctx = node?.getContext('2d');
    if (!node || !ctx) return;
    if (node.width !== wide) node.width = wide;
    if (node.height !== high) node.height = high;
    ctx.save();
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, width, height);
    draw(ctx, width, height);
    ctx.restore();
    presentCanvas(node);
  };
  React.useEffect(paint);
  useFrames(moves, paint);
  const held = React.useRef(false);
  const placeOf = ({ clientX, clientY, rect }: HostSurfacePointerEvent) =>
    [
      ((clientX - rect.left) / Math.max(1, rect.width)) * width,
      ((clientY - rect.top) / Math.max(1, rect.height)) * height,
    ] as const;
  // A press keeps the handlers it began with, and they have to see what is there now.
  const hand = React.useRef({ onPull, onLetGo, paint });
  hand.current = { onPull, onLetGo, paint };
  const release = (): void => {
    if (!held.current) return;
    held.current = false;
    hand.current.onLetGo();
    hand.current.paint();
  };
  return (
    <Box
      role="slider"
      tabIndex={0}
      ariaLabel={`${label}, ${words}`}
      ariaValueMin={0}
      ariaValueMax={Math.round(most * 100) / 100}
      ariaValueNow={Math.round(value * 100) / 100}
      onKeyDown={onKeyDown}
      onPointerDownEvent={(event) => {
        event.setPointerCapture();
        held.current = true;
        onHold(...placeOf(event), event);
        hand.current.paint();
      }}
      onPointerMoveEvent={(event) => {
        if (!held.current) return;
        if (event.buttons === 0) return release();
        hand.current.onPull(...placeOf(event));
        hand.current.paint();
      }}
      onPointerUpEvent={release}
      onPointerCancel={release}
      style={{
        ...style,
        layout: { width: px(width), height: px(height), flexShrink: 0, ...style?.layout },
      }}
    >
      <CanvasSurface
        canvasRef={canvas}
        onCanvasReady={() => hand.current.paint()}
        contextKind="2d"
        width={wide}
        height={high}
        ariaHidden
        style={{ layout: { width: px(width), height: px(height) }, pointerEvents: 'none' }}
      />
    </Box>
  );
}
